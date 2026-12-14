import type { Storefront } from "../../../../games/runtime/src/storefront";
import { GAME_MESSAGE_PREFIX } from "../contract/gameContract";
import type { WorldWallet, Funds } from "./tempo";

export class CheckoutError extends Error {}

export type Outcome = "paid" | "cancelled" | "busy" | "failed" | "unavailable";
export interface Order {
    request: string;
    product: string;
    reply(result: Outcome): void;
}
export interface CheckoutView {
    open: boolean;
    product?: string;
    wallet?: Pick<WorldWallet, "address" | "external" | "spender">;
    funds?: Funds;
    progress?: string;
    error?: string;
    stopped?: boolean;
}

// A frame can quote one item. Reject mixed requests instead of forwarding
// any wallet options, transaction bytes or approval amounts to checkout.
export function isPurchaseMessage(data: Record<string, unknown>) {
    return (
        data?.type === GAME_MESSAGE_PREFIX + "purchase" &&
        Object.keys(data).length === 4 &&
        Object.hasOwn(data, "type") &&
        Object.hasOwn(data, "request") &&
        Object.hasOwn(data, "product") &&
        Object.hasOwn(data, "cents") &&
        typeof data.request === "string" &&
        typeof data.product === "string" &&
        Number.isSafeInteger(data.cents)
    );
}

const empty = (): CheckoutView => ({ open: false });

/** One session for one document. A prompt, approval and transfer form
 * a single order. No queue: later presses never become surprise purchases. */
export function checkout(
    shop: Storefront,
    update: (view: CheckoutView) => void,
    connect: typeof import("./tempo").openWorldWallet,
    active: () => boolean
) {
    let lifetime = new AbortController();
    const seen = new Set<string>();
    let view = empty();
    let wallet: WorldWallet | undefined;
    let order: Order | undefined;
    let deadline: ReturnType<typeof setTimeout>;
    let charging = false;
    let last = -Infinity;

    function show(fields: Partial<CheckoutView>) {
        if (!lifetime.signal.aborted) update((view = { ...view, ...fields }));
    }
    function finish(result: Outcome) {
        clearTimeout(deadline);
        order?.reply(result);
        order = undefined;
        show({
            open: false,
            product: undefined,
            progress: undefined,
            error: undefined,
        });
    }
    function changed() {
        if (lifetime.signal.aborted) return;
        lifetime.abort();
        lifetime = new AbortController();
        charging = false;
        finish("cancelled");
        wallet?.dispose();
        wallet = undefined;
        show(emptyWallet);
    }
    const emptyWallet = { wallet: undefined, funds: undefined, stopped: false };
    async function run(progress: string, task: () => Promise<void>) {
        if (view.progress || lifetime.signal.aborted) return;
        const before = order;
        const { signal } = lifetime;
        show({ progress, error: undefined });
        try {
            await task();
        } catch (err) {
            if (before !== order || signal.aborted) return;
            const message = charging
                ? "Payment couldn’t be verified. Check the wallet before buying again."
                : err?.code === 4001 || err?.code === "ACTION_REJECTED"
                ? "Declined in wallet."
                : err instanceof CheckoutError
                ? err.message
                : "Couldn’t reach the test wallet. Check the network and try again.";
            if (charging) {
                finish("failed");
                show({ stopped: true });
            }
            show({ open: true, error: message });
        } finally {
            if (!signal.aborted) {
                charging = false;
                if (!order || before === order) show({ progress: undefined });
            }
        }
    }
    async function pay() {
        const current = order;
        if (!current || !wallet || !active() || lifetime.signal.aborted)
            return finish("cancelled");
        const { cents } = shop.products[current.product];
        if (
            view.funds.unexpectedApproval ||
            view.funds.remaining < cents ||
            view.funds.balance < cents
        )
            return show({ open: true });
        show({ progress: "Paying…" });
        clearTimeout(deadline);
        charging = true;
        await wallet.charge(current.product, current.request);
        if (current !== order || lifetime.signal.aborted) return;
        show({
            funds: {
                balance: view.funds.balance - cents,
                remaining: view.funds.remaining - cents,
            },
        });
        finish("paid");
    }
    const controller = {
        request(next: Order, cents: number) {
            const now = Date.now();
            if (
                lifetime.signal.aborted ||
                !active() ||
                !/^[0-9a-f-]{36}$/.test(next.request) ||
                typeof next.product !== "string" ||
                !Object.hasOwn(shop.products, next.product) ||
                cents !== shop.products[next.product].cents ||
                seen.size >= 2048 ||
                seen.has(next.request) ||
                view.stopped
            )
                return next.reply("unavailable");
            seen.add(next.request);
            if (order || view.open || view.progress || now - last < 600)
                return next.reply("busy");
            last = now;
            order = next;
            show({ product: next.product });
            // Retire the request before the SDK closes its own port.
            deadline = setTimeout(() => {
                if (order !== next) return;
                changed();
            }, 120_000);
            if (!wallet || !view.funds?.remaining) return show({ open: true });
            void controller.resume();
        },
        manage() {
            if (!view.progress && !order && active()) show({ open: true });
        },
        close() {
            if (!view.progress) {
                if (
                    view.stopped &&
                    !view.funds?.remaining &&
                    !view.funds?.unexpectedApproval
                )
                    changed();
                else finish("cancelled");
            }
        },
        connect(external: boolean) {
            return run(
                external ? "Connecting…" : "Funding test wallet…",
                async () => {
                    const { signal } = lifetime;
                    const connected = await connect(
                        shop,
                        external,
                        signal,
                        changed
                    );
                    if (signal.aborted) return connected.dispose();
                    wallet = connected;
                    const { address, spender } = wallet;
                    show({ wallet: { address, external, spender } });
                    show({
                        funds: await (external ? wallet.read() : wallet.fund()),
                    });
                }
            );
        },
        fund() {
            return run("Adding test funds…", async () =>
                show({ funds: await wallet.fund() })
            );
        },
        refresh() {
            return run("Checking balance…", async () =>
                show({ funds: await wallet.read() })
            );
        },
        approve(cents: number) {
            if (
                !order ||
                !wallet ||
                view.funds?.unexpectedApproval ||
                cents < shop.products[order.product].cents
            )
                return;
            const current = order;
            return run("Setting allowance…", async () => {
                const funds = await wallet.allow(cents);
                if (current !== order) return;
                show({ funds });
                await pay();
            });
        },
        resume() {
            const current = order;
            if (!current || !wallet || view.stopped) return;
            return run("Checking allowance…", async () => {
                const funds = await wallet.read();
                if (order !== current) return;
                show({ funds });
                await pay();
            });
        },
        revoke() {
            return run("Removing allowance…", async () => {
                show({ funds: await wallet.allow(0) });
                if (view.stopped && !view.funds.unexpectedApproval) changed();
            });
        },
        dispose() {
            lifetime.abort();
            wallet?.dispose();
            finish("cancelled");
        },
    };
    return controller;
}
export type Checkout = ReturnType<typeof checkout>;
