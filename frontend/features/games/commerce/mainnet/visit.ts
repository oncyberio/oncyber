import { commerceTokens } from "@styles/tokens/commerce";
import { lastDevice } from "../../../../../games/runtime/src/pad";
import { rumble } from "../../../../../games/runtime/src/rumble";
import { paymentReview } from "./browserState";
import { previewIssues } from "./previewIssues";
import { consentStore } from "./consent";
import { purchaseFeedback } from "./purchaseFeedback";
import { recordPurchase } from "./history";
import { visitAllowance } from "./visitAllowance";
import {
    visitFunds,
    UNTIL_REMOVED,
    type ParkFunds,
    type VisitFunds,
} from "./visitFunds";
import type { LunaStorage } from "./lunaAllowance";
import type { EmbeddedTempo } from "./embedded";
import { relayRecipient, validRelayInput } from "./relayFunding";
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
    CHAIN,
    OUSD,
    MAX_DRINK_FEE,
    REMEMBER_FOR,
    LIFETIME,
    fundingAmount,
    CAP,
    isValidCap,
    hash,
    neverPaid,
    same,
    address,
    RECIPIENT,
    PHOTO_PRICE,
    type TempoProvider,
    type Payment,
    type Grant,
} from "./terms";

type DirectDeposit = { amount: string; source: string; owner: string };

export interface BirdFundingAccess {
    walletFunding: boolean;
    embeddedFunding: boolean;
    readBalance(): Promise<bigint>;
    addEmbeddedFunds(
        signal: AbortSignal,
        direct?: DirectDeposit
    ): Promise<string | undefined>;
}

/** What became of a bird, for a visitor who may have walked on. */
export type BirdNews =
    | string
    | { name: string; price?: string; image?: string };

export interface State {
    open: boolean;
    account?: string;
    rememberAvailable?: boolean;
    restoreProblem?: boolean;
    canDiscardLimit?: boolean;
    paused?: boolean;
    buying?: boolean;
    busy?: string;
    message?: string;
    receipt?: string;
    checking?: boolean;
    /** This order's own payment was sent, and nobody can tell yet how it ended. */
    awaiting?: boolean;
    needsReview?: boolean;
    grant?: Grant;
    owner?: string;
    balance?: bigint;
    balanceStatus?: "loading" | "failed";
    notice?: string;
    /** A bird that is paid for and still on its way. */
    birdStatus?: string;
    purchase?: {
        fee?: bigint;
        automatic?: boolean;
        bird?: Exclude<BirdNews, string>;
    };
    visitAllowanceAvailable?: boolean;
    parkBudget?: boolean;
    persistentPark?: boolean;
    ready?: boolean;
    funding?: boolean;
    deposit?: "received" | "closed";
    embedded?: boolean;
    embeddedAvailable?: boolean;
    embeddedFunding?: boolean;
    walletFunding?: boolean;
    fundingHash?: string;
    connectingEmbedded?: boolean;
    /** The order sheet is usable while its verified wallet is opening. */
    opening?: boolean;
    pressed?: boolean;
    /** Presentation only. No permission exists until the owner is verified. */
    proposedLimit?: { park: boolean; persistent: boolean };
    walletIssue?: "wallet-setup" | "wallet-link";
    /** Signed in, but this site has not seen them do it. Ask once, here. */
    confirming?: "wallet" | "funding";
    automaticAvailable?: boolean;
    personal?: PersonalState;
    allowanceCheck?: Decision;
    allowanceCap?: bigint;
}

const now = () => Math.floor(Date.now() / 1000);
// Only legacy 10¢ permissions lack a cap. An explicit invalid cap must fail.
const grantCap = (grant: Grant) => (grant.cap === undefined ? CAP : grant.cap);
const unchecked = { allowanceCheck: undefined, allowanceCap: undefined };
const drink = (payer: string, product: string) => ({
    chain: CHAIN,
    asset: OUSD,
    merchant: RECIPIENT,
    payer: payer.toLowerCase(),
    product,
    units: PRICE,
});
type VisitLimit = ReturnType<typeof visitAllowance>;
type Reservation = ReturnType<VisitLimit["reserve"]>;
const memo = () =>
    "0x" +
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
        x.toString(16).padStart(2, "0")
    ).join("");
const timedOut = "That took too long. Check your wallet before trying again.";
const uncertain =
    "Payment unconfirmed. Check your activity before buying again.";
const nothingSpent = "Couldn’t complete this payment. Nothing was spent.";
const turnedDown =
    "This payment was turned down. Only the network fee was charged.";
const insufficient = "Add funds to cover the drink and fee, then try again.";
const blockedLimit = "Couldn’t approve this limit. You can still pay once.";
const activationGuardMs = 5500;
const autoDeadlineMs = 5000;
const lookAgainMs = 2500;
const noticeMs = 6000;
// Ethereum rarely takes this long. The receipt still comes, unannounced.
const birdStatusMs = 180_000;
// A server that has just answered stays awake about this long.
const awakeMs = 60_000;

/** Over at once when it is called off. */
const wait = (ms: number, signal: AbortSignal) =>
    new Promise<void>((resolve) => {
        const over = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", over);
            resolve();
        };
        const timer = setTimeout(over, ms);
        signal.addEventListener("abort", over);
    });

export function hostedAccount(account?: string) {
    return (
        !!account &&
        account.trim() === account &&
        account.length <= 128 &&
        !/^(guest(-.*)?|anonymous|null|undefined)$/i.test(account)
    );
}

export function mainnetVisit(
    load: () => Promise<TempoProvider>,
    foreground: () => boolean,
    update: (state: State) => void,
    options: {
        connectEmbedded?: (
            signal: AbortSignal,
            disconnected: () => void,
            expectedWallet?: string
        ) => Promise<EmbeddedTempo>;
        /** Fetches what a first purchase will need, without opening it. */
        preload?: () => void;
        luna?: LunaStorage;
        gameVisit?: boolean;
        birdwatch?: boolean;
        hostedOffer?: Offer;
        autoPayFocused?: () => boolean;
        account?: string;
    } = {}
) {
    // Only the pinned park can offer both checkouts. Claim the visit
    // synchronously, before either sheet takes focus or React repaints.
    type Observation = { reviewed?: VisitFunds; transfer?: AbortController };
    let observing: Observation | undefined;
    // A bird that has been paid for stays with the visit after its control
    // has closed, until Ethereum has confirmed it.
    type Following = { name?: string; converting?: boolean };
    let following: Following | undefined;
    const active = () => !observing && foreground();
    let api: TempoProvider | undefined, order: Offer | undefined;
    // An automatic order must stay in its original foreground interaction
    // until signing. Explicit payments may move focus to a Tempo popup.
    let automaticOrder: Offer | undefined;
    let waiting: Offer | undefined;
    // Only a press on the host's priced button may fill this. The item's
    // own interaction can start loading the wallet but cannot buy anything.
    let pressed:
        | { offer: Offer; allow: boolean; cap: bigint; at: number }
        | undefined;
    let pressTimer: ReturnType<typeof setTimeout>;
    function withdrawPress() {
        clearTimeout(pressTimer);
        pressed = undefined;
    }
    const pressExpired =
        "Your press expired. Tap Pay again. Nothing was spent.";
    const focused = options.autoPayFocused || (() => true);
    function invalidateAuto() {
        automaticOrder = undefined;
        const queued = waiting;
        waiting = undefined;
        queued?.finish({ ok: false, reason: "cancelled" });
    }
    let embedded: EmbeddedTempo | undefined;
    let visitLimit: VisitLimit | undefined;
    let funds: VisitFunds | undefined;
    // Slider checks are replaceable and do not lock the payment controls.
    let allowanceReview: AbortController | undefined;
    // Direct checkout can use local rules on confirmation. Once the slider
    // has been used, cancelling its check must not reopen that shortcut.
    let explicitReview = false;
    function cancelAllowanceReview() {
        allowanceReview?.abort();
        allowanceReview = undefined;
    }
    let reading: AbortController | undefined;
    const { account, hostedOffer } = options;
    // A hosted order has one payer, one product and no access to the
    // trusted site's saved permissions, even across focus changes.
    const gameVisit = !!options.gameVisit && !hostedOffer;
    const signedGame =
        gameVisit && !!options.connectEmbedded && hostedAccount(account);
    const luna = signedGame && options.birdwatch ? options.luna : undefined;
    const storage = hostedOffer ? undefined : consentStore(account);
    let hostedStarted = false;
    let store: Awaited<typeof storage>;
    let restoring: AbortController | undefined;
    const initial = {
        open: false,
        account,
        embeddedAvailable: !!options.connectEmbedded,
        proposedLimit: signedGame
            ? { park: !!options.birdwatch, persistent: !!luna }
            : undefined,
    };
    let state: State = initial,
        controller: AbortController | undefined;
    const review = paymentReview(account);
    let pending:
        | {
              payment: Payment;
              memo: string;
              grant?: Grant;
              reservation?: Reservation;
              automatic?: boolean;
              offer?: Offer;
          }
        | undefined = review.lookup;
    let needsReview = review.interrupted;
    let lookup: AbortController | undefined;
    function markPayment(unsettled: boolean) {
        needsReview = unsettled;
        review.save(unsettled, pending);
    }
    function clearPayment() {
        pending = undefined;
        charging = false;
        markPayment(false);
    }
    // The game wallet's purchase under way: what it holds of the limit, and
    // whether the same press was setting that limit up.
    let paying: { hold?: Reservation; starting: boolean } | undefined;
    let usingLimit = false,
        charging = false,
        disposed = false,
        lastGesture = -Infinity,
        last = -Infinity;
    let idle: ReturnType<typeof setTimeout>,
        late: ReturnType<typeof setTimeout>,
        expiry: ReturnType<typeof setTimeout>,
        toast: ReturnType<typeof setTimeout>,
        telling: ReturnType<typeof setTimeout>;
    // The open order's own payment, once it was sent.
    const awaited = () =>
        !!order && pending?.offer === order ? pending : undefined;
    const show = (value: Partial<State>) => {
        if (disposed) return;
        state = {
            ...state,
            ...value,
            needsReview,
            awaiting: !!awaited(),
            pressed: !!pressed,
        };
        update(state);
    };
    function notify(notice: string) {
        clearTimeout(toast);
        show({ notice, purchase: undefined });
        toast = setTimeout(() => show({ notice: undefined }), noticeMs);
    }
    function showReceipt(purchase: State["purchase"]) {
        clearTimeout(toast);
        show({ notice: undefined, purchase });
        toast = setTimeout(
            () => show({ purchase: undefined }),
            commerceTokens.receiptMs
        );
    }
    function cancelAllowanceCheck() {
        if (order) explicitReview = true;
        if (!allowanceReview) return;
        cancelAllowanceReview();
        const warning =
            state.allowanceCheck === "block" &&
            (state.message === blockedLimit || state.message === insufficient);
        show({ ...unchecked, ...(warning ? { message: undefined } : {}) });
    }
    const personal = personalWallet({
        provider: () => api,
        embedded: () => embedded,
        owner: () => state.owner,
        gameVisit,
        account,
        available: () =>
            !hostedOffer &&
            !disposed &&
            state.open &&
            !order &&
            !pending &&
            !state.buying &&
            active(),
        idle: () =>
            !hostedOffer &&
            !disposed &&
            !state.open &&
            !controller &&
            !order &&
            !pending &&
            active(),
        update: (value) => show({ personal: value }),
        notify: (notice) => {
            if (!disposed && !state.open) notify(notice);
        },
        run,
        refresh,
    });
    function drop(preserve = false) {
        observing?.transfer?.abort();
        funds?.revoke(preserve);
        funds = undefined;
        cancelAllowanceReview();
        clearTimeout(expiry);
        const grant = state.grant;
        if (visitLimit || (options.connectEmbedded && !grant)) {
            // The embedded payer has no delegated key to revoke or forget.
            visitLimit = undefined;
        } else if (preserve && grant?.remembered) api?.release?.();
        else {
            if (grant?.remembered) {
                try {
                    store?.clear(grant);
                } catch {
                    /* Key removal is authoritative. */
                }
            }
            void api?.forget();
        }
        show({ grant: undefined, paused: false, ...unchecked });
    }
    /** The limit once a purchase has taken its part of it. */
    function carryOn(grant: Grant, remaining: bigint | undefined) {
        if (
            remaining === undefined ||
            (remaining < PRICE + MAX_DRINK_FEE && !funds.credit()) ||
            grant.expires <= now() + 3
        )
            drop();
        else show({ grant: { ...grant, remaining } });
    }
    // A purchase that ends without its receipt. If it never left the wallet
    // it takes nothing from the limit, and if it did it counts for the most
    // it can cost. A limit that the same press was setting up goes again, and
    // so does one that the wallet no longer matches.
    function release() {
        if (!usingLimit || !visitLimit) return;
        const { grant } = state;
        const { hold, starting } = paying ?? {};
        const ours = same(embedded?.address, grant.address);
        if (ours && hold && pending?.reservation === hold)
            carryOn(grant, hold.settle());
        else if (!ours || starting || hold?.cancel() === false) drop();
    }
    // The chain has the last word on a payment that was sent. One that ran
    // out of time never happened. One it turned down still cost the fee.
    function overruled(never: ReturnType<typeof neverPaid>) {
        if (never === "lapsed") clearPayment();
        release();
        if (never === "reverted") clearPayment();
        show({ receipt: undefined });
    }
    function install(grant: Grant, paused = false) {
        cancelAllowanceReview();
        show({
            ...unchecked,
            grant,
            paused,
            owner: grant.address,
            restoreProblem: false,
            canDiscardLimit: false,
            balance: visitLimit ? state.balance : undefined,
        });
        clearTimeout(expiry);
        if (funds?.persistent) return;
        expiry = setTimeout(
            () => drop(),
            Math.max(0, grant.expires * 1000 - Date.now())
        );
    }
    type Saved = Awaited<ReturnType<LunaStorage["restore"]>>;
    let unavailableLimit: Saved;
    function startLimit(owner: string, cap: bigint, saved?: Saved) {
        if (
            state.grant ||
            !isValidCap(cap) ||
            !embedded ||
            !same(embedded.address, owner) ||
            !same(state.owner, owner) ||
            !state.visitAllowanceAvailable
        )
            throw Error("scope");
        const expires = luna ? UNTIL_REMOVED : now() + LIFETIME;
        const checkpoint = saved?.checkpoint ?? luna?.fresh(owner, cap);
        const balance = visitFunds(
            owner.toLowerCase(),
            cap,
            expires,
            (remaining) => {
                // A lemonade order pins its grant until its own verified receipt.
                // Bird reservations update the same header and wallet immediately.
                if (funds === balance && state.grant && !usingLimit) {
                    if (balance.pending()) lastGesture = performance.now();
                    show({ grant: { ...state.grant, remaining } });
                }
            },
            checkpoint && {
                checkpoint,
                remaining: saved?.remaining ?? cap,
                credit: saved?.credit ?? 0n,
                paused: !!saved?.paused,
                failed() {
                    if (funds !== balance) return;
                    drop(true);
                    show({ restoreProblem: true });
                },
            }
        );
        funds = balance;
        if (observing) observing.reviewed ??= balance;
        visitLimit = visitAllowance(
            drink(owner, "lemonade"),
            cap,
            MAX_DRINK_FEE,
            expires,
            balance
        );
        install(
            { address: owner, expires, cap, remaining: balance.remaining() },
            saved?.paused
        );
        return balance;
    }
    function allowed(grant: Grant) {
        if (
            state.grant !== grant ||
            state.paused ||
            grant.expires <= now() + 3 ||
            !isValidCap(grantCap(grant)) ||
            typeof grant.remaining !== "bigint" ||
            grant.remaining > grantCap(grant) ||
            grant.remaining <= PRICE ||
            !active() ||
            disposed
        )
            return false;
        if (embedded)
            return (
                !!visitLimit &&
                funds?.active(now()) &&
                state.visitAllowanceAvailable &&
                same(embedded.address, grant.address) &&
                same(state.owner, grant.address) &&
                grant.remaining >= PRICE + MAX_DRINK_FEE
            );
        if (!grant.remembered) return true;
        try {
            return (
                !!store &&
                !store.paused(grant) &&
                (grant.remaining === grantCap(grant)
                    ? !store.read()
                    : store.matches(grant))
            );
        } catch {
            return false;
        }
    }
    function pause(paused: boolean) {
        if (state.open) savePause(paused);
    }
    function savePause(paused: boolean) {
        const grant = state.grant;
        if (!grant || controller || funds?.pending()) return;
        try {
            if (grant.remembered) store.pause(grant, paused);
            else funds?.pause(paused);
            show({ paused, message: undefined });
        } catch {
            // Never leave a key usable after a failed attempt to pause.
            if (paused) drop();
            show({
                message:
                    "Couldn’t save this change. Check your permissions in Tempo.",
            });
        }
    }
    function end(bought = false, reason: "failed" | "cancelled" = "cancelled") {
        clearTimeout(idle);
        clearTimeout(late);
        cancelAllowanceReview();
        if (!bought) release();
        const prior = order;
        const unknown = !!pending?.offer;
        if (unknown) {
            lookup?.abort();
            lookup = undefined;
            pending = { payment: pending.payment, memo: pending.memo };
        }
        invalidateAuto();
        order = undefined;
        withdrawPress();
        explicitReview = false;
        controller?.abort();
        controller = undefined;
        charging = false;
        usingLimit = false;
        paying = undefined;
        reading?.abort();
        personal.back();
        show({
            ...unchecked,
            purchase: undefined,
            open: false,
            balanceStatus: undefined,
            buying: false,
            opening: false,
            checking: false,
            connectingEmbedded: false,
            walletIssue: undefined,
            confirming: undefined,
            funding: false,
            deposit: undefined,
            busy: undefined,
            message: undefined,
        });
        prior?.finish(bought ? { ok: true } : { ok: false, reason });
        // Find out how it ended all the same, so it can't hold up the next.
        if (unknown) void settlePrevious();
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
        label: string | undefined,
        ms: number,
        work: (signal: AbortSignal) => Promise<void>
    ) {
        if (disposed || controller || !active()) return;
        restoring?.abort();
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
            if (allowanceReview) cancelAllowanceCheck();
            const never = pending && neverPaid(error);
            if (never) overruled(never);
            // While nobody can tell, it keeps the part of the limit it took.
            else if (!awaited()) release();
            const unpaid = !!paying && !pending;
            // Only a definite rejection before an approval is safe to clear.
            // A closed popup or a lost response can still hide a real payment.
            const registration =
                !pending &&
                !embedded &&
                !usingLimit &&
                (error?.code === "invalid_client" ||
                    error?.code === "invalid_redirect_uri" ||
                    error?.reason === "invalid_redirect_uri" ||
                    error?.reason === "invalid_client");
            const denied =
                error?.code === 4001 ||
                error?.code === "access_denied" ||
                /BlockedError|ClosedError|CancelledError/.test(error?.name);
            const reason = error?.message;
            if (
                state.connectingEmbedded &&
                (reason === "wallet-setup" || reason === "wallet-link")
            ) {
                show({ walletIssue: reason, connectingEmbedded: false });
                return;
            }
            if (state.connectingEmbedded && reason === "preview-login") {
                show({
                    confirming: fundingNext ? "funding" : "wallet",
                    connectingEmbedded: false,
                });
                return;
            }
            const walletError = {
                ...previewIssues,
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
                fee: usingLimit
                    ? "No charge. Couldn’t verify the fee was within 0.5¢. Try again later."
                    : "The network fee is too high. Please try again later.",
                limit: "The remaining limit won’t cover the drink and fee. Pay once or choose a new limit.",
                scope: "The spending permission didn’t match your review.",
                stale: "Auto-pay changed. Open the payment sheet again to check your limit.",
                inactive:
                    "Return to Oncyber to review your limit again. No drink was purchased.",
                declined: "Transfer cancelled.",
                funding: "Funding unavailable. Choose another source.",
                network:
                    "Confirm the network switch in your wallet or choose another network in Advanced.",
                cancelled: "Transfer cancelled.",
                "source-funds":
                    "Not enough funds in this wallet. Try another payment method.",
                "source-balance":
                    "Couldn’t check your wallet balance. Try again.",
                "source-changed":
                    "Wallet changed. Check your source and try again.",
                "check-wallet": "Check your wallet activity before retrying.",
                "wallet-review":
                    "Review the transfer again to open your wallet.",
                popup: "Allow wallet pop-ups and review the transfer again. Nothing was sent.",
                removal:
                    "Auto cash-out stopped here. Revoke the key in Tempo or let it expire within 15 minutes.",
                unconfirmed: "Check your wallet activity before sending again.",
            };
            const beforeSigning =
                (usingLimit || !!embedded) &&
                !pending &&
                error?.notSubmitted === true;
            const message = registration
                ? "We couldn’t verify this payment. No payment was submitted."
                : never === "reverted"
                ? turnedDown
                : (!charging || beforeSigning) &&
                  typeof reason === "string" &&
                  !(unpaid && ["expired", "inactive"].includes(reason)) &&
                  Object.hasOwn(walletError, reason)
                ? walletError[reason]
                : state.connectingEmbedded
                ? "Couldn’t open your game wallet. Please try again."
                : !order && reason === "funds"
                ? "Leave enough OUSD for the network fee."
                : !order && reason === "account"
                ? "Use a different personal wallet that you control on Tempo."
                : error?.message === "funds"
                ? insufficient
                : error?.message === "account"
                ? "Check your Tempo address. Use the same account and a different address from the shop."
                : denied && embedded
                ? "Payment cancelled."
                : denied
                ? "The wallet was closed or blocked. Allow pop-ups to pay."
                : charging
                ? uncertain
                : unpaid
                ? nothingSpent
                : embedded && order && !state.funding
                ? "Couldn’t complete this payment. Please try again."
                : signal.aborted
                ? timedOut
                : "Couldn’t reach Tempo. Please try again.";
            if (charging) {
                // A competing tab may own the latest key revision. Never erase
                // its consent or report an uncertain charge for a pre-sign failure.
                if (beforeSigning && !state.open && !automaticOrder) {
                    markPayment(false);
                    end();
                    return;
                }
                if (usingLimit && state.grant && !visitLimit) {
                    const existing =
                        beforeSigning &&
                        state.grant.remaining < grantCap(state.grant);
                    // A high fee or low balance does not consume a verified
                    // permission. The signer rejected the order before signing.
                    if (
                        existing &&
                        (reason === "fee" ||
                            reason === "funds" ||
                            reason === "expired")
                    ) {
                        invalidateAuto();
                    } else if (
                        existing &&
                        state.grant.remembered &&
                        reason !== "limit"
                    ) {
                        drop(true);
                        show({ restoreProblem: true });
                    } else drop();
                }
                if (!pending) {
                    if (
                        beforeSigning ||
                        registration ||
                        denied ||
                        reason === "funds"
                    )
                        markPayment(false);
                    else {
                        end(false, "failed");
                        show({ message });
                        return;
                    }
                }
            }
            show({
                open: true,
                checking: !!order && needsReview,
                message: needsReview && order ? undefined : message,
                connectingEmbedded: false,
            });
        } finally {
            clearTimeout(timer);
            if (controller === local) {
                clearTimeout(late);
                controller = undefined;
                charging = false;
                if (!awaited()) {
                    usingLimit = false;
                    paying = undefined;
                }
                show({ busy: undefined });
                armIdle();
                if (awaited()) void keepLooking();
                // A payment clears the balance. The sheet that says why it
                // stopped has to ask for it again, or it checks forever.
                else if (
                    state.open &&
                    state.owner &&
                    state.balance === undefined &&
                    !state.balanceStatus
                )
                    readBalance();
            }
        }
    }
    // It was sent once. From here on only its receipt is asked for, until it
    // comes or the chain can say that it never will.
    async function landed(signal: AbortSignal, known?: unknown) {
        const receipt = pending;
        while (receipt && pending === receipt && !signal.aborted) {
            try {
                return await verify(signal, known);
            } catch (error) {
                if (signal.aborted || neverPaid(error)) throw error;
            }
            known = undefined;
            await wait(lookAgainMs, signal);
        }
        throw Error("unconfirmed");
    }
    // The sheet says that a receipt is still on its way. As long as it does,
    // someone is looking, and the drink is handed over when it comes.
    async function keepLooking() {
        const task = (lookup = new AbortController());
        try {
            await landed(task.signal);
        } catch (error) {
            const never = neverPaid(error);
            if (!never || task.signal.aborted || !awaited()) return;
            overruled(never);
            usingLimit = false;
            paying = undefined;
            show({
                checking: false,
                message: never === "lapsed" ? nothingSpent : turnedDown,
            });
            if (state.owner) readBalance();
            armIdle();
        } finally {
            if (lookup === task) lookup = undefined;
        }
    }
    async function restore(provider: TempoProvider, signal: AbortSignal) {
        if (!store || !provider.restoreGrant || embedded || state.grant) return;
        try {
            const saved = store.read();
            if (!saved) {
                show({ restoreProblem: false });
                return;
            }
            if (state.owner && !same(state.owner, saved.address))
                throw Error("account");
            const cap = grantCap(saved);
            if (!isValidCap(cap) || saved.remaining > cap - PRICE)
                throw Error("scope");
            const grant = await provider.restoreGrant(
                account,
                signal,
                saved.id,
                saved.address,
                cap
            );
            if (signal.aborted) return;
            if (!store.matches(saved)) throw Error("busy");
            if (!grant) {
                store.clear(saved);
                show({ restoreProblem: false });
                return;
            }
            if (
                !grant.remembered ||
                grantCap(grant) !== cap ||
                !same(grant.id, saved.id) ||
                !same(grant.address, saved.address) ||
                grant.expires !== saved.expires ||
                grant.expires <= now() + 3 ||
                typeof grant.remaining !== "bigint" ||
                grant.remaining <= PRICE ||
                grant.remaining > saved.remaining
            ) {
                throw Error("scope");
            }
            if (grant.remaining < saved.remaining)
                store.commit(saved, grant.remaining);
            install(grant, store.paused(grant));
        } catch {
            if (!signal.aborted) {
                provider.release?.();
                show({ restoreProblem: true });
            }
        }
    }
    function ready(provider: TempoProvider) {
        api = provider;
        show({
            ready: true,
            rememberAvailable: !!store && !!api.restoreGrant,
            automaticAvailable: gameVisit && !!provider.sweep,
        });
    }
    // A known hash can be rechecked silently. Never use a stored receipt to
    // pick a wallet, deliver an item to a later order or retry a transfer.
    async function settlePrevious() {
        const receipt = pending;
        if (!receipt || receipt.offer || lookup || disposed || !active())
            return;
        const task = (lookup = new AbortController());
        const timeout = setTimeout(() => task.abort(), 18000);
        try {
            const provider = api || (await load());
            if (task.signal.aborted || pending !== receipt) return;
            let paid = false,
                never = false;
            try {
                paid = await provider.verify(
                    receipt.payment,
                    receipt.memo,
                    task.signal
                );
            } catch (error) {
                never = !!neverPaid(error);
            }
            if (
                !(paid || never) ||
                task.signal.aborted ||
                pending !== receipt ||
                disposed
            )
                return;
            pending = undefined;
            markPayment(false);
            if (paid) {
                last = performance.now();
                void recordPurchase(account, receipt.payment);
            }
            show({ checking: false, receipt: undefined });
            if (state.open && state.owner && !controller) readBalance();
        } catch {
            // Leave the duplicate guard in place until the player reviews it.
        } finally {
            clearTimeout(timeout);
            if (lookup === task) lookup = undefined;
        }
    }
    // A valid, unspent checkpoint is the only reason to reconnect in the
    // background. Provisioning a wallet still requires an explicit action.
    async function restorePark(signal: AbortSignal, current: () => boolean) {
        if (!luna || state.grant || pending || needsReview) return false;
        const saved = await luna.restore();
        const live = () =>
            !disposed &&
            !signal.aborted &&
            current() &&
            !state.grant &&
            !pending &&
            !needsReview &&
            saved?.checkpoint.current();
        if (!saved || !live()) return false;
        preload();
        const provider = api || (await load());
        if (!live()) return false;
        let wallet: EmbeddedTempo;
        try {
            wallet =
                embedded || (await linkEmbedded(signal, live, saved.owner));
            if (!live() || !same(saved.owner, wallet.address))
                throw Error("account");
        } catch (error) {
            if (live()) {
                // A wallet change must not silently grant the new address
                // auto-pay or leave the old one impossible to remove.
                unavailableLimit = saved;
                ready(provider);
                show({ restoreProblem: true, canDiscardLimit: true });
            }
            throw error;
        }
        unavailableLimit = undefined;
        ready(provider);
        startLimit(wallet.address, saved.cap, saved);
        return true;
    }
    // Entering the park with no prior opt-in never opens or loads Tempo.
    // A real interaction supersedes this background read.
    let resuming: Promise<void> | undefined;
    function resume(event?: StorageEvent) {
        if (event && !luna?.changed(event) && !store?.changed(event))
            return Promise.resolve();
        if (
            luna &&
            !event &&
            resuming &&
            restoring &&
            !restoring.signal.aborted
        )
            return resuming;
        resuming = restoreVisit(event);
        return resuming;
    }
    async function restoreVisit(event?: StorageEvent) {
        if (hostedOffer) return;
        if (!event && pending && !controller) await settlePrevious();
        if (
            luna &&
            !disposed &&
            !controller &&
            (!event || luna.changed(event)) &&
            funds?.persistent &&
            !funds.active(now())
        )
            drop(true);
        if (
            disposed ||
            controller ||
            !active() ||
            !account ||
            (embedded && !luna) ||
            pending ||
            personal.busy()
        )
            return;
        if (state.grant?.remembered) {
            try {
                if (store.matches(state.grant)) {
                    const paused = store.paused(state.grant);
                    if (paused !== state.paused) show({ paused });
                    return;
                }
            } catch {
                /* Disarm if storage was cleared or blocked. */
            }
            drop(true);
        }
        if (state.grant || order || state.open) return;
        if (!event && restoring && !restoring.signal.aborted) return;
        restoring?.abort();
        const task = (restoring = new AbortController());
        const timeout = setTimeout(() => task.abort(), 12000);
        try {
            if (
                luna &&
                (await restorePark(
                    task.signal,
                    () => active() && !order && !state.open && !controller
                ))
            )
                return;
            if (embedded || task.signal.aborted) return;
            store = await storage;
            if (task.signal.aborted || !store?.read()) return;
            const provider = api || (await load());
            if (task.signal.aborted) return;
            await restore(provider, task.signal);
            if (!task.signal.aborted) ready(provider);
        } catch {
            if (!task.signal.aborted) show({ restoreProblem: true });
        } finally {
            clearTimeout(timeout);
            if (restoring === task) restoring = undefined;
        }
    }
    async function loadProvider(signal: AbortSignal) {
        const provider = api || (await load());
        store = await storage;
        if (signal.aborted) return;
        if (
            !luna ||
            !(await restorePark(signal, () => state.open && active()))
        ) {
            await restore(provider, signal);
            if (luna && embedded && !signal.aborted && !luna.exists())
                show({ restoreProblem: false });
        }
        if (!signal.aborted) ready(provider);
    }
    async function init() {
        if (controller) return;
        const managing = state.open && !order;
        if (needsGameWallet()) preload();
        // Only a fresh in-game interaction may open the signed-in wallet
        // quietly. The hosted window waits for its own Pay button.
        if (
            order &&
            state.open &&
            signedGame &&
            needsGameWallet() &&
            !needsReview &&
            !pending &&
            !state.restoreProblem &&
            navigator.userActivation?.isActive
        )
            return openForOrder();
        if (!api || state.restoreProblem || (!state.grant && luna?.exists())) {
            let loaded = false;
            const label = managing ? "Loading wallet…" : "Preparing payment…";
            await run(label, 12000, async (signal) => {
                await loadProvider(signal);
                loaded = !signal.aborted;
            });
            if (!loaded) return;
        }
        if (!state.open) return;
        // Restoration can finish after suggest() first opens the sheet.
        if (state.owner && !pending && (!order || !needsReview)) readBalance();
        else if (
            managing &&
            !order &&
            !state.restoreProblem &&
            needsGameWallet()
        )
            await chooseEmbedded();
    }
    function readBalance() {
        // Reading the balance must never delay a revoke click or its popup.
        reading?.abort();
        const read = (reading = new AbortController());
        const timeout = setTimeout(() => read.abort(), 10_000);
        read.signal.addEventListener("abort", () => clearTimeout(timeout), {
            once: true,
        });
        void refresh(read.signal)
            .catch(() => {
                /* The row offers a manual retry. */
            })
            .finally(() => {
                clearTimeout(timeout);
                if (reading === read) reading = undefined;
            });
    }
    /** The network is back: a balance that couldn't be read is asked again. */
    function online() {
        if (state.open && state.owner && state.balanceStatus === "failed")
            readBalance();
    }
    function manage() {
        if (
            hostedOffer ||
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
            message: undefined,
            checking: false,
            receipt: needsReview ? undefined : state.receipt,
            notice: undefined,
            purchase: undefined,
        });
        return init();
    }
    function suggest(offer: Offer, started?: number) {
        if (hostedOffer === offer && hostedStarted) return;
        if (
            disposed ||
            (hostedOffer &&
                (offer !== hostedOffer ||
                    !hostedAccount(account) ||
                    !options.connectEmbedded)) ||
            !active() ||
            offer.action !== "buy" ||
            offer.product !== "lemonade"
        )
            return offer.finish({ ok: false, reason: "unavailable" });
        if (waiting || order || controller || state.open || personal.busy())
            return offer.finish({ ok: false, reason: "busy" });
        // A drink that was called off is only waiting for the server to say
        // so, and the next one waits with it instead of being turned away.
        if ((funds?.pending() && !funds.returning()) || following?.converting) {
            if (following)
                notify(
                    `Still paying for ${
                        following.name ?? "a bird"
                    }. Try again in a moment.`
                );
            return offer.finish({ ok: false, reason: "busy" });
        }
        const requested = started ?? performance.now();
        // A first interaction may arrive while the saved wallet is still
        // reconnecting. Keep the original gesture deadline and cancellation.
        if (
            started === undefined &&
            !state.grant &&
            !needsReview &&
            luna?.exists() &&
            navigator.userActivation?.isActive &&
            focused()
        ) {
            waiting = offer;
            void resume().then(() => {
                if (waiting !== offer) return;
                waiting = undefined;
                if (
                    !focused() ||
                    !navigator.userActivation?.isActive ||
                    performance.now() >= requested + autoDeadlineMs
                )
                    return offer.finish({ ok: false, reason: "cancelled" });
                suggest(offer, requested);
            });
            return;
        }
        const grant = state.grant;
        const eligible =
            !hostedOffer && !needsReview && grant && allowed(grant);
        const parkRepeat =
            eligible && gameVisit && options.birdwatch && !!embedded;
        const elapsed = requested - last;
        const auto =
            eligible &&
            (parkRepeat || elapsed > activationGuardMs) &&
            navigator.userActivation?.isActive &&
            focused();
        // The park hands a drink over on its receipt and offers the next one
        // once that is finished, 2.1 seconds later. An older build takes 2.6.
        if (parkRepeat && (elapsed < 2000 || !auto))
            return offer.finish({ ok: false, reason: "busy" });
        if (hostedOffer) hostedStarted = true;
        // The order's init owns restoration now. A background restore must
        // never replace the budget while the player reviews a new limit.
        restoring?.abort();
        order = offer;
        show({
            open: !auto,
            buying: true,
            checking: needsReview,
            receipt: needsReview ? pending?.payment.transaction : undefined,
            message: undefined,
            notice: undefined,
            purchase: undefined,
        });
        if (auto) {
            // Nobody has to decide anything, so the game can start serving.
            // It hands the drink over, or takes it back, on the result.
            offer.paying?.();
            // A quick second order must outlive the previous gesture, not
            // the receipt's network latency. Keep the order lock while we
            // wait, without reserving funds or extending this new gesture.
            const readyAt = lastGesture + activationGuardMs;
            if (parkRepeat && requested < readyAt) {
                automaticOrder = offer;
                show({ busy: "Paying 2¢…" });
                idle = setTimeout(() => {
                    if (order !== offer || disposed) return;
                    const time = performance.now();
                    if (
                        automaticOrder !== offer ||
                        time < readyAt ||
                        time >= requested + autoDeadlineMs ||
                        !allowed(grant) ||
                        !navigator.userActivation?.isActive ||
                        !focused()
                    )
                        return end();
                    void pay("allowance", grantCap(grant), requested);
                }, Math.ceil(readyAt - requested));
                return;
            }
            return void pay("allowance", grantCap(grant), requested);
        }
        idle = setTimeout(close, 120000);
        void init();
        if (pending) void settlePrevious();
    }
    // The first purchase of a visit fetches the wallet's code and looks up
    // the hosts it talks to. Nobody has agreed to anything yet, so this never
    // opens a wallet, makes one or signs anyone in.
    let preloaded = -Infinity;
    function preload() {
        const time = performance.now();
        if (embedded || time - preloaded < awakeMs) return;
        preloaded = time;
        options.preload?.();
    }
    // Someone is at the counter. With a limit they have already set, wake
    // everything the payment will ask. Reads only, nothing opens, and whether
    // it worked makes no difference.
    let prepared = -Infinity;
    function prepare() {
        const time = performance.now();
        if (disposed || order || controller || !active()) return;
        if (!state.grant) return preload();
        if (!allowed(state.grant) || time - prepared < awakeMs) return;
        prepared = time;
        for (const wake of [embedded?.prepare?.(), funds?.prepare()])
            wake?.catch(() => {});
    }
    async function verify(signal: AbortSignal, known?: unknown) {
        const receipt = pending;
        if (!receipt) return;
        const { payment, memo } = receipt;
        let fee: bigint | undefined;
        const onFee = (value: bigint) => {
            fee = value;
        };
        const ok = await (!embedded
            ? api.verify(payment, memo, signal)
            : known
            ? api.verify(payment, memo, signal, onFee, known)
            : api.verify(payment, memo, signal, onFee));
        if (signal.aborted) return;
        if (!ok) throw Error("unconfirmed");
        const { transaction, address: owner } = payment;
        if (!order || receipt.offer !== order || receipt !== pending) return;
        show({
            receipt: transaction,
            owner,
            balance: undefined,
            balanceStatus: undefined,
        });
        if (receipt.reservation) {
            if (visitLimit && receipt.grant === state.grant) {
                // The drink is paid, so hand it over now. What is left of
                // the limit saves meanwhile, and the next purchase can't
                // sign before it has. A failed save only stops auto-pay.
                carryOn(receipt.grant, receipt.reservation.settle(fee));
            }
        } else if (receipt.grant && state.grant === receipt.grant) {
            try {
                const previous = receipt.grant;
                const left = await api.remaining();
                if (signal.aborted) return;
                if (
                    left < 0 ||
                    left > previous.remaining - PRICE ||
                    left <= PRICE ||
                    previous.expires <= now()
                )
                    drop();
                else {
                    if (previous.remembered) store.commit(previous, left);
                    show({
                        grant: { ...previous, remaining: left },
                        paused: previous.remembered && store.paused(previous),
                    });
                }
            } catch {
                if (!signal.aborted) drop();
            }
        }
        if (signal.aborted) return;
        pending = undefined;
        markPayment(false);
        void recordPurchase(account, receipt.payment);
        last = performance.now();
        end(true);
        if (receipt.automatic && active()) purchaseFeedback();
        showReceipt({ fee, automatic: receipt.automatic });
    }
    // Choose the payer in the host. A restored direct grant keeps its
    // original address. An unconnected game wallet must never fall through
    // to a direct payment, even after an error or a stale button click.
    function needsGameWallet() {
        return !!options.connectEmbedded && !state.owner;
    }
    function canAuthorize(cap: bigint) {
        if (!isValidCap(cap) || state.grant || state.restoreProblem)
            return false;
        if (embedded && (state.balance === undefined || state.balance <= PRICE))
            return false;
        // Larger permissions always require the reviewed amount, even when
        // direct checkout is using only the local screening rules.
        if (
            cap > CAP &&
            (state.allowanceCap !== cap || state.allowanceCheck !== "review")
        )
            return false;
        if (
            (embedded || screeningEnabled || explicitReview) &&
            (state.allowanceCap !== cap ||
                (state.allowanceCheck !== "standard" &&
                    state.allowanceCheck !== "review"))
        )
            return false;
        return (
            localScreen({
                action: "allowance",
                units: cap,
                balance: state.balance,
            }) !== "block"
        );
    }
    function pay(
        paymentMode: "once" | "authorize" | "allowance",
        cap = CAP,
        gesture = performance.now()
    ) {
        const intent = order,
            provider = api,
            wallet = embedded,
            approved = allowanceReview;
        const automatic = !state.open;
        const deadline = gesture + autoDeadlineMs;
        if (
            !intent ||
            !provider ||
            (hostedOffer &&
                (!embedded || automatic || paymentMode !== "once")) ||
            needsGameWallet() ||
            needsReview ||
            (paymentMode === "authorize" && !canAuthorize(cap)) ||
            (wallet &&
                paymentMode !== "once" &&
                (!state.visitAllowanceAvailable ||
                    !same(state.owner, wallet.address) ||
                    state.funding)) ||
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
                if (paymentMode === "once" && allowanceReview)
                    cancelAllowanceCheck();
                if (paymentMode === "authorize" && wallet) {
                    startLimit(wallet.address, cap);
                } else if (paymentMode === "authorize") {
                    const remember = !!state.rememberAvailable;
                    const signed = await provider.authorize(
                        signal,
                        remember ? account : undefined,
                        cap
                    );
                    if (signal.aborted) return;
                    if (!active()) {
                        api.forget();
                        throw Error("inactive");
                    }
                    if (
                        approved !== allowanceReview ||
                        !canAuthorize(cap) ||
                        grantCap(signed) !== cap ||
                        signed.remaining !== cap
                    ) {
                        provider.forget();
                        throw Error("scope");
                    }
                    if (
                        !!signed.remembered !== remember ||
                        (remember && !address(signed.id)) ||
                        !Number.isSafeInteger(signed.expires) ||
                        signed.expires >
                            now() + (remember ? REMEMBER_FOR : LIFETIME) ||
                        !address(signed.address) ||
                        same(signed.address, RECIPIENT) ||
                        signed.expires <= now() + 3 ||
                        intent !== order ||
                        (state.owner && !same(signed.address, state.owner))
                    ) {
                        api.forget();
                        throw Error("account");
                    }
                    install(signed);
                }
                const grant = paymentMode === "once" ? undefined : state.grant;
                if (paymentMode !== "once" && (!grant || !allowed(grant))) {
                    if (grant) drop(paymentMode !== "authorize");
                    throw Error("expired");
                }
                if (signal.aborted || intent !== order) return;
                if (!active()) {
                    if (visitLimit && grant) drop();
                    return;
                }
                usingLimit = !!grant;
                if (wallet) paying = { starting: paymentMode === "authorize" };
                // The press that pays is only good for so long. After that
                // nothing can be sent for it, so there is no point in waiting.
                if (wallet && automatic)
                    late = setTimeout(() => {
                        if (!charging && controller?.signal === signal)
                            controller.abort();
                    }, deadline - performance.now());
                // One called off a moment ago may still be on its way back.
                if (wallet && grant && funds?.pending()) {
                    await funds.flush();
                    if (signal.aborted || intent !== order) return;
                }
                const reservation =
                    wallet && grant
                        ? visitLimit?.reserve(
                              drink(wallet.address, intent.product),
                              now()
                          )
                        : undefined;
                if (wallet && grant && !reservation) {
                    drop();
                    throw Error("limit");
                }
                if (wallet) paying.hold = reservation;
                if (automatic) automaticOrder = intent;
                const id = memo();
                show({ receipt: undefined });
                // Tempo Wallet can submit as soon as the popup opens. With
                // Privy the host controls broadcast, so a failed login, quote
                // or signature cannot leave a spurious pending purchase.
                if (!wallet) {
                    charging = true;
                    markPayment(true);
                }
                lastGesture = gesture;
                last = performance.now();
                const signer =
                    paymentMode === "once" ? state.owner : state.grant.address;
                const permitted = () =>
                    !signal.aborted &&
                    intent === order &&
                    allowed(grant) &&
                    (!automatic ||
                        (automaticOrder === intent &&
                            focused() &&
                            performance.now() < deadline &&
                            navigator.userActivation?.isActive === true));
                const eligible = () =>
                    wallet === embedded &&
                    !pending &&
                    permitted() &&
                    reservation.allows(
                        drink(wallet.address, intent.product),
                        now()
                    );
                // A saved limit is set aside on the server beside the
                // wallet's own checks. Nothing goes out before it has been.
                const saved = reservation && funds?.persistent && funds;
                let setAside = !saved;
                const hold = saved
                    ? async () => {
                          await saved.beforeSign();
                          setAside = true;
                      }
                    : undefined;
                const submitted = (payment: Payment) => {
                    if (reservation && !(setAside && eligible()))
                        throw Error("inactive");
                    if (
                        signal.aborted ||
                        intent !== order ||
                        !hash(payment?.transaction) ||
                        !address(payment.address) ||
                        same(payment.address, RECIPIENT) ||
                        (signer && !same(signer, payment.address))
                    )
                        throw Error("unconfirmed");
                    charging = true;
                    pending = {
                        payment,
                        memo: id,
                        grant,
                        reservation,
                        automatic,
                        offer: intent,
                    };
                    markPayment(true);
                    show({
                        receipt: payment.transaction,
                        balance: undefined,
                        busy: "Verifying payment…",
                    });
                };
                let receipt: unknown;
                if (wallet) {
                    try {
                        if (reservation && !eligible()) throw Error("inactive");
                        const sent = reservation
                            ? await wallet.once(
                                  id,
                                  signal,
                                  submitted,
                                  eligible,
                                  hold
                              )
                            : await wallet.once(id, signal, submitted);
                        if (!pending) submitted(sent);
                        receipt = sent.receipt;
                    } catch (error) {
                        // After broadcast, even a lost RPC reply can be
                        // resolved by looking up the locally computed hash.
                        if (pending?.offer !== intent || signal.aborted)
                            throw error;
                    }
                } else {
                    const payment =
                        paymentMode === "once"
                            ? await api.once(id, signal, state.owner)
                            : await api.spend(id, signal, permitted);
                    if (signal.aborted) return;
                    submitted(payment);
                }
                if (!signal.aborted) await landed(signal, receipt);
            }
        );
    }
    async function readUnits(owner: string) {
        const balance = await api.balance(owner);
        if (
            typeof balance !== "bigint" ||
            balance < 0n ||
            balance >= 1n << 256n
        )
            throw Error("balance");
        return balance;
    }
    async function refresh(signal: AbortSignal) {
        const owner = state.owner;
        if (!owner || signal.aborted) return;
        const current = () => !disposed && same(state.owner, owner);
        const failed = () => {
            if (current()) show({ balanceStatus: "failed" });
        };
        show({ balanceStatus: "loading", balance: undefined });
        signal.addEventListener("abort", failed, { once: true });
        let balance: bigint;
        try {
            balance = await readUnits(owner);
        } catch (error) {
            if (!signal.aborted) failed();
            throw error;
        } finally {
            signal.removeEventListener("abort", failed);
        }
        if (signal.aborted || !current()) return;
        show({ balance, balanceStatus: undefined });
        if (!order) await personal.restore(owner, signal);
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
        void readUnits(owner)
            .then((balance) => {
                if (
                    !read.signal.aborted &&
                    state.funding &&
                    same(state.owner, owner)
                )
                    show({ balance, balanceStatus: undefined });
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
        withdrawPress();
        observing?.transfer?.abort();
        reading?.abort();
        cancelAllowanceReview();
        if (visitLimit) drop(true);
        personal.reset();
        embedded?.dispose();
        embedded = undefined;
        following = undefined;
        show({
            birdStatus: undefined,
            owner: undefined,
            balance: undefined,
            balanceStatus: undefined,
            embedded: false,
            visitAllowanceAvailable: false,
            purchase: undefined,
            ...unchecked,
            embeddedFunding: false,
            walletFunding: false,
            fundingHash: undefined,
            connectingEmbedded: false,
            funding: false,
            receipt: undefined,
        });
    }
    async function linkEmbedded(
        signal: AbortSignal,
        current: () => boolean,
        expectedWallet?: string
    ) {
        let session: EmbeddedTempo;
        session = await options.connectEmbedded(
            signal,
            () => {
                if (session && embedded === session) {
                    controller?.abort();
                    disconnect();
                }
            },
            expectedWallet
        );
        if (
            signal.aborted ||
            disposed ||
            !current() ||
            (expectedWallet && !same(expectedWallet, session.address)) ||
            !address(session.address) ||
            same(session.address, RECIPIENT)
        ) {
            session.dispose();
            throw Error("account");
        }
        embedded = session;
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
            visitAllowanceAvailable: gameVisit && hostedAccount(account),
            persistentPark: !!luna,
            parkBudget:
                !!options.birdwatch && gameVisit && hostedAccount(account),
            rememberAvailable: false,
            embeddedFunding: !!session.addFunds,
            walletFunding: !!session.fundFromWallet && !!luna,
            owner: session.address,
        });
        return session;
    }
    let fundingNext = false;
    async function openForOrder() {
        if (
            !order ||
            controller ||
            disposed ||
            !state.open ||
            !active() ||
            !needsGameWallet() ||
            needsReview ||
            pending ||
            state.walletIssue
        )
            return;
        const offer = order;
        const reviewingProblem = !!state.restoreProblem;
        fundingNext = false;
        show({ opening: true, confirming: undefined });
        let connected: EmbeddedTempo;
        await run(pressed ? "Paying 2¢…" : undefined, 90000, async (signal) => {
            if (!api) await loadProvider(signal);
            const current = () =>
                !signal.aborted &&
                state.open &&
                order === offer &&
                active() &&
                !needsReview &&
                !pending;
            if (!current()) return;
            // A restored grant can have a different payer. Its amount and
            // owner must be reviewed in the sheet before any payment.
            if (state.owner || state.grant) {
                await refresh(signal);
                return;
            }
            // An unexpected restore failure also requires a fresh review.
            if (state.restoreProblem && !reviewingProblem) return;
            show({ connectingEmbedded: true });
            const wallet = await linkEmbedded(signal, current);
            if (!current()) return;
            await refresh(signal);
            if (!current() || wallet !== embedded) return;
            if (fundingNext || (pressed && state.balance <= PRICE)) {
                show({ funding: true, deposit: undefined });
                return;
            }
            if (pressed?.allow) await checkAllowance(pressed.cap);
            if (current()) connected = wallet;
        });
        if (disposed || offer !== order) return;
        const request = pressed;
        // The server requested an identity check. Keep the original choice
        // only while this exact sheet is waiting for that check.
        if (!state.confirming) withdrawPress();
        show({ opening: false });
        if (
            !request ||
            !connected ||
            request.offer !== order ||
            connected !== embedded ||
            !same(connected.address, state.owner) ||
            !state.open ||
            !active() ||
            state.funding ||
            state.grant ||
            state.balance == null ||
            state.balance <= PRICE ||
            (request.allow && !canAuthorize(request.cap))
        )
            return;
        if (
            performance.now() - request.at >= autoDeadlineMs ||
            navigator.userActivation?.isActive === false
        ) {
            show({ message: pressExpired });
            return;
        }
        return pay(
            request.allow ? "authorize" : "once",
            request.cap,
            request.at
        );
    }
    function chooseEmbedded(funding = false) {
        if (state.opening && funding && !pressed && !fundingNext) {
            fundingNext = true;
            show({ busy: "Checking balance…" });
            return;
        }
        if (
            !options.connectEmbedded ||
            !api ||
            !state.open ||
            state.walletIssue ||
            state.owner ||
            (order && needsReview)
        )
            return;
        fundingNext = funding;
        return run("Connecting…", 90000, async (signal) => {
            show({ connectingEmbedded: true, confirming: undefined });
            const session = await linkEmbedded(signal, () => state.open);
            show({ busy: "Checking balance…" });
            await refresh(signal);
            if (
                !signal.aborted &&
                embedded === session &&
                (funding || (order && state.balance <= PRICE))
            )
                show({ funding: true, deposit: undefined });
        });
    }
    function canFund(wallet: EmbeddedTempo, direct?: DirectDeposit) {
        return (
            !!wallet &&
            (direct
                ? !!wallet.fundFromWallet &&
                  !!state.walletFunding &&
                  same(direct.owner, wallet.address) &&
                  relayRecipient(wallet.address) &&
                  validRelayInput(direct.amount) &&
                  address(direct.source) &&
                  !same(direct.source, wallet.address)
                : !!wallet.addFunds)
        );
    }
    async function fundEmbedded(
        wallet: EmbeddedTempo,
        signal: AbortSignal,
        direct?: DirectDeposit
    ): Promise<string | undefined> {
        if (!direct) {
            await wallet.addFunds(signal);
            return;
        }
        try {
            const transaction = await wallet.fundFromWallet(
                signal,
                direct.amount,
                direct.source
            );
            if (!hash(transaction)) throw Error("pending");
            return transaction;
        } catch (error) {
            if (error?.message === "account") throw Error("source-changed");
            if (error?.message === "pending") throw Error("check-wallet");
            if (error?.message === "unavailable") throw Error("wallet-review");
            throw error;
        }
    }
    // Only the pinned park shares the cap. An observation still requires
    // a fresh, priced action on the host, even when a limit already exists.
    const parkFunds: ParkFunds = {
        current: () =>
            state.parkBudget &&
            embedded &&
            funds?.active(now()) &&
            same(embedded.address, funds.owner) &&
            same(state.owner, funds.owner)
                ? funds
                : undefined,
        start(cap) {
            if (
                !observing ||
                observing.transfer ||
                !state.parkBudget ||
                !embedded ||
                disposed ||
                !foreground() ||
                needsReview ||
                pending ||
                !hostedAccount(account)
            )
                throw Error("inactive");
            return startLimit(embedded.address, cap);
        },
        remove(limit) {
            if (limit && limit === funds) drop();
        },
    };
    // News waits for a quiet moment in the header, and for somebody to be
    // looking at it.
    function tell(news: BirdNews) {
        clearTimeout(telling);
        if (disposed) return;
        if (
            state.open ||
            state.purchase ||
            state.notice ||
            order ||
            controller ||
            !foreground()
        ) {
            telling = setTimeout(() => tell(news), 300);
            return;
        }
        if (typeof news === "string") return notify(news);
        purchaseFeedback();
        // The park makes a drink's own rumble. Of a bird it only hears that
        // it is collected while somebody is still watching.
        if (lastDevice() === "gamepad") void rumble("select");
        showReceipt({ automatic: true, bird: news });
    }
    // Keeps the wallet session that paid for a bird until its receipt is in,
    // and lets the header say how it is going.
    function followBird(name?: string) {
        const token: Following = (following = { name });
        const current = () => !disposed && following === token;
        let quiet = false;
        const hush = setTimeout(() => {
            quiet = true;
            if (current()) show({ birdStatus: undefined });
        }, birdStatusMs);
        return {
            current: (wallet: EmbeddedTempo) =>
                current() &&
                !!wallet &&
                embedded === wallet &&
                same(wallet.address, state.owner),
            /** While the balance is converting, nothing else can be paid. */
            status(text?: string, converting = false) {
                if (!current()) return;
                token.converting = converting;
                const birdStatus = quiet ? undefined : text;
                if (state.birdStatus !== birdStatus) show({ birdStatus });
            },
            tell,
            end() {
                clearTimeout(hush);
                if (!current()) return;
                following = undefined;
                if (state.birdStatus) show({ birdStatus: undefined });
            },
        };
    }
    function openBirdReview(inlineOnly = false) {
        if (
            waiting ||
            (inlineOnly && (state.paused || !parkFunds.current())) ||
            !options.birdwatch ||
            !gameVisit ||
            disposed ||
            !active() ||
            order ||
            state.open ||
            controller ||
            pending ||
            needsReview ||
            personal.busy() ||
            (state.owner && !embedded)
        )
            return;
        restoring?.abort();
        reading?.abort();
        // Pin the first existing, restored or newly approved grant. Its
        // replacement may share both wallet and cap, but not this authority.
        const token: Observation = (observing = {
            reviewed: parkFunds.current(),
        });
        const current = () => !disposed && observing === token;
        const sameLimit = () =>
            current() &&
            !!token.reviewed &&
            parkFunds.current() === token.reviewed;
        const restore =
            !state.grant && luna?.exists()
                ? async (signal: AbortSignal) => {
                      await restorePark(
                          signal,
                          () => current() && foreground()
                      );
                  }
                : undefined;
        let connecting = false;
        let savingPause = false;
        let picker: BirdFundingAccess;
        // This picker borrows only the verified destination. Opening it
        // neither starts a second checkout nor authorizes any purchase.
        function funding(wallet: EmbeddedTempo): BirdFundingAccess | undefined {
            const owner = state.owner;
            const grant = state.grant;
            const valid = () =>
                current() &&
                foreground() &&
                !!wallet &&
                embedded === wallet &&
                state.parkBudget &&
                state.account === account &&
                hostedAccount(account) &&
                same(wallet.address, owner) &&
                same(state.owner, owner) &&
                !connecting &&
                !savingPause &&
                !controller &&
                !order &&
                !state.open &&
                !pending &&
                !needsReview &&
                !personal.busy() &&
                !funds?.pending() &&
                state.grant === grant &&
                (!grant || sameLimit());
            if (!valid() || token.transfer) return;
            let submitted = false;
            const check = () => {
                if (picker !== access || !valid()) throw Error("inactive");
            };
            const access: BirdFundingAccess = {
                walletFunding: !!state.walletFunding,
                embeddedFunding: !!state.embeddedFunding,
                async readBalance() {
                    check();
                    const units = await readUnits(owner);
                    check();
                    return units;
                },
                async addEmbeddedFunds(signal, direct) {
                    check();
                    if (signal.aborted) throw Error("inactive");
                    if (token.transfer) throw Error("busy");
                    if (submitted) throw Error("check-wallet");
                    if (!canFund(wallet, direct))
                        throw Error(direct ? "invalid" : "funding-unavailable");
                    const task = (token.transfer = new AbortController());
                    const abort = () => task.abort();
                    signal.addEventListener("abort", abort, { once: true });
                    try {
                        const tx = await fundEmbedded(
                            wallet,
                            task.signal,
                            direct
                        );
                        submitted = true;
                        if (task.signal.aborted) throw Error("inactive");
                        // A wallet popup can still have focus when a valid
                        // hash comes back. Never offer a retry after a send.
                        if (picker !== access || !valid())
                            throw Error("check-wallet");
                        return tx;
                    } catch (error) {
                        if (
                            error?.message === "check-wallet" ||
                            error?.message === "pending"
                        )
                            submitted = true;
                        throw error;
                    } finally {
                        signal.removeEventListener("abort", abort);
                        token.transfer = undefined;
                    }
                },
            };
            return (picker = access);
        }
        const fundingAccess: { funding?: typeof funding } = { funding };
        return {
            ...fundingAccess,
            funds: parkFunds,
            restore,
            persistent: !!luna,
            // Pausing suppresses inline purchases. Keep explicit observations
            // on the same ledger so prepaid ETH is only credited once.
            paused: () => sameLimit() && !!state.paused,
            async pause(paused: boolean) {
                const reviewed = token.reviewed;
                if (
                    !sameLimit() ||
                    token.transfer ||
                    !foreground() ||
                    connecting ||
                    (savingPause && !paused) ||
                    order ||
                    state.open ||
                    controller ||
                    pending ||
                    needsReview ||
                    personal.busy() ||
                    reviewed.pending() ||
                    !state.grant ||
                    state.grant.expires <= now() + 3 ||
                    !same(state.grant.address, reviewed.owner) ||
                    paused === !!state.paused
                )
                    return;
                picker = undefined;
                savePause(paused);
                if (reviewed.persistent) {
                    savingPause = true;
                    try {
                        await reviewed.flush();
                    } finally {
                        savingPause = false;
                    }
                }
            },
            inline: () =>
                current() &&
                !token.transfer &&
                !state.paused &&
                !!parkFunds.current() &&
                !funds.pending() &&
                state.grant?.expires > now() + 3,
            current: (wallet: EmbeddedTempo) =>
                current() &&
                !!wallet &&
                embedded === wallet &&
                same(wallet.address, state.owner),
            async connect(signal: AbortSignal) {
                const valid = () =>
                    current() && !signal.aborted && foreground();
                if (
                    !valid() ||
                    token.transfer ||
                    connecting ||
                    !hostedAccount(account) ||
                    !options.connectEmbedded
                )
                    throw Error("inactive");
                connecting = true;
                try {
                    if (!api) {
                        const provider = await load();
                        if (!valid()) throw Error("inactive");
                        ready(provider);
                    }
                    if (luna && !state.grant) await restorePark(signal, valid);
                    const wallet =
                        embedded || (await linkEmbedded(signal, valid));
                    if (!valid() || embedded !== wallet)
                        throw Error("inactive");
                    return {
                        wallet,
                        balance: () => api.balance(wallet.address),
                        /** Whether a photo's payment is in, as for a drink. */
                        photoPaid: (
                            payment: Payment,
                            order: string,
                            signal: AbortSignal,
                            known?: unknown
                        ) =>
                            api.verify(
                                payment,
                                order,
                                signal,
                                undefined,
                                known,
                                PHOTO_PRICE
                            ),
                    };
                } finally {
                    connecting = false;
                }
            },
            release() {
                if (!current()) return;
                observing?.transfer?.abort();
                observing = undefined;
                if (luna && !state.grant && luna.exists()) void resume();
            },
        };
    }
    async function checkAllowance(cap = CAP) {
        if (
            disposed ||
            !active() ||
            !state.open ||
            !order ||
            needsReview ||
            state.grant ||
            state.funding ||
            (embedded &&
                (!state.visitAllowanceAvailable ||
                    state.balance === undefined ||
                    !same(embedded.address, state.owner))) ||
            needsGameWallet() ||
            !api
        ) {
            if (allowanceReview) cancelAllowanceCheck();
            return;
        }
        cancelAllowanceReview();
        explicitReview = true;
        const review = (allowanceReview = new AbortController());
        const input = {
            action: "allowance" as const,
            units: cap,
            balance: state.balance,
        };
        armIdle();
        let allowanceCheck = localScreen(input);
        if (screeningEnabled && allowanceCheck !== "block") {
            show({
                allowanceCap: cap,
                allowanceCheck: undefined,
                message: undefined,
            });
            try {
                allowanceCheck = await screenTransfer(input, review.signal);
            } catch {
                allowanceCheck = "block";
            }
            if (review !== allowanceReview || review.signal.aborted) return;
        }
        show({
            allowanceCap: isValidCap(cap) ? cap : undefined,
            allowanceCheck,
            message:
                allowanceCheck !== "block"
                    ? undefined
                    : !screeningEnabled && isValidCap(cap)
                    ? insufficient
                    : blockedLimit,
        });
    }
    if (needsReview) show({});
    return {
        personal,
        peekBalance,
        back() {
            if (state.open && !controller) {
                if (state.funding && allowanceReview) cancelAllowanceCheck();
                reading?.abort();
                personal.back(true);
                show({
                    message: undefined,
                    funding: false,
                    deposit: undefined,
                    fundingHash: undefined,
                });
                armIdle();
            }
        },
        chooseEmbedded,
        /** They proved it. Carry on with what they had asked for. */
        confirmed() {
            if (state.confirming === "wallet" && pressed) return openForOrder();
            if (state.confirming)
                return chooseEmbedded(state.confirming === "funding");
        },
        openBirdReview,
        followBird,
        disconnect() {
            if (
                !options.connectEmbedded &&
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
        cancelAllowanceCheck,
        checkAllowance,
        manage,
        resume,
        online,
        pause,
        prepare,
        suggest,
        close,
        init,
        invalidateAuto,
        leavePage() {
            if (state.opening || pressed) close();
            observing?.transfer?.abort();
            invalidateAuto();
            // A back/forward cache restore can resume this exact JS heap.
            // Detach the signer. Restoring must revalidate the saved amount.
            restoring?.abort();
            if (visitLimit) drop(true);
            if (embedded && luna) disconnect();
            if (allowanceReview) cancelAllowanceCheck();
        },
        cancel(id: string) {
            if (waiting?.request === id) return invalidateAuto();
            if (order?.request !== id) return;
            invalidateAuto();
            close();
        },
        confirm: (allow: boolean, cap = CAP, startCheck?: () => void) => {
            if (
                !order ||
                !state.open ||
                pressed ||
                needsReview ||
                pending ||
                state.walletIssue ||
                (allow && state.grant)
            )
                return;
            if (state.opening || needsGameWallet()) {
                if (
                    state.funding ||
                    (!signedGame && !hostedOffer) ||
                    (!state.opening && controller) ||
                    (state.opening && fundingNext) ||
                    (allow &&
                        (hostedOffer ||
                            state.restoreProblem ||
                            !isValidCap(cap))) ||
                    !active()
                )
                    return;
                if (navigator.userActivation?.isActive === false)
                    return show({ message: pressExpired });
                pressed = { offer: order, allow, cap, at: performance.now() };
                // A long connection should not keep the controls locked.
                // Keep a required identity check visible until it returns.
                // The final clock and activation checks still apply there.
                pressTimer = setTimeout(() => {
                    if (!pressed || state.confirming) return;
                    withdrawPress();
                    cancelAllowanceCheck();
                    show({ busy: undefined, message: pressExpired });
                }, autoDeadlineMs);
                if (state.confirming) {
                    show({});
                    startCheck?.();
                    return;
                }
                if (!state.opening) return openForOrder();
                show({ busy: "Paying 2¢…", message: undefined });
                return;
            }
            // A bird can leave less than one drink's fee reserve, even
            // when prepaid ETH is still usable. Only an explicit one-off
            // purchase in the open sheet may pay outside that limit.
            if (
                state.parkBudget &&
                state.grant &&
                state.grant.remaining < PRICE + MAX_DRINK_FEE
            )
                return pay("once");
            return pay(
                state.grant && !state.paused
                    ? "allowance"
                    : allow
                    ? "authorize"
                    : "once",
                cap
            );
        },
        /** Looks for the receipt of what this order sent, right now. */
        checkAgain() {
            if (!state.open || !awaited()) return;
            lookup?.abort();
            return run("Verifying payment…", 35000, landed);
        },
        dismissUnconfirmed() {
            if (!state.open || controller || !state.checking || !needsReview)
                return;
            // What this order sent may still have been paid, so ending it
            // counts that towards the limit.
            const current = !!awaited();
            if (current) end(false, "failed");
            lookup?.abort();
            pending = undefined;
            markPayment(false);
            show({ receipt: undefined, checking: false, message: undefined });
            if (current) return;
            if (state.owner) readBalance();
            armIdle();
        },
        clearFundingMessage() {
            if (state.open && state.funding && !controller && !needsReview)
                show({ message: undefined });
        },
        addEmbeddedFunds(direct?: DirectDeposit) {
            const wallet = embedded;
            if (
                !canFund(wallet, direct) ||
                !state.open ||
                !state.funding ||
                !same(wallet.address, state.owner) ||
                (order && needsReview) ||
                state.deposit === "received"
            )
                return;
            return run(
                direct ? "Confirm in wallet…" : "Adding funds…",
                90000,
                async (signal) => {
                    const transaction = await fundEmbedded(
                        wallet,
                        signal,
                        direct
                    );
                    if (
                        signal.aborted ||
                        wallet !== embedded ||
                        !same(wallet.address, state.owner)
                    )
                        return;
                    // Privy can return while the route is still pending. Only an
                    // observed balance increase counts as a deposit.
                    show({
                        busy: "Checking balance…",
                        deposit: "received",
                        fundingHash: transaction,
                    });
                    await refresh(signal);
                }
            );
        },
        connect: (funding = true) =>
            needsGameWallet()
                ? chooseEmbedded(funding)
                : api &&
                  state.open &&
                  run(
                      embedded ? "Checking balance…" : "Opening wallet…",
                      65000,
                      async (signal) => {
                          if (allowanceReview) cancelAllowanceCheck();
                          const owner =
                              state.owner || (await api.connect(signal));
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
                      }
                  ),
        fund: (value = "0.10") =>
            !hostedOffer &&
            fundingAmount(value) &&
            api &&
            state.open &&
            state.funding &&
            state.owner &&
            !embedded &&
            state.deposit !== "received" &&
            run("Opening wallet…", 90000, async (signal) => {
                const result = await api.fund(state.owner, signal, value);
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
        revoke() {
            if (
                state.open &&
                !controller &&
                !state.grant &&
                state.canDiscardLimit &&
                unavailableLimit
            ) {
                const old = unavailableLimit.checkpoint;
                if (!old.current()) return init();
                unavailableLimit = undefined;
                void old
                    .replace("remove")
                    .catch(() => {})
                    .finally(() => old.detach?.());
                show({
                    restoreProblem: false,
                    canDiscardLimit: false,
                    message: undefined,
                });
                return;
            }
            if (!api || !state.open || !state.grant || controller) return;
            if (visitLimit) return drop();
            pause(true);
            if (!state.grant) return;
            return run("Confirm in Tempo…", 65000, async (signal) => {
                await api.revoke(signal);
                if (!signal.aborted) drop();
            });
        },
        stop() {
            if (pressed) {
                withdrawPress();
                cancelAllowanceCheck();
                show({ busy: undefined });
            }
            if (!controller && order && order === automaticOrder) return end();
            if (!controller) return;
            controller.abort();
        },
        reset() {
            observing?.transfer?.abort();
            observing = undefined;
            clearTimeout(toast);
            clearTimeout(telling);
            controller?.abort();
            restoring?.abort();
            lookup?.abort();
            lookup = undefined;
            drop(true);
            disconnect();
            end();
            api = undefined;
            if (pending)
                pending = { payment: pending.payment, memo: pending.memo };
            state = initial;
            show({});
        },
        dispose() {
            disposed = true;
            clearTimeout(toast);
            clearTimeout(telling);
            restoring?.abort();
            lookup?.abort();
            lookup = undefined;
            drop(true);
            disconnect();
            end();
            api = undefined;
            pending = undefined;
        },
    };
}
export type MainnetVisit = ReturnType<typeof mainnetVisit>;
/** What the park's other sheets need of it: the birds' and the photos'. */
export type BirdVisit = Pick<MainnetVisit, "openBirdReview" | "followBird">;
