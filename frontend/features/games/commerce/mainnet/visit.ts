import type { Offer } from "../social/bridge";
import {
    PRICE,
    CAP,
    hash,
    same,
    address,
    RECIPIENT,
    type TempoProvider,
    type Payment,
    type Grant,
} from "./terms";

export interface State {
    open: boolean;
    buying?: boolean;
    busy?: string;
    message?: string;
    receipt?: string;
    checking?: boolean;
    grant?: Grant;
    owner?: string;
    balance?: bigint;
    notice?: string;
    ready?: boolean;
    funding?: boolean;
}

const now = () => Math.floor(Date.now() / 1000);
const memo = () =>
    "0x" +
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
        x.toString(16).padStart(2, "0")
    ).join("");
const timedOut = "That took too long. Check Tempo before trying again.";
const uncertain =
    "Payment unconfirmed. Check Tempo activity before buying again.";
const insufficient =
    "Add OUSD on Tempo for the drink and network fee, then try again.";

export function mainnetVisit(
    load: () => Promise<TempoProvider>,
    active: () => boolean,
    update: (state: State) => void
) {
    let api: TempoProvider | undefined, order: Offer | undefined;
    let state: State = { open: false },
        controller: AbortController | undefined;
    let pending: { payment: Payment; memo: string } | undefined;
    let charging = false,
        disposed = false,
        last = -Infinity;
    let idle: ReturnType<typeof setTimeout>,
        expiry: ReturnType<typeof setTimeout>,
        toast: ReturnType<typeof setTimeout>;
    const show = (value: Partial<State>) => {
        if (!disposed) update((state = { ...state, ...value }));
    };
    const drop = () => {
        clearTimeout(expiry);
        api?.forget();
        show({ grant: undefined });
    };
    function end(bought = false, reason: "failed" | "cancelled" = "cancelled") {
        clearTimeout(idle);
        const prior = order;
        order = undefined;
        controller?.abort();
        controller = undefined;
        charging = false;
        show({
            open: false,
            buying: false,
            checking: false,
            funding: false,
            busy: undefined,
            message: undefined,
        });
        prior?.finish(bought ? { ok: true } : { ok: false, reason });
    }
    function close() {
        if (charging) return;
        end();
    }
    // An SDK call or a blocked popup must never own the sidebar indefinitely.
    async function run(
        label: string,
        ms: number,
        work: (signal: AbortSignal) => Promise<void>
    ) {
        if (disposed || controller || !active()) return;
        const local = new AbortController();
        controller = local;
        const { signal } = local;
        let timer: ReturnType<typeof setTimeout>;
        const stopped = new Promise<never>((_, reject) => {
            signal.addEventListener("abort", () => reject(Error("stopped")), {
                once: true,
            });
            timer = setTimeout(() => local.abort(), ms);
        });
        show({ busy: label, message: undefined });
        try {
            await Promise.race([work(signal), stopped]);
        } catch (error) {
            if (controller !== local || disposed) return;
            const denied =
                error?.code === 4001 ||
                error?.code === "access_denied" ||
                /BlockedError|ClosedError|CancelledError/.test(error?.name);
            const message =
                error?.message === "funds"
                    ? insufficient
                    : error?.message === "account"
                    ? "Check your Tempo address. Use the same account and a different address from the shop."
                    : denied
                    ? "Tempo was closed or blocked. Allow pop-ups to continue."
                    : charging
                    ? uncertain
                    : signal.aborted
                    ? timedOut
                    : "Couldn’t reach Tempo. Please try again.";
            if (charging) {
                drop();
                if (!denied && error?.message !== "funds" && !pending)
                    end(false, "failed");
            }
            show({ open: true, checking: !!pending, message });
        } finally {
            clearTimeout(timer);
            if (controller === local) {
                controller = undefined;
                charging = false;
                show({ busy: undefined });
            }
        }
    }
    function init() {
        if (api || controller) return;
        return run("Opening Tempo…", 12000, async (signal) => {
            const provider = await load();
            if (signal.aborted) return;
            api = provider;
            show({ ready: true });
        });
    }
    function manage() {
        if (!active() || order || controller || disposed) return;
        show({
            open: true,
            message: pending ? uncertain : undefined,
            checking: !!pending,
            notice: undefined,
        });
        void init();
    }
    function suggest(offer: Offer) {
        if (
            disposed ||
            !active() ||
            offer.action !== "buy" ||
            offer.product !== "lemonade"
        )
            return offer.finish({ ok: false, reason: "unavailable" });
        if (pending) manage();
        if (order || controller || state.open || pending)
            return offer.finish({ ok: false, reason: "busy" });
        order = offer;
        idle = setTimeout(close, 120000);
        const auto =
            state.grant &&
            state.grant.expires > now() + 3 &&
            state.grant.remaining > PRICE &&
            performance.now() - last > 5500 &&
            navigator.userActivation?.isActive;
        show({
            open: !auto,
            buying: true,
            message: undefined,
            notice: undefined,
        });
        if (auto) return void pay("allowance");
        void init();
    }
    async function verify(signal: AbortSignal) {
        const receipt = pending;
        if (!receipt) return;
        const ok = await api.verify(receipt.payment, receipt.memo, signal);
        if (signal.aborted) return;
        if (!ok) throw Error("unconfirmed");
        const { transaction, address: owner } = receipt.payment;
        show({ receipt: transaction, owner, balance: undefined });
        if (state.grant) {
            try {
                const previous = state.grant;
                const left = await api.remaining();
                if (signal.aborted) return;
                if (
                    left < 0 ||
                    left > previous.remaining - PRICE ||
                    left <= PRICE ||
                    previous.expires <= now()
                )
                    drop();
                else show({ grant: { ...previous, remaining: left } });
            } catch {
                if (!signal.aborted) drop();
            }
        }
        if (signal.aborted) return;
        pending = undefined;
        last = performance.now();
        const served = !!order;
        end(true);
        clearTimeout(toast);
        show({
            notice: served ? "Lemonade paid · 2¢" : "Payment verified · 2¢",
        });
        toast = setTimeout(() => show({ notice: undefined }), 4500);
    }
    function pay(paymentMode: "once" | "authorize" | "allowance") {
        const intent = order,
            provider = api;
        if (
            !intent ||
            !provider ||
            pending ||
            (!state.open && paymentMode !== "allowance")
        )
            return;
        return run(
            paymentMode === "allowance" ? "Paying 2¢…" : "Confirm in Tempo…",
            paymentMode === "allowance" ? 35000 : 100000,
            async (signal) => {
                if (paymentMode === "authorize") {
                    const signed = await provider.authorize(signal);
                    if (signal.aborted) return;
                    if (
                        signed.remaining !== CAP ||
                        !address(signed.address) ||
                        same(signed.address, RECIPIENT) ||
                        signed.expires <= now() + 3 ||
                        !active() ||
                        intent !== order ||
                        (state.owner && !same(signed.address, state.owner))
                    ) {
                        api.forget();
                        throw Error("account");
                    }
                    show({
                        grant: signed,
                        owner: signed.address,
                        balance: undefined,
                    });
                    clearTimeout(expiry);
                    expiry = setTimeout(
                        drop,
                        Math.max(0, signed.expires * 1000 - Date.now())
                    );
                }
                if (
                    paymentMode !== "once" &&
                    (!state.grant ||
                        state.grant.expires <= now() + 3 ||
                        state.grant.remaining <= PRICE)
                )
                    throw Error("expired");
                if (!active() || signal.aborted || intent !== order) {
                    drop();
                    return;
                }
                const id = memo();
                show({ receipt: undefined });
                charging = true;
                last = performance.now();
                const signer =
                    paymentMode === "once" ? undefined : state.grant.address;
                const payment = await (paymentMode === "once"
                    ? api.once(id, signal)
                    : api.spend(id, signal));
                if (signal.aborted) return;
                if (
                    !hash(payment.transaction) ||
                    !address(payment.address) ||
                    same(payment.address, RECIPIENT) ||
                    (signer && !same(signer, payment.address))
                )
                    throw Error("unconfirmed");
                pending = { payment, memo: id };
                show({
                    receipt: payment.transaction,
                    busy: "Verifying payment…",
                });
                await verify(signal);
            }
        );
    }
    async function refresh(signal: AbortSignal) {
        const owner = state.owner;
        if (!owner) return;
        const balance = await api.balance(owner);
        if (!signal.aborted) show({ balance });
    }
    return {
        manage,
        suggest,
        close,
        init,
        cancel(id: string) {
            if (order?.request === id) close();
        },
        confirm: (allow: boolean) =>
            pay(state.grant ? "allowance" : allow ? "authorize" : "once"),
        retry: () =>
            pending &&
            run("Checking receipt…", 22000, async (signal) => {
                charging = true;
                await verify(signal);
            }),
        connect: () =>
            api &&
            state.open &&
            run("Continue in Tempo…", 65000, async (signal) => {
                const owner = await api.connect(signal);
                if (signal.aborted) return;
                if (
                    !address(owner) ||
                    same(owner, RECIPIENT) ||
                    (state.grant && !same(owner, state.grant.address))
                )
                    throw Error("account");
                show({
                    owner,
                    balance: undefined,
                    funding: true,
                    busy: "Checking balance…",
                });
                await refresh(signal);
            }),
        fund: () =>
            api &&
            state.open &&
            state.funding &&
            run("Continue in Tempo…", 90000, async (signal) => {
                await api.fund(state.owner, signal);
                if (signal.aborted) return;
                show({ busy: "Checking balance…" });
                await refresh(signal);
            }),
        refresh: () =>
            api && state.open && run("Checking balance…", 10000, refresh),
        revoke: () =>
            api &&
            state.open &&
            state.grant &&
            run("Confirm in Tempo…", 65000, async (signal) => {
                await api.revoke(signal);
                if (!signal.aborted) drop();
            }),
        stop() {
            if (!controller) return;
            controller.abort();
        },
        reset() {
            clearTimeout(toast);
            controller?.abort();
            drop();
            end();
            api = undefined;
            pending = undefined;
            state = { open: false };
            show({});
        },
        dispose() {
            disposed = true;
            clearTimeout(toast);
            drop();
            end();
            api = undefined;
            pending = undefined;
        },
    };
}
export type MainnetVisit = ReturnType<typeof mainnetVisit>;
