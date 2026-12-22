import type { EmbeddedPayer } from "../privyFunding";
import type { LedgerResult } from "./ledger";
import {
    foreground,
    type Offer,
    type RoomResponse,
    type SocialRoom,
} from "./bridge";
import type { Products } from "./catalog";
import {
    callHost,
    errors,
    type Operation,
    type ResponseData,
    type Site,
} from "./client";
import { priceLabel } from "../../../../../games/runtime/src/storefront";

export type View = {
    open: boolean;
    data?: ResponseData;
    player?: string;
    name?: string;
    op?: Operation;
    quote?: ResponseData;
    busy?: boolean;
    submitting?: boolean;
    error?: string;
    provider?: boolean;
    toast?: string;
    round?: RoomResponse;
    testBalance?: number;
};
export function socialVisit(
    site: Site,
    products: Products,
    account: string,
    room: SocialRoom,
    update: (view: View) => void
) {
    let state: View = { open: false },
        order: Offer | undefined,
        live = true;
    let pending = new AbortController(),
        wallet: EmbeddedPayer | undefined;
    const lifetime = new AbortController();
    let toastTimer: ReturnType<typeof setTimeout>,
        deadline: ReturnType<typeof setTimeout>;
    let lastAutomatic = -Infinity;
    const show = (patch: Partial<View>) => {
        if (live) update((state = { ...state, ...patch }));
    };
    const tell = (toast: string) => {
        clearTimeout(toastTimer);
        show({ toast });
        toastTimer = setTimeout(() => show({ toast: undefined }), 3800);
    };
    const post = (body: Record<string, unknown>) =>
        callHost(site, body, pending.signal);
    function finish(
        ok = false,
        reason: "cancelled" | "failed" | "unavailable" = "cancelled"
    ) {
        clearTimeout(deadline);
        const prior = order;
        order = undefined;
        pending.abort();
        pending = new AbortController();
        state = { open: false, testBalance: state.testBalance };
        show({});
        prior?.finish(ok ? { ok: true } : { ok: false, reason });
    }
    function close() {
        if (state.submitting) return;
        if (state.round?.round)
            void room
                .ask({ op: "cancel", round: state.round.round })
                .catch(() => {});
        finish();
    }
    function guard(signal: AbortSignal) {
        if (signal.aborted || !live || !foreground())
            throw Error("unavailable");
    }
    async function run(work: (signal: AbortSignal) => Promise<void>) {
        if (!live || state.busy || !foreground()) return;
        const { signal } = pending;
        show({ busy: true, error: undefined });
        try {
            await work(signal);
        } catch (err) {
            if (!signal.aborted) {
                const submitting = state.submitting;
                if (submitting) {
                    const message =
                        errors[err.message] ||
                        "Couldn’t verify payment. Check your activity before retrying.";
                    finish(false, "failed");
                    tell(message);
                } else
                    show({
                        open: true,
                        error:
                            errors[err.message] ||
                            "Couldn’t finish. Check your activity and try again.",
                        quote: undefined,
                    });
            }
        } finally {
            if (!signal.aborted)
                show({ busy: false, submitting: false, provider: false });
        }
    }
    async function prepare(input: Operation, signal: AbortSignal) {
        const player = state.player;
        show({ op: input, quote: undefined });
        const proof = player ? await room.pair(player) : undefined;
        guard(signal);
        const quote = await post({ stage: "quote", input, proof });
        guard(signal);
        if (
            player &&
            (!quote.peerLabel || (state.name && state.name !== quote.peerLabel))
        )
            throw Error("peer");
        show({ quote, name: quote.peerLabel });
    }
    async function refresh(signal: AbortSignal) {
        const data = await post({ stage: "state" });
        guard(signal);
        show({ data });
        return data.state;
    }
    function complete(result: LedgerResult) {
        const r = result.receipt;
        if (result.replayed || !r) throw Error("duplicate");
        if (
            r.game !== site.game ||
            (order &&
                (r.action !== order.action ||
                    r.product !== order.product ||
                    r.cents !==
                        (order.action === "consume"
                            ? 0
                            : products[order.product].cents)))
        )
            throw Error("unavailable");
        const amount = priceLabel(r.cents);
        finish(true);
        const special: Partial<Record<typeof r.action, string>> = {
            fund: "Test credits added",
            give: "Item sent",
            gift: "Gift delivered",
            consume: "Item used",
            revoke: "Game allowance removed",
            revokeAll: "All game allowances removed",
            receiving: result.receiving ? "Receiving enabled" : "Receiving off",
            daily: "Daily limit updated",
            freeze: result.frozen
                ? "Game wallet frozen"
                : "Game wallet unfrozen",
            claim: "You won " + amount,
            collect: "Added to inventory",
            contribute: "Contributed " + amount,
            sponsor: "Prize fund updated",
        };
        tell(
            special[r.action] ||
                (r.action === "buy" ? "You spent " : "Sent ") +
                    amount +
                    (r.action === "buy" && result.remaining
                        ? " · " + priceLabel(result.remaining) + " left here"
                        : "")
        );
    }
    function open(player?: string, offer?: Offer) {
        if (state.busy || state.open || order || !live || !foreground())
            return offer?.finish({ ok: false, reason: "busy" });
        const action = offer?.action;
        if (action === "inventory") {
            void run(async (signal) => {
                try {
                    const { state: fresh } = await post({ stage: "state" });
                    guard(signal);
                    offer.finish({ ok: true, items: fresh.inventory });
                } catch {
                    offer.finish({ ok: false, reason: "unavailable" });
                }
            });
            return;
        }
        order = offer;
        if (order) deadline = setTimeout(close, 150000);
        const product = offer?.product;
        const item = product ? products[product] : undefined;
        const buying = offer?.action === "buy";
        show({ open: !buying, player, toast: undefined });
        void run(async (signal) => {
            const fresh = await refresh(signal);
            if (action === "openProfile" || !product) {
                if (player) {
                    const proof = await room.pair(player);
                    guard(signal);
                    const profile = await post({ stage: "peer", proof });
                    guard(signal);
                    show({ name: profile.peerLabel });
                }
                if (order) {
                    order.finish({ ok: true });
                    order = undefined;
                    clearTimeout(deadline);
                }
                return;
            }
            // Never use a shop allowance for gifts, collectibles, or sends.
            // One transient browser activation cannot initiate a burst.
            if (
                buying &&
                !item.collectible &&
                fresh.remaining >= item.cents &&
                fresh.expiresAt > Date.now() &&
                performance.now() - lastAutomatic > 5500 &&
                navigator.userActivation?.isActive
            ) {
                lastAutomatic = performance.now();
                show({ submitting: true });
                const answer = await post({
                    stage: "automatic",
                    product,
                    cents: item.cents,
                    id: offer.request,
                });
                if (!signal.aborted) complete(answer.state);
                return;
            }
            show({ open: true });
            if (buying && item.collectible) throw Error("unavailable");

            await prepare(
                {
                    action,
                    product,
                    ...(action !== "consume" ? { cents: item.cents } : {}),
                },
                signal
            );
        });
    }
    function confirm() {
        const { quote, player, op } = state;
        if (!quote?.ticket || !state.open || !op || state.busy) return;
        void run(async (signal) => {
            const proof = player ? await room.pair(player) : undefined;
            guard(signal);
            if (quote.expires < Date.now()) throw Error("expired");
            show({ submitting: true });
            const answer = await post({
                stage: "confirm",
                ticket: quote.ticket,
                proof,
            });
            if (signal.aborted) return;
            if (op.action !== "tempo") return complete(answer.state);
            guard(signal);
            const t = answer.transfer;
            if (
                !wallet ||
                !t ||
                t.sender.toLowerCase() !== wallet.address.toLowerCase() ||
                t.id !== quote.ticket ||
                t.cents !== op.cents ||
                t.recipient !== quote.destination
            )
                throw Error("wallet");
            const api = await import("./tempoPeer");
            guard(signal);
            const hash = await api.transferTestTip(
                wallet,
                t.recipient,
                t.cents,
                t.id,
                signal
            );
            if (signal.aborted) return;
            await post({ stage: "record", ticket: quote.ticket, hash });
            if (!signal.aborted) {
                show({ testBalance: undefined });
                finish(true);
                tell("Sent " + priceLabel(t.cents) + " in test AlphaUSD");
            }
        });
    }
    return {
        open,
        close,
        confirm,
        suggest: (offer: Offer) => open(offer.playerId, offer),
        cancel(id: string) {
            if (order?.request === id) close();
        },
        review(op: Operation) {
            if (
                order &&
                (op.action !== order.action ||
                    !("product" in op) ||
                    op.product !== order.product)
            )
                return;
            return run((signal) => prepare(op, signal));
        },
        fund() {
            const op = state.op;
            if (!op || state.data?.state.funded || !state.open || !state.data)
                return;
            return run(async (signal) => {
                show({ quote: undefined });
                const { ticket } = await post({
                    stage: "quote",
                    input: { action: "fund" },
                });
                guard(signal);
                const data = await post({ stage: "confirm", ticket });
                guard(signal);
                if (data.state.receipt?.action !== "fund")
                    throw Error("unavailable");
                show({ data });
                await prepare(op, signal);
            });
        },
        refresh: () =>
            run(async (signal) => {
                await refresh(signal);
            }),
        async link() {
            if (order || !state.data?.tempo) return;
            return run(async (signal) => {
                show({ provider: true });
                const api = await import(
                    "@features/games/commerce/moments/live"
                );
                guard(signal);
                const link = new AbortController();
                const abort = () => link.abort();
                lifetime.signal.addEventListener("abort", abort, {
                    once: true,
                });
                signal.addEventListener("abort", abort, { once: true });
                const payer =
                    wallet ||
                    (await api.openGameWallet(
                        account,
                        false,
                        link.signal,
                        () => {
                            wallet = undefined;
                            show({ testBalance: undefined });
                            close();
                        }
                    ));
                guard(signal);
                if (!payer?.registerTips) throw Error("wallet");
                await payer.registerTips();
                guard(signal);
                signal.removeEventListener("abort", abort);
                wallet = payer;
                const testBalance = await (
                    await import("./tempoPeer")
                ).readTestBalance(wallet.address);
                guard(signal);
                show({ testBalance });
            });
        },
        challenge(message: Record<string, unknown>) {
            if (order || !state.data?.challenge) return;
            return run(async (signal) => {
                const round = await room.ask(message);
                guard(signal);
                show({ round });
                if (round.op === "end" && round.proof) {
                    show({ submitting: true });
                    const result = await post({
                        stage: "claim",
                        proof: round.proof,
                    });
                    if (!signal.aborted) complete(result.state);
                }
            });
        },
        reset() {
            wallet?.dispose();
            wallet = undefined;
            finish();
            show({ testBalance: undefined });
        },
        dispose() {
            live = false;
            clearTimeout(toastTimer);
            lifetime.abort();
            wallet?.dispose();
            finish();
        },
    };
}
export type Visit = ReturnType<typeof socialVisit>;
