import {
    currentProof,
    positiveUnits,
    type CashoutQuote,
    type PersonalWallet,
} from "./cashout";
import type { EmbeddedTempo } from "./embedded";
import { recordCashout } from "./history";
import {
    beginTransfer,
    clearTransfer,
    readTransfer,
    settled,
    submitted,
    withTransferLock,
    type TransferRecord,
} from "./journal";
import { screenTransferDetails } from "./screen";
import {
    excess,
    MAX_FEE,
    MIN_EXCESS,
    SWEEP_CAP,
    type SweepPlan,
} from "./sweep";
import { address, hash, same, type Payment, type TempoProvider } from "./terms";

export type PersonalState = {
    wallet?: PersonalWallet;
    stage?: "link" | "amount" | "review" | "keep" | "consent" | "activity";
    record?: TransferRecord;
    quote?: CashoutQuote;
    sweep?: SweepPlan;
    keep?: bigint;
    reviewedBalance?: bigint;
    caution?: boolean;
    screened?: boolean;
};
type Context = {
    account?: string;
    gameVisit: boolean;
    provider: () => TempoProvider;
    embedded: () => EmbeddedTempo | undefined;
    owner: () => string | undefined;
    available: () => boolean;
    idle: () => boolean;
    update: (value: PersonalState) => void;
    notify: (message: string) => void;
    refresh: (signal: AbortSignal) => Promise<void>;
    run: (
        label: string,
        ms: number,
        work: (signal: AbortSignal) => Promise<void>
    ) => Promise<void>;
};

export function parseAmount(value: string) {
    if (!/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(value)) return;
    const [integer, fraction = ""] = value.split(".");
    const n = BigInt(integer) * 1_000_000n + BigInt(fraction.padEnd(6, "0"));
    return n > 0n ? n : undefined;
}
const now = () => Math.floor(Date.now() / 1000);
const linkKey = (owner: string) =>
    "oncyber.tempo.receiver.v1." + owner.toLowerCase();
function saved(owner: string): PersonalWallet | undefined {
    try {
        return (
            JSON.parse(localStorage.getItem(linkKey(owner)) || "null") ||
            undefined
        );
    } catch {
        return;
    }
}
function store(owner: string, wallet?: PersonalWallet) {
    try {
        if (wallet)
            localStorage.setItem(linkKey(owner), JSON.stringify(wallet));
        else localStorage.removeItem(linkKey(owner));
    } catch {
        throw Error("storage");
    }
}
export const canSweep = () =>
    typeof navigator !== "undefined" && !!navigator.locks?.request;

const clearReview = {
    quote: undefined,
    keep: undefined,
    reviewedBalance: undefined,
    caution: undefined,
    screened: undefined,
};

// These methods live on the top-level wallet only. Neither the game
// message protocol nor the shop access key has a transfer capability.
export function personalWallet(ctx: Context) {
    let state: PersonalState = {};
    let fresh = true;
    let timer: ReturnType<typeof setInterval>;
    let auto: AbortController | undefined;
    let sending: AbortSignal | undefined;
    function set(patch: Partial<PersonalState>) {
        state = { ...state, ...patch };
        ctx.update(state);
    }
    function back(editReview = false) {
        const stage = !editReview
            ? undefined
            : state.stage === "review"
            ? "amount"
            : state.stage === "consent"
            ? "keep"
            : undefined;
        set({ ...clearReview, stage });
    }
    function pause() {
        clearInterval(timer);
        auto?.abort();
        auto = undefined;
    }
    function forget() {
        pause();
        ctx.provider()?.sweep?.forget();
        set({ sweep: undefined });
    }
    function reset() {
        forget();
        fresh = true;
        state = {};
        ctx.update(state);
    }
    const current = (owner: string, signal: AbortSignal) =>
        !signal.aborted && same(ctx.owner(), owner);
    function linked(owner: string) {
        const w = state.wallet;
        const stored = saved(owner);
        const time = now();
        // Another tab may have unlinked or replaced this exact signed proof.
        if (
            w &&
            currentProof(owner, w, time) &&
            currentProof(owner, stored, time) &&
            same(w.address, stored.address) &&
            w.signature === stored.signature &&
            w.nonce === stored.nonce &&
            w.issued === stored.issued
        )
            return w;
    }
    function proof(owner: string) {
        const wallet = linked(owner);
        if (!wallet) throw Error("proof");
        return wallet;
    }
    function pending(owner: string) {
        const record = readTransfer(owner);
        if (!record || record.status === "verified") return false;
        set({ ...clearReview, stage: "activity", record });
        return true;
    }
    function relink(owner: string) {
        if (state.sweep) forget();
        fresh = true;
        const record = readTransfer(owner);
        set({
            ...clearReview,
            wallet: undefined,
            record,
            stage: record && record.status !== "verified" ? "activity" : "link",
        });
    }
    function action(
        label: string,
        work: (owner: string, signal: AbortSignal) => Promise<void>,
        ms = 30000
    ) {
        const owner = ctx.owner();
        if (
            !ctx.available() ||
            !address(owner) ||
            !ctx.provider()?.cashout ||
            sending
        )
            return;
        return ctx.run(label, ms, async (signal) => {
            try {
                await work(owner, signal);
            } catch (error) {
                if (current(owner, signal)) {
                    if (error?.message === "proof") relink(owner);
                    else if (
                        error?.message === "pending" ||
                        error?.message === "busy"
                    )
                        pending(owner);
                }
                throw error;
            }
        });
    }
    async function restore(owner: string, signal: AbortSignal) {
        const api = ctx.provider()?.cashout;
        if (!api) return;
        const stored = saved(owner);
        const wallet =
            stored && (await api.validate(owner, stored))
                ? Object.freeze(stored)
                : undefined;
        if (!current(owner, signal)) return;
        if (!same(state.wallet?.address, wallet?.address)) fresh = true;
        if (state.sweep && !same(state.sweep.to, wallet?.address)) forget();
        const record = readTransfer(owner);
        if (state.stage === "activity" && !record) back();
        if (
            state.stage &&
            state.stage !== "activity" &&
            state.stage !== "link" &&
            (!wallet || !same(state.wallet?.address, wallet.address))
        ) {
            relink(owner);
            return;
        }
        set({ wallet, record });
    }
    async function verify(record: TransferRecord, signal: AbortSignal) {
        const { quote, payment } = record;
        if (
            !payment ||
            !(await ctx.provider().cashout.verify(quote, payment, signal)) ||
            !current(quote.owner, signal)
        )
            throw Error("unconfirmed");
        settled(quote);
        const receipt = readTransfer(quote.owner);
        if (
            receipt?.status === "verified" &&
            receipt.quote.memo === quote.memo &&
            receipt.payment?.transaction === payment.transaction
        )
            void recordCashout(ctx.account, receipt);
        fresh = !same(quote.to, state.wallet?.address);
        set({ record: receipt });
        await ctx.refresh(signal).catch(() => {});
    }
    // Persist before the popup. A lost response can only lead to an
    // activity check, never an automatic second submission.
    async function transfer(
        quote: CashoutQuote,
        signal: AbortSignal,
        automatic = false
    ) {
        const api = ctx.provider();
        const embedded = ctx.embedded();
        const owner = quote.owner;
        if (sending) throw Error("busy");
        sending = signal;
        let stop: () => void;
        const stopped = new Promise<void>((resolve) => {
            stop = resolve;
        });
        const release = () => {
            if (sending === signal) sending = undefined;
            stop();
        };
        signal.addEventListener("abort", release, { once: true });
        async function submit() {
            if (
                !current(owner, signal) ||
                !same(proof(owner).address, quote.to) ||
                quote.expires <= now() ||
                !(automatic ? ctx.idle() : ctx.available())
            )
                throw Error("expired");
            // A delayed browser lock can outlive the click. Stop before
            // writing a receipt marker if no wallet can open on this gesture.
            if (
                !automatic &&
                (document.hidden ||
                    navigator.userActivation?.isActive === false)
            )
                throw Error("popup");
            if (automatic || embedded) api.cashout.consume(quote);
            beginTransfer(quote, automatic);
            if (!automatic)
                set({
                    ...clearReview,
                    stage: "activity",
                    record: readTransfer(owner),
                });
            let payment: Payment;
            try {
                payment = await (automatic
                    ? api.sweep.send(quote, signal)
                    : embedded
                    ? embedded.sendCashout(quote, signal)
                    : api.cashout.send(quote, signal));
            } catch (error) {
                // A popup that never opened is safe to retry. A window
                // that opened and later closed could have submitted.
                const blocked =
                    !automatic &&
                    !embedded &&
                    error?.name === "Actions.account.BlockedError";
                if (
                    blocked ||
                    error?.code === 4001 ||
                    error?.code === "access_denied"
                ) {
                    clearTransfer(quote);
                    if (!automatic && current(owner, signal))
                        set({ stage: "amount", record: undefined });
                    throw Error(blocked ? "popup" : "declined");
                }
                throw Error("unconfirmed");
            }
            if (!hash(payment?.transaction) || !same(owner, payment?.address))
                throw Error("unconfirmed");
            submitted(quote, payment);
        }
        try {
            // A stalled popup must not keep the Web Lock after cancellation.
            // Its marker survives, and only a matching late hash can update it.
            await withTransferLock(owner, () =>
                Promise.race([submit(), stopped])
            );
            if (!current(owner, signal)) return;
            const record = readTransfer(owner);
            set({ record });
            if (!record || record.quote.memo !== quote.memo)
                throw Error("pending");
            // Receipt checks are read-only and can be retried without signing.
            await verify(record, signal);
        } finally {
            signal.removeEventListener("abort", release);
            release();
            if (current(owner, signal)) set({ record: readTransfer(owner) });
        }
    }
    // Poll only while this visit is active. A game event never schedules
    // or triggers a transfer. Stop on any uncertain result or changed proof.
    async function tick() {
        const plan = state.sweep;
        if (!plan || now() >= plan.expires - 5) return forget();
        if (
            auto ||
            sending ||
            !ctx.idle() ||
            document.hidden ||
            !document.hasFocus()
        )
            return;
        const job = (auto = new AbortController());
        const { signal } = job;
        const stop = () => {
            if (auto !== job) return;
            forget();
            ctx.notify("Auto cash-out stopped. Check wallet activity.");
        };
        const deadline = setTimeout(stop, 35000);
        try {
            const api = ctx.provider();
            const previous = readTransfer(plan.owner);
            if (previous && previous.status !== "verified")
                throw Error("pending");
            const wallet = proof(plan.owner);
            const balance = await api.balance(plan.owner);
            const units = excess(plan, balance, now());
            if (!units || !ctx.idle() || !current(plan.owner, signal)) return;
            const quote = await api.cashout.quote(
                plan.owner,
                wallet,
                units,
                signal
            );
            if (
                !same(quote.to, plan.to) ||
                quote.units !== units ||
                quote.fee > MAX_FEE
            )
                throw Error("fee");
            if (!current(plan.owner, signal) || !ctx.idle()) return;
            await transfer(quote, signal, true);
            if (!current(plan.owner, signal)) return;
            const remaining = plan.remaining - quote.units - MAX_FEE;
            if (remaining < MIN_EXCESS + MAX_FEE) forget();
            else set({ sweep: { ...plan, remaining } });
            ctx.notify("Sent to your personal wallet");
        } catch {
            stop();
        } finally {
            clearTimeout(deadline);
            if (auto === job) auto = undefined;
        }
    }
    return {
        restore,
        reset,
        back,
        busy: () => !!sending,
        start() {
            if (!ctx.available() || sending) return;
            const owner = ctx.owner();
            if (!address(owner) || pending(owner)) return;
            if (!linked(owner)) return relink(owner);
            set({
                ...clearReview,
                stage: "amount",
                record: readTransfer(owner),
            });
        },
        activity() {
            if (!ctx.available() || sending) return;
            const record = readTransfer(ctx.owner());
            set({
                ...clearReview,
                record,
                stage: record ? "activity" : undefined,
            });
        },
        unlink: () =>
            action("Removing…", async (owner) => {
                if (!state.wallet || state.sweep) return;
                store(owner);
                set({ wallet: undefined, stage: undefined, quote: undefined });
            }),
        link: () =>
            action(
                "Confirm in your wallet…",
                async (owner, signal) => {
                    if (state.stage !== "link" || state.sweep) return;
                    const wallet = await ctx
                        .provider()
                        .cashout.link(owner, signal);
                    if (!current(owner, signal)) return;
                    if (!currentProof(owner, wallet, now()))
                        throw Error("proof");
                    store(owner, wallet);
                    fresh = true;
                    set({ wallet: Object.freeze(wallet), stage: "amount" });
                },
                90000
            ),
        keep() {
            if (
                ctx.available() &&
                !sending &&
                state.wallet &&
                !state.sweep &&
                !ctx.embedded()
            ) {
                const owner = ctx.owner();
                if (!address(owner) || pending(owner)) return;
                if (!linked(owner)) return relink(owner);
                set({ ...clearReview, stage: "keep" });
            }
        },
        review: (units: bigint | "max") =>
            action("Checking transfer…", async (owner, signal) => {
                const api = ctx.provider();
                const sweep = state.stage === "keep";
                if (state.stage === "review") {
                    if (!state.quote || state.quote.expires > now()) return;
                    set({ ...clearReview, stage: "amount" });
                }
                if (!sweep && state.stage !== "amount") return;
                if (pending(owner)) return;
                const wallet = proof(owner);
                if (
                    sweep &&
                    (ctx.embedded() ||
                        !ctx.gameVisit ||
                        !api.sweep ||
                        !canSweep() ||
                        !positiveUnits(units))
                )
                    throw Error("invalid");
                const balance = await api.balance(owner);
                if (!current(owner, signal)) return;
                const quote = sweep
                    ? undefined
                    : await api.cashout.quote(owner, wallet, units, signal);
                if (
                    quote &&
                    (!same(quote.owner, owner) ||
                        !same(quote.to, wallet.address) ||
                        (units !== "max" && quote.units !== units) ||
                        quote.fee > MAX_FEE)
                )
                    throw Error("fee");
                const result = await screenTransferDetails(
                    sweep
                        ? {
                              action: "sweep",
                              units: SWEEP_CAP,
                              newDestination: fresh,
                          }
                        : {
                              action: "cashout",
                              units: quote.units,
                              balance,
                              fee: quote.fee,
                              newDestination: fresh,
                          },
                    signal
                );
                if (!current(owner, signal)) return;
                if (pending(owner)) return;
                proof(owner);
                if (quote && quote.expires <= now()) throw Error("expired");
                if (result.decision === "block")
                    throw Error(
                        result.source === "unavailable" ? "screen" : "blocked"
                    );
                set({
                    quote,
                    keep: sweep ? (units as bigint) : undefined,
                    reviewedBalance: balance,
                    stage: sweep ? "consent" : "review",
                    caution: result.decision === "review",
                    screened: result.source === "ai",
                });
            }),
        send: () =>
            action(
                "Sending…",
                async (owner, signal) => {
                    const quote = state.quote;
                    if (
                        state.stage !== "review" ||
                        !quote ||
                        !same(owner, quote.owner)
                    )
                        return;
                    // Hold the review in place while acquiring the lock.
                    // Never flash the amount editor en route to the receipt.
                    try {
                        await transfer(quote, signal);
                    } finally {
                        if (state.quote === quote)
                            set({ ...clearReview, stage: "amount" });
                    }
                },
                120000
            ),
        check: () =>
            action("Checking transfer…", async (owner, signal) => {
                const record = readTransfer(owner);
                if (state.stage !== "activity") return;
                const displayed = state.record?.quote.memo;
                set({ record, stage: record ? "activity" : undefined });
                if (
                    record?.status === "pending" &&
                    record.quote.memo === displayed
                )
                    await verify(record, signal);
            }),
        acknowledge: () =>
            action("Updating activity…", async (owner, signal) => {
                const displayed = state.record;
                if (state.stage !== "activity" || !displayed) return;
                await withTransferLock(owner, async () => {
                    if (!current(owner, signal)) return;
                    const record = readTransfer(owner);
                    if (
                        record &&
                        record.quote.memo === displayed.quote.memo &&
                        record.status === displayed.status &&
                        record.status !== "verified" &&
                        Date.now() - record.started >= 120000
                    ) {
                        clearTransfer(record.quote);
                        set({
                            ...clearReview,
                            record: undefined,
                            stage: undefined,
                        });
                    } else {
                        set({ record, stage: record ? "activity" : undefined });
                    }
                });
            }),
        enable: () =>
            action(
                "Confirm in Tempo…",
                async (owner, signal) => {
                    if (state.stage !== "consent" || pending(owner)) return;
                    const wallet = proof(owner);
                    const keep = state.keep;
                    const sweep = ctx.provider().sweep;
                    if (
                        !ctx.gameVisit ||
                        !positiveUnits(keep) ||
                        !canSweep() ||
                        ctx.embedded() ||
                        state.sweep ||
                        !sweep
                    )
                        throw Error("invalid");
                    const cancel = () => sweep.forget();
                    signal.addEventListener("abort", cancel, { once: true });
                    let plan: SweepPlan;
                    try {
                        plan = await sweep.start(wallet, keep, signal);
                    } finally {
                        signal.removeEventListener("abort", cancel);
                    }
                    if (!current(owner, signal)) return;
                    if (!linked(owner)) {
                        sweep.forget();
                        throw Error("proof");
                    }
                    if (pending(owner)) return sweep.forget();
                    if (
                        !same(plan.owner, owner) ||
                        !same(plan.to, wallet.address) ||
                        plan.keep !== keep ||
                        plan.remaining !== SWEEP_CAP ||
                        !Number.isSafeInteger(plan.expires) ||
                        plan.expires <= now() ||
                        plan.expires > now() + 900
                    ) {
                        sweep.forget();
                        throw Error("scope");
                    }
                    set({ ...clearReview, sweep: plan, stage: undefined });
                    timer = setInterval(tick, 20000);
                },
                90000
            ),
        disable: () =>
            action(
                "Remove permission…",
                async (_, signal) => {
                    const plan = state.sweep;
                    if (!plan) return;
                    pause();
                    const stop = () => {
                        if (state.sweep === plan) forget();
                    };
                    signal.addEventListener("abort", stop, { once: true });
                    try {
                        await ctx.provider().sweep.revoke(signal);
                    } catch {
                        throw Error("removal");
                    } finally {
                        signal.removeEventListener("abort", stop);
                        stop();
                    }
                },
                90000
            ),
    };
}
