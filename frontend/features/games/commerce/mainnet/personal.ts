import {
    currentProof,
    positiveUnits,
    type CashoutQuote,
    type PersonalWallet,
} from "./cashout";
import type { EmbeddedTempo } from "./embedded";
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
    typeof navigator !== "undefined" && !!navigator.locks;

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
    function back() {
        set({
            stage: undefined,
            quote: undefined,
            keep: undefined,
            reviewedBalance: undefined,
            caution: undefined,
            screened: undefined,
        });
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
    function proof(owner: string) {
        const w = state.wallet;
        if (
            !w ||
            !currentProof(owner, w, now()) ||
            saved(owner)?.signature !== w.signature
        )
            throw Error("proof");
        return w;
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
        return ctx.run(label, ms, (signal) => work(owner, signal));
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
        if (state.sweep && !same(state.sweep.to, wallet?.address)) forget();
        set({ wallet, record: readTransfer(owner) });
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
        fresh = false;
        set({ record: readTransfer(quote.owner) });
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
        const release = () => {
            if (sending === signal) sending = undefined;
        };
        signal.addEventListener("abort", release, { once: true });
        try {
            await withTransferLock(owner, async () => {
                if (
                    !current(owner, signal) ||
                    !same(proof(owner).address, quote.to) ||
                    quote.expires <= now() ||
                    !(automatic ? ctx.idle() : ctx.available())
                )
                    throw Error("expired");
                if (automatic || embedded) api.cashout.consume(quote);
                beginTransfer(quote, automatic);
                if (!automatic)
                    set({
                        stage: "activity",
                        quote: undefined,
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
                    if (
                        error?.code === 4001 ||
                        error?.code === "access_denied"
                    ) {
                        clearTransfer(quote);
                        if (current(owner, signal))
                            set({ stage: "amount", record: undefined });
                        throw Error("declined");
                    }
                    throw Error("unconfirmed");
                }
                if (
                    !hash(payment?.transaction) ||
                    !same(owner, payment?.address)
                )
                    throw Error("unconfirmed");
                submitted(quote, payment);
                if (!current(owner, signal)) return;
                const record = readTransfer(owner);
                set({ record });
                if (!record || record.quote.memo !== quote.memo)
                    throw Error("pending");
                await verify(record, signal);
            });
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
        const deadline = setTimeout(() => job.abort(), 35000);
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
            if (auto === job) {
                forget();
                ctx.notify("Auto cash-out stopped. Check wallet activity.");
            }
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
            const record = readTransfer(ctx.owner());
            set({
                record,
                stage:
                    record && record.status !== "verified"
                        ? "activity"
                        : state.wallet
                        ? "amount"
                        : "link",
            });
        },
        activity() {
            if (ctx.available())
                set({ record: readTransfer(ctx.owner()), stage: "activity" });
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
                state.wallet &&
                !state.sweep &&
                !ctx.embedded()
            )
                set({ stage: "keep" });
        },
        review: (units: bigint | "max") =>
            action("Checking transfer…", async (owner, signal) => {
                const api = ctx.provider();
                const wallet = proof(owner);
                const sweep = state.stage === "keep";
                if (
                    sweep &&
                    (ctx.embedded() ||
                        !ctx.gameVisit ||
                        !api.sweep ||
                        !canSweep() ||
                        !positiveUnits(units))
                )
                    throw Error("invalid");
                if (!sweep && state.stage !== "amount") return;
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
                    set({ quote: undefined, stage: "amount" });
                    await transfer(quote, signal);
                },
                120000
            ),
        check: () =>
            action("Checking transfer…", async (owner, signal) => {
                const record = readTransfer(owner);
                if (record?.status === "pending") await verify(record, signal);
            }),
        acknowledge: () =>
            action("Updating activity…", async (owner) => {
                await withTransferLock(owner, async () => {
                    const record = readTransfer(owner);
                    if (
                        record &&
                        record.status !== "verified" &&
                        Date.now() - record.started >= 120000
                    ) {
                        clearTransfer(record.quote);
                        set({ record: undefined, stage: undefined });
                    }
                });
            }),
        enable: () =>
            action(
                "Confirm in Tempo…",
                async (owner, signal) => {
                    const wallet = proof(owner);
                    const keep = state.keep;
                    if (
                        !ctx.gameVisit ||
                        state.stage !== "consent" ||
                        !positiveUnits(keep) ||
                        !canSweep() ||
                        ctx.embedded() ||
                        state.sweep ||
                        !ctx.provider().sweep
                    )
                        throw Error("invalid");
                    const plan = await ctx
                        .provider()
                        .sweep.start(wallet, keep, signal);
                    if (
                        !current(owner, signal) ||
                        !same(plan.owner, owner) ||
                        !same(plan.to, wallet.address) ||
                        plan.keep !== keep ||
                        plan.remaining !== SWEEP_CAP ||
                        plan.expires <= now() ||
                        plan.expires > now() + 900
                    ) {
                        ctx.provider()?.sweep?.forget();
                        throw Error("scope");
                    }
                    set({ sweep: plan, stage: undefined, keep: undefined });
                    timer = setInterval(tick, 20000);
                },
                90000
            ),
        disable: () =>
            action(
                "Remove permission…",
                async (_, signal) => {
                    if (!state.sweep) return;
                    pause();
                    try {
                        await ctx.provider().sweep.revoke(signal);
                    } catch {
                        throw Error("removal");
                    } finally {
                        forget();
                    }
                },
                90000
            ),
    };
}
