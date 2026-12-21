import type { Storefront } from "../../../../games/runtime/src/storefront";
import { spendingLimits } from "./spendingLimit";
import { GAME_MESSAGE_PREFIX } from "../contract/gameContract";
import type { WorldWallet, Funds } from "./tempo";

export class CheckoutError extends Error {}
export class FundingIssue extends CheckoutError {
    constructor(
        readonly address: string,
        readonly fees: boolean,
        message: string
    ) {
        super(message);
    }
}
export class WalletStep extends CheckoutError {
    constructor(readonly label: string, message: string) {
        super(message);
    }
}

export type Outcome = "paid" | "cancelled" | "busy" | "failed" | "unavailable";
export interface Order {
    request: string;
    product: string;
    reply(result: Outcome): void;
    paying?(): void;
}
export interface CheckoutView {
    open: boolean;
    product?: string;
    wallet?: Pick<WorldWallet, "address" | "external" | "spender">;
    funds?: Funds;
    progress?: string;
    waitingForFunds?: boolean;
    error?: string;
    walletAction?: string;
    funding?: Pick<FundingIssue, "address" | "fees">;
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
    active: () => boolean,
    signedAccount?: () => string | null,
    signedWallet?: () => import("@dapp/connect").WalletConnection | undefined
) {
    let lifetime = new AbortController();
    const seen = new Set<string>();
    let view = empty();
    let wallet: WorldWallet | undefined;
    let order: Order | undefined;
    let deadline: ReturnType<typeof setTimeout>;
    let charging = false;
    let waiting: AbortController | undefined;
    let last = -Infinity;

    function show(fields: Partial<CheckoutView>) {
        if (!lifetime.signal.aborted) update((view = { ...view, ...fields }));
    }
    function finish(result: Outcome) {
        clearTimeout(deadline);
        waiting?.abort();
        order?.reply(result);
        order = undefined;
        show({
            open: false,
            product: undefined,
            waitingForFunds: false,
            funding: undefined,
            progress: undefined,
            error: undefined,
        });
    }
    function changed() {
        if (lifetime.signal.aborted) return;
        lifetime.abort();
        lifetime = new AbortController();
        // A submitted transfer belongs to its original order.
        if (!charging) finish("cancelled");
        wallet?.dispose();
        wallet = undefined;
        show(emptyWallet);
    }
    const emptyWallet = {
        wallet: undefined,
        funds: undefined,
        stopped: false,
        walletAction: undefined,
    };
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
            show({
                open: true,
                error: message,
                ...(err instanceof FundingIssue
                    ? { funding: { address: err.address, fees: err.fees } }
                    : {}),
                ...(err instanceof WalletStep
                    ? { walletAction: err.label }
                    : {}),
            });
        } finally {
            if (!signal.aborted) {
                charging = false;
                if (!order || before === order) show({ progress: undefined });
            }
        }
    }
    // Bound the whole wait, including wallet verification and balance reads.
    // Stopping never cancels an already submitted credit or resends it.
    // Never use this timeout for an approval, revocation or a payment.
    async function waitForFunds(payer: WorldWallet, fees?: boolean) {
        const request = new AbortController();
        const { signal } = lifetime;
        const stop = () => request.abort();
        const checking = fees === undefined;
        const timeout = setTimeout(stop, checking ? 12_000 : 30_000);
        const pending = setTimeout(() => {
            if (waiting === request && !request.signal.aborted && !checking)
                show({
                    progress: fees
                        ? "Waiting for the test gas balance to update…"
                        : "Waiting for the AlphaUSD balance to update…",
                });
        }, 4000);
        const stopped = new Promise<never>((_, reject) => {
            request.signal.addEventListener(
                "abort",
                () => {
                    const target = fees ? payer.spender : payer.address;
                    reject(
                        checking || !target
                            ? new CheckoutError(
                                  "Couldn’t confirm the balance. Check again."
                              )
                            : new FundingIssue(
                                  target,
                                  fees,
                                  "Test funds may still arrive. Check the balance before requesting more."
                              )
                    );
                },
                { once: true }
            );
        });
        waiting = request;
        signal.addEventListener("abort", stop, { once: true });
        show({ waitingForFunds: !checking });
        try {
            return await Promise.race([
                stopped,
                checking
                    ? payer.read(request.signal)
                    : payer.fund(fees, request.signal),
            ]);
        } finally {
            clearTimeout(timeout);
            clearTimeout(pending);
            signal.removeEventListener("abort", stop);
            if (waiting === request) {
                waiting = undefined;
                if (!signal.aborted) show({ waitingForFunds: false });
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
            view.funds.needsFees ||
            view.funds.remaining < cents ||
            view.funds.balance < cents
        )
            return show({ open: true });
        show({ progress: "Paying…" });
        clearTimeout(deadline);
        charging = true;
        current.paying?.();
        const payer = wallet;
        try {
            await payer.charge(current.product, current.request);
        } catch (error) {
            if (payer !== wallet || lifetime.signal.aborted) {
                charging = false;
                if (current === order) finish("failed");
                return;
            }
            throw error;
        }
        charging = false;
        if (current !== order) return;
        if (payer !== wallet || lifetime.signal.aborted) return finish("paid");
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
                if (order !== next || charging) return;
                controller.cancel(next.request);
            }, 120_000);
            if (!wallet && signedAccount?.()) {
                void controller.connect(false, true);
                return;
            }
            if (!wallet || !view.funds?.remaining) return show({ open: true });
            void controller.resume();
        },
        cancel(request: string) {
            if (!order || order.request !== request || charging) return;
            const progress = view.progress;
            finish("cancelled");
            // A wallet prompt can still finish. Keep access to the resulting
            // allowance, and prevent another order until that prompt settles.
            if (progress) show({ progress });
        },
        manage() {
            if (view.progress || order || !active()) return;
            show({ open: true });
            if (!wallet && signedAccount?.())
                void controller.connect(false, true);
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
        afterSignIn() {
            if (order && view.open && !wallet)
                return controller.connect(false, true, false);
        },
        connect(external: boolean, restore = false, payOnRestore = true) {
            if (wallet || !active()) return;
            const account = signedAccount?.();
            if (signedAccount && !account) return;
            const current = order;
            return run(
                restore
                    ? "Checking Luna Luna allowance…"
                    : external
                    ? "Connecting wallet…"
                    : "Opening test wallet…",
                async () => {
                    const { signal } = lifetime;
                    const connected = await connect(
                        shop,
                        external,
                        signal,
                        changed,
                        account
                            ? { account, restore, login: signedWallet?.() }
                            : undefined
                    );
                    if (signal.aborted || current !== order)
                        return connected?.dispose();
                    if (!connected) return show({ open: true });
                    wallet = connected;
                    const { address, spender } = wallet;
                    show({
                        wallet: { address, external: wallet.external, spender },
                        walletAction: undefined,
                    });
                    const funds = await wallet.read();
                    if (signal.aborted || connected !== wallet) return;
                    show({ funds });
                    // A previously granted world limit covers the original E.
                    // A fresh connection alone never approves any spending.
                    if (
                        current &&
                        order === current &&
                        payOnRestore &&
                        funds.remaining &&
                        !funds.unexpectedApproval
                    )
                        await pay();
                    else if (order === current) show({ open: true });
                }
            );
        },
        stopWaiting() {
            waiting?.abort();
        },
        fund(fees = false) {
            if (!wallet || !active() || view.funding) return;
            const payer = wallet;
            const current = order;
            const status = "Requesting test gas for Luna Luna…";
            return run(
                fees ? status : "Requesting AlphaUSD for your wallet…",
                async () => {
                    const funds = await waitForFunds(payer, fees);
                    if (payer !== wallet || lifetime.signal.aborted) return;
                    show({
                        funds,
                        wallet: {
                            address: payer.address,
                            external: payer.external,
                            spender: payer.spender,
                        },
                    });
                    if (
                        !fees &&
                        funds.needsFees &&
                        order === current &&
                        active()
                    ) {
                        show({ progress: status });
                        const ready = await waitForFunds(payer, true);
                        if (payer === wallet && !lifetime.signal.aborted)
                            show({
                                funds: ready,
                                wallet: {
                                    address: payer.address,
                                    external: payer.external,
                                    spender: payer.spender,
                                },
                            });
                    }
                }
            );
        },
        refresh() {
            const payer = wallet;
            if (!payer || !active()) return;
            return run("Checking balance…", async () => {
                const funds = await waitForFunds(payer);
                if (wallet === payer)
                    show({
                        funds,
                        funding: undefined,
                        wallet: {
                            address: payer.address,
                            spender: payer.spender,
                            external: payer.external,
                        },
                    });
            });
        },
        // Signing in or funding never authorizes a transfer.
        async approve(cents: number) {
            if (
                !order ||
                view.progress ||
                view.stopped ||
                view.funding ||
                !active() ||
                !Number.isSafeInteger(cents) ||
                !spendingLimits(shop.products[order.product].cents).includes(
                    cents
                )
            )
                return;
            const current = order;
            if (
                lifetime.signal.aborted ||
                order !== current ||
                !active() ||
                !wallet ||
                !view.funds ||
                view.funds.needsFees ||
                view.funds.unexpectedApproval ||
                view.funds.remaining ||
                view.funds.balance < cents
            )
                return;
            return run(
                wallet.external
                    ? "Confirm the limit in your wallet…"
                    : "Setting allowance…",
                async () => {
                    const payer = wallet;
                    const funds = await payer.allow(cents);
                    if (payer !== wallet || lifetime.signal.aborted) return;
                    show({ funds });
                    if (current !== order) return;
                    await pay();
                }
            );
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
            const payer = wallet;
            if (!payer || !active()) return;
            return run("Removing allowance…", async () => {
                const funds = await payer.allow(0);
                if (wallet !== payer) return;
                show({ funds });
                if (view.stopped && !view.funds.unexpectedApproval) changed();
            });
        },
        dispose() {
            lifetime.abort();
            wallet?.dispose();
            if (!charging) finish("cancelled");
        },
    };
    return controller;
}
export type Checkout = ReturnType<typeof checkout>;
