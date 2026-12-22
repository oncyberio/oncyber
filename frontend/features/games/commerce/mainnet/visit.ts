import type { EmbeddedTempo } from "./embedded";
import { personalWallet, type PersonalState } from "./personal";
import {
    localScreen,
    screenTransfer,
    screeningEnabled,
    type Decision,
} from "./screen";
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
    deposit?: "received" | "closed";
    embedded?: boolean;
    embeddedAvailable?: boolean;
    connectingEmbedded?: boolean;
    automaticAvailable?: boolean;
    personal?: PersonalState;
    allowanceCheck?: Decision;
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
    update: (state: State) => void,
    options: {
        connectEmbedded?: (
            signal: AbortSignal,
            disconnected: () => void
        ) => Promise<EmbeddedTempo>;
        gameVisit?: boolean;
    } = {}
) {
    let api: TempoProvider | undefined, order: Offer | undefined;
    let embedded: EmbeddedTempo | undefined;
    let reading: AbortController | undefined;
    let state: State = { open: false },
        controller: AbortController | undefined;
    let pending: { payment: Payment; memo: string } | undefined;
    // Remember an interrupted purchase across reloads in this tab. A saved
    // flag can only require review. It can never fulfill a game request.
    const interrupted = "oncyber:tempo:lemonade:unsettled";
    let needsReview = false;
    try {
        needsReview = sessionStorage.getItem(interrupted) === "1";
    } catch {
        /* Session storage may be unavailable. */
    }
    function markPayment(unsettled: boolean) {
        needsReview = unsettled;
        try {
            if (unsettled) sessionStorage.setItem(interrupted, "1");
            else sessionStorage.removeItem(interrupted);
        } catch {
            /* Keep the in-memory guard for this visit. */
        }
    }
    let charging = false,
        disposed = false,
        last = -Infinity;
    let idle: ReturnType<typeof setTimeout>,
        expiry: ReturnType<typeof setTimeout>,
        toast: ReturnType<typeof setTimeout>;
    const show = (value: Partial<State>) => {
        if (!disposed) update((state = { ...state, ...value }));
    };
    const personal = personalWallet({
        provider: () => api,
        embedded: () => embedded,
        owner: () => state.owner,
        gameVisit: !!options.gameVisit,
        available: () =>
            !disposed &&
            state.open &&
            !order &&
            !pending &&
            !state.buying &&
            active(),
        idle: () =>
            !disposed &&
            !state.open &&
            !controller &&
            !order &&
            !pending &&
            active(),
        update: (value) => show({ personal: value }),
        notify: (notice) => {
            if (disposed || state.open) return;
            clearTimeout(toast);
            show({ notice });
            toast = setTimeout(() => show({ notice: undefined }), 6000);
        },
        run,
        refresh,
    });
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
        reading?.abort();
        personal.back();
        show({
            allowanceCheck: undefined,
            open: false,
            buying: false,
            checking: false,
            connectingEmbedded: false,
            funding: false,
            deposit: undefined,
            busy: undefined,
            message: undefined,
        });
        prior?.finish(bought ? { ok: true } : { ok: false, reason });
    }
    // Timed provider operations can span the game's original 3 minute
    // response window. Renew only for real interactions, never for polling.
    function armIdle() {
        clearTimeout(idle);
        if (order && !controller) {
            order.keepOpen?.();
            idle = setTimeout(close, 120000);
        }
    }
    function close() {
        if (charging || personal.busy()) return;
        end();
    }
    // An SDK call or a blocked popup must never own the sidebar indefinitely.
    async function run(
        label: string,
        ms: number,
        work: (signal: AbortSignal) => Promise<void>
    ) {
        if (disposed || controller || !active()) return;
        reading?.abort();
        clearTimeout(idle);
        order?.keepOpen?.();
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
            const reason = error?.message;
            const walletError = {
                wallet: "Open Oncyber in a wallet browser or enable a browser wallet to link it.",
                proof: "Link your personal wallet again to verify the address.",
                expired: "This review expired. Check the amount again.",
                storage:
                    "Allow storage on this device to keep a transfer receipt.",
                pending:
                    "A previous transfer needs checking. Open activity first.",
                busy: "Another transfer is still open. Check your other tabs.",
                screen: "Security checks are unavailable. Try again shortly.",
                blocked: "Oncyber blocked this request during security checks.",
                invalid:
                    "Enter an amount greater than zero, with up to six decimals.",
                fee: "The network fee is too high. Please try again later.",
                scope: "The spending permission didn’t match your review.",
                inactive:
                    "Return to Oncyber to review your limit again. No drink was purchased.",
                declined: "Transfer cancelled.",
                popup: "Allow wallet pop-ups and review the transfer again. Nothing was sent.",
                removal:
                    "Auto cash-out stopped here. Revoke the key in Tempo or let it expire within 15 minutes.",
                unconfirmed: "Check your wallet activity before sending again.",
            };
            const message =
                !charging &&
                typeof reason === "string" &&
                Object.hasOwn(walletError, reason)
                    ? walletError[reason]
                    : state.connectingEmbedded
                    ? "Couldn’t verify your game wallet. Check your sign-in and try again."
                    : !order && reason === "funds"
                    ? "Leave enough OUSD for the network fee."
                    : !order && reason === "account"
                    ? "Use a different personal wallet that you control on Tempo."
                    : error?.message === "funds"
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
                if (!pending) {
                    if (denied || reason === "funds") markPayment(false);
                    else end(false, "failed");
                }
            }
            show({
                open: true,
                checking: needsReview,
                message,
                connectingEmbedded: false,
            });
        } finally {
            clearTimeout(timer);
            if (controller === local) {
                controller = undefined;
                charging = false;
                show({ busy: undefined });
                armIdle();
            }
        }
    }
    function init() {
        if (api || controller) return;
        return run("Opening Tempo…", 12000, async (signal) => {
            const provider = await load();
            if (signal.aborted) return;
            api = provider;
            show({
                ready: true,
                embeddedAvailable: !!options.connectEmbedded,
                automaticAvailable: !!options.gameVisit && !!provider.sweep,
            });
        });
    }
    function manage() {
        if (
            !active() ||
            order ||
            controller ||
            disposed ||
            state.open ||
            personal.busy()
        )
            return;
        show({
            open: true,
            message: needsReview ? uncertain : undefined,
            checking: needsReview,
            notice: undefined,
        });
        if (api && state.owner && !pending) {
            // Reading the balance must never delay a revoke click or its popup.
            const read = (reading = new AbortController());
            void refresh(read.signal).catch(() => {
                if (!read.signal.aborted) show({ balance: undefined });
            });
        } else void init();
    }
    function suggest(offer: Offer) {
        if (
            disposed ||
            !active() ||
            offer.action !== "buy" ||
            offer.product !== "lemonade"
        )
            return offer.finish({ ok: false, reason: "unavailable" });
        if (needsReview) manage();
        if (order || controller || state.open || needsReview || personal.busy())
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
        markPayment(false);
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
            needsReview ||
            (embedded && paymentMode !== "once") ||
            (paymentMode === "authorize" &&
                (screeningEnabled
                    ? !state.allowanceCheck || state.allowanceCheck === "block"
                    : localScreen({
                          action: "allowance",
                          units: CAP,
                          balance: state.balance,
                      }) === "block")) ||
            (!state.open && paymentMode !== "allowance")
        )
            return;
        return run(
            paymentMode === "allowance"
                ? "Paying 2¢…"
                : embedded
                ? "Confirm payment…"
                : "Confirm in Tempo…",
            paymentMode === "allowance" ? 35000 : 100000,
            async (signal) => {
                if (paymentMode === "authorize") {
                    const signed = await provider.authorize(signal);
                    if (signal.aborted) return;
                    if (!active()) {
                        api.forget();
                        throw Error("inactive");
                    }
                    if (
                        signed.remaining !== CAP ||
                        !address(signed.address) ||
                        same(signed.address, RECIPIENT) ||
                        signed.expires <= now() + 3 ||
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
                markPayment(true);
                last = performance.now();
                const signer =
                    paymentMode === "once" ? state.owner : state.grant.address;
                const payment = await (paymentMode === "once"
                    ? embedded
                        ? embedded.once(id, signal)
                        : api.once(id, signal, state.owner)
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
        if (!signal.aborted && same(state.owner, owner)) {
            show({ balance });
            if (!order) await personal.restore(owner, signal);
        }
    }
    function peekBalance() {
        const owner = state.owner;
        if (
            !api ||
            !owner ||
            !state.open ||
            !state.funding ||
            !active() ||
            disposed ||
            controller ||
            (reading && !reading.signal.aborted)
        )
            return;
        const read = (reading = new AbortController());
        const timeout = setTimeout(() => read.abort(), 10000);
        void api
            .balance(owner)
            .then((balance) => {
                if (
                    !read.signal.aborted &&
                    state.funding &&
                    same(state.owner, owner)
                )
                    show({ balance });
            })
            .catch(() => {
                // Preserve the last known value. The manual refresh reports errors.
            })
            .finally(() => {
                clearTimeout(timeout);
                if (reading === read) reading = undefined;
            });
    }
    function disconnect() {
        reading?.abort();
        personal.reset();
        embedded?.dispose();
        embedded = undefined;
        show({
            owner: undefined,
            balance: undefined,
            embedded: false,
            connectingEmbedded: false,
            funding: false,
            receipt: undefined,
        });
    }
    function chooseEmbedded() {
        if (
            !options.connectEmbedded ||
            !api ||
            !state.open ||
            state.owner ||
            pending
        )
            return;
        return run("Connecting…", 90000, async (signal) => {
            show({ connectingEmbedded: true });
            let session: EmbeddedTempo;
            session = await options.connectEmbedded(signal, () => {
                if (session && embedded === session) {
                    controller?.abort();
                    disconnect();
                }
            });
            if (
                signal.aborted ||
                !address(session.address) ||
                same(session.address, RECIPIENT)
            ) {
                session.dispose();
                throw Error("account");
            }
            embedded = session;
            // The login signal is still tied to this signer while the
            // initial balance loads. Never retain a disposed wallet.
            signal.addEventListener(
                "abort",
                () => {
                    if (embedded === session) disconnect();
                },
                { once: true }
            );
            show({
                connectingEmbedded: false,
                embedded: true,
                owner: session.address,
                busy: "Checking balance…",
            });
            await refresh(signal);
        });
    }
    return {
        personal,
        peekBalance,
        back() {
            if (state.open && !controller) {
                reading?.abort();
                personal.back(true);
                show({
                    message: undefined,
                    funding: false,
                    deposit: undefined,
                });
                armIdle();
            }
        },
        chooseEmbedded,
        disconnect() {
            if (
                !order &&
                !controller &&
                !pending &&
                !state.grant &&
                !state.personal?.sweep &&
                !personal.busy() &&
                state.open
            )
                disconnect();
        },
        checkAllowance() {
            if (!state.open || !order || state.grant || embedded || !api)
                return;
            if (!screeningEnabled) {
                const allowanceCheck = localScreen({
                    action: "allowance",
                    units: CAP,
                    balance: state.balance,
                });
                show({
                    allowanceCheck,
                    message:
                        allowanceCheck === "block" ? insufficient : undefined,
                });
                return;
            }
            show({ allowanceCheck: undefined });
            return run("Checking limit…", 5500, async (signal) => {
                const allowanceCheck = await screenTransfer(
                    { action: "allowance", units: CAP, balance: state.balance },
                    signal
                );
                if (!signal.aborted)
                    show({
                        allowanceCheck,
                        message:
                            allowanceCheck === "block"
                                ? "Couldn’t approve this limit. You can still pay once."
                                : undefined,
                    });
            });
        },
        manage,
        suggest,
        close,
        init,
        cancel(id: string) {
            if (order?.request === id) close();
        },
        confirm: (allow: boolean) =>
            pay(state.grant ? "allowance" : allow ? "authorize" : "once"),
        dismissUnconfirmed() {
            if (!state.open || controller || !state.checking || !needsReview)
                return;
            pending = undefined;
            markPayment(false);
            end(false, "failed");
        },
        retry: () =>
            pending &&
            run("Checking receipt…", 22000, async (signal) => {
                charging = true;
                await verify(signal);
            }),
        connect: (funding = true) =>
            api &&
            state.open &&
            run("Continue in Tempo…", 65000, async (signal) => {
                const owner = state.owner || (await api.connect(signal));
                if (signal.aborted) return;
                if (
                    !address(owner) ||
                    same(owner, RECIPIENT) ||
                    (state.grant && !same(owner, state.grant.address))
                )
                    throw Error("account");
                show({
                    owner,
                    deposit: undefined,
                    funding,
                    busy: "Checking balance…",
                });
                await refresh(signal);
            }),
        fund: () =>
            api &&
            state.open &&
            state.funding &&
            !embedded &&
            state.deposit !== "received" &&
            run("Continue in Tempo…", 90000, async (signal) => {
                const result = await api.fund(state.owner, signal);
                if (signal.aborted) return;
                show({
                    busy: "Checking balance…",
                    deposit:
                        result === "received" || result === "closed"
                            ? result
                            : undefined,
                });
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
            disconnect();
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
            disconnect();
            end();
            api = undefined;
            pending = undefined;
        },
    };
}
export type MainnetVisit = ReturnType<typeof mainnetVisit>;
