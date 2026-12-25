import {
    useEffect,
    useLayoutEffect,
    useState,
    useRef,
    type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { formatEther } from "ethers/lib/utils";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "../interface/gameControls";
import dynamic from "next/dynamic";
import CommerceSignIn from "../commerce/CommerceSignIn";
import { ObservationArt } from "./ObservationArt";
import { ObservationAction } from "./ObservationAction";
import { BirdFundingSheet, type BirdDeposit } from "./BirdFundingSheet";
import type { FundingProfile } from "../commerce/mainnet/useFundingSource";
import { relayRecipient } from "../commerce/mainnet/relayFunding";
import { UNTIL_REMOVED } from "../commerce/mainnet/visitFunds";
import { AutoPay } from "../commerce/mainnet/AutoPay";
import { ActiveLimit } from "../commerce/mainnet/ActiveLimit";
import { CheckoutBalance } from "../commerce/mainnet/CheckoutBalance";
import { CheckoutProfile } from "../commerce/mainnet/CheckoutProfile";
import items from "../commerce/checkoutItems.json";
import { paidHold, Sheet } from "../commerce/mainnet/checkoutStyle";
import { balanceText, budgetText } from "../commerce/mainnet/display";
import { amount } from "../commerce/mainnet/terms";
import {
    isPreviewIssue,
    previewIssues,
} from "../commerce/mainnet/previewIssues";
import type { EmbeddedTempo } from "../commerce/mainnet/embedded";
import type { MainnetVisit } from "../commerce/mainnet/visit";
import { balanceChanged, useAccountWallet } from "../commerce/accountWallet";
import { watchBirds } from "./host";
import { readReceipt } from "./receipt";
import { OBSERVATIONS, type Sighting } from "./birds";
import {
    birdSession,
    estimatedTotal,
    InsufficientBalance,
    samePair,
    type BirdSession,
    type Receipt,
    type Review,
} from "./session";

const ConfirmAccount = dynamic(
    () => import("../commerce/ConfirmAccount").then((m) => m.ConfirmAccount),
    { ssr: false }
);

type Request = {
    s: Sighting;
    restore?: (signal: AbortSignal) => Promise<void>;
    finish: (confirmed: boolean) => void;
    leave?: () => void;
    submitted?: () => void;
};
type Props = {
    frame: RefObject<HTMLIFrameElement>;
    birdVisit?: RefObject<Pick<MainnetVisit, "openBirdReview">>;
    fundingProfile?: FundingProfile;
    account?: string;
    onBusyChange: (visible: boolean) => void;
};
const eth = (v: bigint) => formatEther(v) + " ETH";
const now = () => Math.floor(Date.now() / 1000);
const issues = {
    "preview-login": "Confirm it’s you to continue.",
    "preview-jwt-network": "Check your connection and try again.",
    "preview-jwt-storage": "Allow browser storage and try again.",
    "preview-jwt-rate": "Wait a minute before signing in again.",
    "preview-jwt-access": "Contact Oncyber to verify your wallet access.",
    "preview-sync": "Your wallet is still syncing. Try again in a moment.",
    "preview-migration": "Your wallet is updating. Try again in a moment.",
    "wallet-link":
        "Oncyber couldn’t confirm your existing wallet. Check your account before funding.",
    "wallet-setup": "Finish setting up your wallet in Luna Luna.",
    account: "Your wallet changed. Close this view and reconnect.",
    collected:
        "This browser already verified that bird and sanctuary. Try another pair.",
    expired: "The bird or price may have changed. Check the sanctuary again.",
    fee: "The quote exceeded the fee limit. Try again later.",
    funds: "Add funds to your balance to observe this bird.",
    funding: "Check your balance before trying to add funds again.",
    "funding-activation": "Select Add funds again to open your wallet.",
    "funding-unavailable": "Adding funds is unavailable right now.",
    limit: "The total with fees exceeds your spending limit.",
    screen: "The spending limit couldn’t be verified. Try again later.",
    pending: "An earlier payment still needs checking.",
    inactive: "Keep this window in focus and review again.",
    storage: "Enable local storage to save the payment receipt.",
    "swap-busy": "Wait a minute before checking the price again.",
    "swap-permission": "You can’t use your balance for this bird right now.",
    "swap-denied":
        "We couldn’t get a price for this payment. Please try again later.",
    "swap-unavailable": "We couldn’t get a price. Try again in a moment.",
    "swap-gas": "We couldn’t verify the fees. No payment was requested.",
    route: "We couldn’t confirm the total. Please try again.",
    busy: "Finish the other wallet action first.",
};

type Notice = { summary: string; detail?: string; confirm?: boolean };

function paymentIssue(code: unknown): Notice {
    // Only show local, allowlisted messages, even in Advanced.
    const summary =
        typeof code === "string" && Object.hasOwn(issues, code)
            ? issues[code]
            : undefined;
    if (isPreviewIssue(code))
        return {
            summary:
                summary ??
                "We couldn’t verify your wallet. Expand Price for details.",
            detail: previewIssues[code],
            confirm: code === "preview-login",
        };
    if (code === "swap-permission" || code === "swap-denied")
        return {
            summary,
            detail: "Privy couldn’t quote an OUSD to ETH conversion. You can still pay with ETH in your wallet on Ethereum.",
        };
    return {
        summary:
            summary ??
            "We couldn’t verify the price or wallet. The bird may have moved. Try again shortly.",
    };
}

function AdvancedSummary() {
    return (
        <summary className="line">
            Advanced
            <span className="suffix">
                <Icon name="chevron" size={16} />
            </span>
        </summary>
    );
}

type Access = {
    connect: () => Promise<BirdSession>;
    current: () => BirdSession;
    addFunds: (signal: AbortSignal) => Promise<void | BirdDeposit>;
    parkLimit?: () =>
        | { cap: bigint; remaining: bigint; expires: number }
        | undefined;
    inlineReady?: () => boolean;
    persistent?: () => boolean;
    paused?: () => boolean;
    pause?: (paused: boolean) => void | Promise<void>;
};

// Only the read-only account preview runs before the player opens the
// wallet. The observation quote's balance is in OUSD, its bird balance in
// ETH. Neither displayed amount authorizes a purchase.
function useBirdBalance(
    account: string | undefined,
    active: boolean,
    review?: Pick<Review, "balance" | "expires">
) {
    const preview = useAccountWallet(active ? account : undefined, active);
    const profile = preview?.mainnet ? preview : undefined;
    const text =
        active && review?.balance != null && review.expires > now()
            ? "$" + balanceText(review.balance)
            : profile?.amount ??
              (profile?.failed
                  ? "Unavailable"
                  : profile?.spendable
                  ? "Setup needed"
                  : "Checking…");
    return { text, refresh: profile?.refresh };
}

export function BirdCheckout({
    frame,
    account,
    onBusyChange,
    birdVisit,
    fundingProfile,
}: Props) {
    const [request, setRequest] = useState<Request>();
    const access = useRef<Access>();
    useEffect(() => {
        const source = frame.current;
        if (!source) return;
        let wallet: EmbeddedTempo;
        let session: BirdSession;
        let lifetime: AbortController;
        let park: ReturnType<MainnetVisit["openBirdReview"]>;
        let disposed = false;
        function reset() {
            const old = wallet;
            wallet = undefined;
            // A page or connection change discards the current review.
            // Only an explicit removal or a payment error revokes the limit.
            session?.detach();
            session = undefined;
            lifetime?.abort();
            if (!birdVisit) old?.dispose();
        }
        const current = () =>
            !birdVisit || park?.current(wallet) ? session : undefined;
        const accessForFrame: Access = {
            current,
            parkLimit: birdVisit
                ? () => {
                      const limit = park?.funds.current();
                      return (
                          limit && {
                              cap: limit.cap,
                              remaining: limit.remaining(),
                              expires: limit.expires,
                          }
                      );
                  }
                : undefined,
            inlineReady: () => !!park?.inline(),
            persistent: () => !!park?.persistent,
            async connect() {
                if (disposed || !account || frame.current !== source)
                    throw Error("account");
                if (current()) return session;
                reset();
                const task = (lifetime = new AbortController());
                async function standalone() {
                    const [{ connectEmbedded }, { openTempo }] =
                        await Promise.all([
                            import(
                                "@features/games/commerce/moments/sepolia/EmbeddedTempo"
                            ),
                            import("@features/games/commerce/mainnet/sdk"),
                        ]);
                    if (disposed || task.signal.aborted)
                        throw Error("inactive");
                    const api = openTempo();
                    const wallet = await connectEmbedded(
                        account,
                        task.signal,
                        () => {
                            if (task === lifetime && !task.signal.aborted)
                                reset();
                        }
                    );
                    return {
                        wallet,
                        balance: () => api.balance(wallet.address),
                    };
                }
                if (birdVisit && !park) throw Error("inactive");
                const { wallet: verified, balance } = park
                    ? await park.connect(task.signal)
                    : await standalone();
                if (disposed || task.signal.aborted) {
                    if (!birdVisit) verified.dispose();
                    throw Error("inactive");
                }
                wallet = verified;
                const live = () =>
                    !disposed &&
                    wallet === verified &&
                    !task.signal.aborted &&
                    frame.current === source &&
                    source.isConnected &&
                    (!birdVisit || !!park?.current(verified));
                session = birdSession(
                    verified,
                    balance,
                    live,
                    account,
                    park?.funds
                );
                return session;
            },
            async addFunds(signal) {
                // The player can choose + before requesting a quote or a limit.
                // Bind this explicit action to the same frame and verified
                // wallet even if reconnecting outlives the original click.
                if (disposed || signal.aborted) throw Error("inactive");
                const client = current() ?? (await accessForFrame.connect());
                if (
                    disposed ||
                    signal.aborted ||
                    frame.current !== source ||
                    !source.isConnected ||
                    current() !== client
                )
                    throw Error("inactive");
                if (client.unresolved()) throw Error("pending");
                if (park?.funding) {
                    const owner = client.owner;
                    const funding = park.funding(wallet);
                    if (!funding || !relayRecipient(owner))
                        throw Error("funding-unavailable");
                    const balance = await funding.readBalance();
                    if (signal.aborted || current() !== client)
                        throw Error("inactive");
                    return {
                        ...funding,
                        owner,
                        balance,
                        async addEmbeddedFunds(task, direct) {
                            if (
                                task.aborted ||
                                current() !== client ||
                                !source.isConnected ||
                                frame.current !== source
                            )
                                throw Error("inactive");
                            if (client.unresolved()) throw Error("pending");
                            return funding.addEmbeddedFunds(task, direct);
                        },
                    };
                }
                if (!wallet?.addFunds) throw Error("funding-unavailable");
                try {
                    await wallet.addFunds(signal);
                } catch (error) {
                    if (error?.message === "unavailable")
                        throw Error("funding-activation");
                    throw error;
                }
            },
        };
        access.current = accessForFrame;
        const present = ({ s, finish, leave, submitted }: Request) => {
            if (birdVisit) {
                park = birdVisit.current?.openBirdReview(!!leave);
                if (!park && leave) return;
                if (!park) throw Error("busy");
                if (leave && !park.inline()) {
                    park.release();
                    park = undefined;
                    return;
                }
            }
            const was = source.inert;
            source.inert = true;
            onBusyChange(true);
            document.exitPointerLock?.();
            access.current = {
                ...accessForFrame,
                paused: park?.paused,
                pause: park?.pause,
            };
            setRequest({ s, finish, leave, submitted, restore: park?.restore });
            return () => {
                if (!session) reset();
                park?.release();
                park = undefined;
                setRequest(undefined);
                onBusyChange(false);
                source.inert = was;
                if (!disposed && !document.hidden)
                    source.focus({ preventScroll: true });
            };
        };
        const stop = watchBirds(
            source,
            true,
            (s, finish) => present({ s, finish }),
            !!birdVisit,
            birdVisit && account
                ? (s, done, submitted) =>
                      present({
                          s,
                          submitted,
                          finish: (ok) => done(ok ? "confirmed" : "closed"),
                          leave: () => done("leave"),
                      })
                : undefined
        );
        window.addEventListener("pagehide", reset);
        return () => {
            disposed = true;
            window.removeEventListener("pagehide", reset);
            stop();
            reset();
            access.current = undefined;
        };
    }, [frame, account, onBusyChange, birdVisit]);
    if (!request || !access.current) return null;
    return createPortal(
        <ObservationPanel
            request={request}
            access={access.current}
            signedIn={!!account}
            account={account}
            fundingProfile={fundingProfile}
        />,
        document.body
    );
}

function paymentSource(q: Review) {
    if (!q.funding) return "From wallet";
    return q.funding.output < q.bird.sighting.fee + q.bird.gas
        ? "Balance + wallet"
        : "Balance";
}

const checking = "Getting total…";

export function ObservationPanel({
    request,
    access,
    signedIn,
    account,
    fundingProfile,
}: {
    request: Request;
    access: Access;
    signedIn: boolean;
    account?: string;
    fundingProfile?: FundingProfile;
}) {
    const { s, finish, leave } = request;
    const [details, showDetails] = useState(false);
    const inline = !!leave && !details;
    const dialog = useRef<HTMLDialogElement>(null);
    const job = useRef<AbortController>();
    const [busy, setBusy] = useState("");
    const [status, message] = useState<Notice>();
    const [funds, needsFunds] = useState<boolean | InsufficientBalance>(false);
    const [deposit, setDeposit] = useState<BirdDeposit>();
    const [credit, setCredit] = useState<bigint>();
    useEffect(() => {
        if (!credit) return;
        const timer = setTimeout(() => setCredit(undefined), 3500);
        return () => clearTimeout(timer);
    }, [credit]);
    const [enabled, toggle] = useState(false);
    const [cap, select] = useState(3_000_000n);
    const [draft, edit] = useState<string>();
    const [quote, show] = useState<{
        client: BirdSession;
        review: Review;
        limit: ReturnType<BirdSession["limit"]>;
    }>();
    const [record, display] = useState<Receipt>();
    // A previous observation can still be settling when we meet a new bird.
    const shown = record?.step === "observation" ? record.record.sighting : s;
    const selection = useRef(0);
    const [, tick] = useState(0);
    useEffect(() => {
        const timer = setInterval(() => tick((n) => n + 1), 1000);
        return () => {
            clearInterval(timer);
            job.current?.abort();
        };
    }, []);
    const provider =
        (!!busy && (!inline || busy !== checking)) ||
        !signedIn ||
        !!status?.confirm;
    useLayoutEffect(() => {
        if (deposit) return;
        const el = dialog.current;
        if (inline)
            el.querySelector("[data-observe]")?.setAttribute("autofocus", "");
        if (provider) el.show();
        else el.showModal();
        return () => el.close();
    }, [provider, inline, deposit]);
    const session = access.current();
    const limit = session?.limit() ?? access.parkLimit?.();
    const pending = record?.record.status === "pending";
    const topped = record?.record.status === "delivered";
    const confirmed =
        record?.step === "observation" &&
        record.record.status === "confirmed" &&
        samePair(record.record.sighting, s);
    const close = () => {
        job.current?.abort();
        finish(confirmed);
    };
    useEffect(() => {
        if (!inline || !confirmed) return;
        // A recorded sighting can change the occupant before the park
        // receives a reply. Always acknowledge success in the host too.
        const timer = setTimeout(() => finish(true), paidHold);
        return () => clearTimeout(timer);
    }, [inline, confirmed, finish]);
    const once = !limit && !enabled;
    const review = quote?.review;
    // A saved allowance can change while the quote is open, even when
    // the new cap matches the previous one. Check again at activation.
    const matches = (live: ReturnType<BirdSession["limit"]>) =>
        review &&
        quote.client === session &&
        review.expires > now() &&
        (once
            ? review.once === true
            : !review.once && review.cap === (live?.cap ?? cap)) &&
        quote.limit?.cap === live?.cap &&
        quote.limit?.remaining === live?.remaining &&
        quote.limit?.expires === live?.expires;
    const expired = !!review && (!session || !matches(limit));
    const shortfall =
        funds instanceof InsufficientBalance && funds.expires > now()
            ? funds
            : undefined;
    const balance = useBirdBalance(
        account,
        signedIn && !inline,
        shortfall ?? (!expired ? review : undefined)
    );
    const fund = review?.funding;
    const pricing = busy === checking;
    const locked = !!busy && !pricing;
    const removeLimit = () => {
        session.clear();
        toggle(false);
        reset();
    };
    const reset = () => {
        show(undefined);
        selection.current++;
        message(undefined);
        display(undefined);
        needsFunds(false);
    };
    // An explicit Observe can take focus during the initial wallet reconnect.
    // Recheck only an existing saved limit before offering a new slider.
    useEffect(() => {
        if (signedIn && request.restore) run(checking, request.restore);
    }, [request.restore, signedIn]);
    function run(label: string, work: (signal: AbortSignal) => Promise<void>) {
        if (job.current) return;
        const task = (job.current = new AbortController());
        const timer = setTimeout(() => task.abort(), 100000);
        const version = selection.current;
        setBusy(label);
        message(undefined);
        needsFunds(false);
        void work(task.signal)
            .catch((e) => {
                if (version !== selection.current) return;
                let previous: Receipt;
                try {
                    previous = access.current()?.unresolved();
                } catch {}
                if (previous) display(previous);
                show(undefined);
                message(
                    previous
                        ? { summary: "Check this payment before trying again." }
                        : paymentIssue(e?.message)
                );
                needsFunds(
                    e instanceof InsufficientBalance
                        ? e
                        : e?.message === "funds"
                );
            })
            .finally(() => {
                clearTimeout(timer);
                if (job.current === task) {
                    job.current = undefined;
                    setBusy("");
                }
            });
    }
    async function poll(
        client: BirdSession,
        signal: AbortSignal,
        attempts: number,
        purchase?: Review
    ) {
        const receipt = await readReceipt(client, signal, attempts);
        if (signal.aborted || !receipt) return;
        if (receipt.record.status !== "pending") {
            balanceChanged();
            if (
                purchase &&
                receipt.step === "funding" &&
                receipt.record.status === "delivered"
            ) {
                // Only this still-open, explicitly approved payment can
                // finish. Reopening a saved receipt always just reads it.
                setBusy("Recording observation…");
                display(receipt);
                const next = await client.finishPurchase(purchase, signal);
                if (signal.aborted) return;
                if (next) {
                    if (next.step === "observation") request.submitted?.();
                    display(next);
                    setBusy("Confirming…");
                    await poll(client, signal, 8);
                    return;
                }
            }
            display(receipt);
            return;
        }
        display(receipt);
        message({
            summary: "Still pending. Check the receipt before retrying.",
        });
    }
    function prepare() {
        if (job.current) return;
        reset();
        const version = selection.current;
        run(checking, async (signal) => {
            const client = await access.connect();
            if (signal.aborted || version !== selection.current) return;
            const existing = client.unresolved();
            if (existing) {
                display(existing);
                return;
            }
            const live = client.limit();
            if (!live && (inline || access.parkLimit?.()))
                throw Error("account");
            const q = await client.review(
                s,
                live?.cap ?? (enabled ? cap : "once"),
                signal
            );
            if (!signal.aborted && version === selection.current)
                show({ client, review: q, limit: live });
        });
    }

    // A slider drag should request one new quote and never retain the old
    // price. No wallet is connected just by looking at a bird.
    const needsQuote =
        signedIn &&
        !deposit &&
        (!inline || !!limit) &&
        draft === undefined &&
        !review &&
        !record &&
        !busy &&
        !status;
    useEffect(() => {
        if (!needsQuote) return;
        const timer = setTimeout(prepare, inline ? 0 : 400);
        return () => clearTimeout(timer);
    }, [needsQuote, enabled, cap, s, access, inline]);

    function submit() {
        if (
            (inline && (!limit || !access.inlineReady?.())) ||
            !session ||
            !review ||
            expired ||
            draft !== undefined ||
            session !== access.current() ||
            !matches(session.limit())
        ) {
            tick((n) => n + 1);
            return;
        }
        run("Processing…", async (signal) => {
            const result = await session.sign(review, signal);
            if (signal.aborted) return;
            if (result.step === "observation") request.submitted?.();
            show(undefined);
            display(result);
            setBusy("Confirming…");
            await poll(session, signal, 8, review);
        });
    }
    const title = record
        ? pending || (topped && busy)
            ? "Observing…"
            : topped
            ? "Observation paused"
            : record.record.status === "confirmed"
            ? "Collected"
            : record.record.status === "refund"
            ? "Refund reported"
            : record.step === "funding"
            ? "Conversion unsuccessful"
            : "Payment failed"
        : shown.name;
    const tx =
        record?.step === "legacy"
            ? record.record.receipt.transaction
            : record?.step === "observation"
            ? record.record.transaction
            : undefined;
    const estimate =
        review && !expired ? estimatedTotal(review) : shortfall?.estimate;
    const price =
        estimate !== undefined ? "$" + balanceText(estimate) : undefined;
    const action = pending
        ? "Check receipt"
        : topped
        ? "Review again"
        : record
        ? undefined
        : draft !== undefined
        ? "Pay & Set Limit"
        : expired
        ? "Refresh total"
        : review
        ? enabled && !limit
            ? "Pay & Set Limit"
            : "Observe onchain · " + price
        : funds
        ? "Add funds"
        : status
        ? "Try again"
        : checking;
    function addFunds() {
        if (job.current) return;
        setCredit(undefined);
        reset();
        run("Adding funds…", async (signal) => {
            const source = await access.addFunds(signal);
            if (signal.aborted) return;
            if (source) setDeposit(source);
            else balanceChanged();
        });
    }
    const runAction = () => {
        if (pending)
            return run("Checking receipt…", (signal) =>
                poll(session, signal, 1)
            );
        if (topped || expired) return prepare();
        if (review) return submit();
        if (funds) return addFunds();
        prepare();
    };
    const item =
        !confirmed && items.birds[shown.bird]
            ? {
                  name: shown.name + " · " + shown.place,
                  image: "/" + items.birds[shown.bird].image,
              }
            : undefined;
    if (deposit)
        return (
            <BirdFundingSheet
                source={deposit}
                account={account}
                profile={fundingProfile}
                item={item}
                close={close}
                back={(preserveDraft, received) => {
                    reset();
                    if (!preserveDraft) {
                        toggle(false);
                        edit(undefined);
                    }
                    setCredit(received);
                    setDeposit(undefined);
                    balanceChanged();
                }}
            />
        );
    if (inline) {
        const issue =
            !!status ||
            (!busy && (!!record || !limit || !access.inlineReady?.()));
        const ready = review && !expired && !busy && !issue;
        return (
            <ObservationAction
                dialog={dialog}
                name={s.name}
                place={s.place}
                confirmed={confirmed}
                price={ready ? balanceText(estimatedTotal(review)) : undefined}
                swapping={ready && !!fund}
                label={
                    busy ||
                    (issue
                        ? "View details"
                        : expired
                        ? "Refresh price"
                        : checking)
                }
                disabled={confirmed || !!busy || (!ready && !issue && !expired)}
                choose={
                    ready ? submit : issue ? () => showDetails(true) : prepare
                }
                leave={() => {
                    job.current?.abort();
                    leave();
                }}
            />
        );
    }
    return (
        <Sheet
            ref={dialog}
            aria-label="Birdwatching checkout"
            data-game-overlay="purchase"
            data-product
            data-birdwatch=""
            onCancel={(e) => {
                e.preventDefault();
                close();
            }}
            onClick={(e) => {
                if (e.target === dialog.current) close();
            }}
        >
            <aside>
                <header>
                    <span data-checkout-brand>Birds.app</span>
                    {!provider && (
                        <CheckoutProfile account={account} item={item} />
                    )}
                    <button type="button" aria-label="Close" onClick={close}>
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="scroll">
                    <div className="content">
                        <div className="hero">
                            <ObservationArt
                                key={shown.sanctuary + "/" + shown.bird}
                                sighting={shown}
                            />
                            <h2>{shown.name}</h2>
                            <p>{shown.place}</p>
                        </div>
                        {!signedIn ? (
                            <>
                                <p>Sign in to Oncyber to observe this bird.</p>
                                <CommerceSignIn />
                            </>
                        ) : record ? (
                            <>
                                <strong role="status">{title}</strong>
                                <p>
                                    {pending
                                        ? "Waiting for confirmation."
                                        : topped
                                        ? busy
                                            ? "Checking the bird…"
                                            : "The converted funds are in your wallet. No observation was recorded."
                                        : record.record.status === "refund"
                                        ? "Check your activity to confirm the refund."
                                        : record.step === "funding"
                                        ? "We couldn’t confirm delivery. Check your wallet before trying again."
                                        : record.record.status === "failed"
                                        ? "The payment failed. You may still have paid a fee."
                                        : "Saved to your wallet."}
                                </p>
                                {record.step === "funding" && (
                                    <details className="bird-details">
                                        <AdvancedSummary />
                                        <div className="breakdown">
                                            <p>
                                                OUSD on Tempo → ETH on Ethereum
                                            </p>
                                            {record.record.delivered && (
                                                <p>
                                                    Received{" "}
                                                    <bdi>
                                                        {eth(
                                                            record.record
                                                                .delivered
                                                        )}
                                                    </bdi>
                                                </p>
                                            )}
                                            <p>Privy swap reference</p>
                                            <code>
                                                {
                                                    record.record.receipt
                                                        .reference
                                                }
                                            </code>
                                        </div>
                                    </details>
                                )}
                                {tx && (
                                    <div className="links">
                                        <a
                                            href={
                                                (record.step === "legacy"
                                                    ? "https://explore.tempo.xyz/tx/"
                                                    : "https://etherscan.io/tx/") +
                                                tx
                                            }
                                            target="_blank"
                                            rel="noreferrer noopener"
                                        >
                                            View transaction{" "}
                                            <Icon name="arrow" size={16} />
                                        </a>
                                    </div>
                                )}
                            </>
                        ) : (
                            <>
                                <div className="group">
                                    <CheckoutBalance
                                        displayBalance={balance.text}
                                        received={
                                            credit
                                                ? credit < 10_000n
                                                    ? "Balance updated"
                                                    : "+$" +
                                                      balanceText(credit) +
                                                      " received"
                                                : undefined
                                        }
                                        locked={!!busy}
                                        lowBalance={!!funds}
                                        addFunds={addFunds}
                                        onRetry={
                                            balance.text === "Unavailable"
                                                ? balance.refresh
                                                : undefined
                                        }
                                    />
                                    <details className="bird-details">
                                        <summary className="line">
                                            <span>Price</span>
                                            <span className="suffix">
                                                <bdi
                                                    id="bird-price"
                                                    aria-live="polite"
                                                >
                                                    {price ??
                                                        (needsQuote || pricing
                                                            ? "Checking…"
                                                            : "—")}
                                                </bdi>
                                                <Icon
                                                    name="chevron"
                                                    size={16}
                                                />
                                            </span>
                                        </summary>
                                        <div className="breakdown expanded">
                                            {status?.detail && (
                                                <p>{status.detail}</p>
                                            )}
                                            <p>
                                                Bird #{s.bird}
                                                <bdi>
                                                    Sanctuary {s.sanctuary}
                                                </bdi>
                                            </p>
                                            <p>
                                                Observation
                                                <bdi>{eth(s.fee)}</bdi>
                                            </p>
                                            {review && (
                                                <>
                                                    {fund && (
                                                        <p>
                                                            {paymentSource(
                                                                review
                                                            )}{" "}
                                                            · Est. total with
                                                            fees
                                                        </p>
                                                    )}
                                                    <p>
                                                        Payment
                                                        <bdi>
                                                            {fund
                                                                ? "OUSD on Tempo → ETH on Ethereum"
                                                                : "Wallet ETH on Ethereum"}
                                                        </bdi>
                                                    </p>
                                                    <p>
                                                        Max network fee
                                                        <bdi>
                                                            {eth(
                                                                review.bird.gas
                                                            )}
                                                        </bdi>
                                                    </p>
                                                    {fund && (
                                                        <>
                                                            <p>
                                                                Privy swap
                                                                <bdi>
                                                                    {amount(
                                                                        fund.units
                                                                    )}
                                                                </bdi>
                                                            </p>
                                                            <p>
                                                                Fee reserve
                                                                <bdi>
                                                                    {amount(
                                                                        fund.fee
                                                                    )}
                                                                </bdi>
                                                            </p>
                                                            <p>
                                                                Estimated debit
                                                                <bdi>
                                                                    {amount(
                                                                        review.debit
                                                                    )}
                                                                </bdi>
                                                            </p>
                                                            <p>
                                                                Expected ETH
                                                                <bdi>
                                                                    {eth(
                                                                        fund.estimated
                                                                    )}
                                                                </bdi>
                                                            </p>
                                                        </>
                                                    )}
                                                    {!review.once && (
                                                        <p>
                                                            Against limit
                                                            <bdi>
                                                                {budgetText(
                                                                    review.total
                                                                )}
                                                            </bdi>
                                                        </p>
                                                    )}
                                                    <p>
                                                        Quote expires
                                                        <bdi>
                                                            {Math.max(
                                                                0,
                                                                review.expires -
                                                                    now()
                                                            )}
                                                            s
                                                        </bdi>
                                                    </p>
                                                    <p>Your wallet</p>
                                                    <code>
                                                        {review.bird.owner}
                                                    </code>
                                                </>
                                            )}
                                            <p>Birds contract · Ethereum</p>
                                            <code>{OBSERVATIONS}</code>
                                            <p>
                                                One ERC-1155 goes to your
                                                wallet. Network fees can change
                                                and may apply if the observation
                                                fails.
                                            </p>
                                            {limit && !access.pause && (
                                                <div className="limit">
                                                    <p>
                                                        $
                                                        {balanceText(
                                                            limit.remaining
                                                        )}{" "}
                                                        of{" "}
                                                        {budgetText(limit.cap)}{" "}
                                                        left ·{" "}
                                                        {limit.expires ===
                                                        UNTIL_REMOVED
                                                            ? "No expiry"
                                                            : Math.max(
                                                                  1,
                                                                  Math.ceil(
                                                                      (limit.expires -
                                                                          now()) /
                                                                          60
                                                                  )
                                                              ) + " min"}
                                                    </p>
                                                    <button
                                                        type="button"
                                                        className="link"
                                                        disabled={
                                                            locked || !session
                                                        }
                                                        onClick={removeLimit}
                                                    >
                                                        Remove limit
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </details>
                                </div>
                                {limit && access.pause && (
                                    <ActiveLimit
                                        grant={limit}
                                        park
                                        paused={!!access.paused?.()}
                                        locked={!!busy || !session}
                                        onPause={(paused) => {
                                            reset();
                                            run(
                                                "Updating auto-pay…",
                                                async () => {
                                                    await access.pause(paused);
                                                }
                                            );
                                        }}
                                        onRemove={removeLimit}
                                    />
                                )}
                                {!limit &&
                                    !funds &&
                                    !(
                                        request.restore &&
                                        pricing &&
                                        !enabled
                                    ) && (
                                        <AutoPay
                                            birdwatch
                                            park={!!access.parkLimit}
                                            persistent={access.persistent?.()}
                                            enabled={enabled}
                                            disabled={locked}
                                            cap={cap}
                                            remembered={false}
                                            onToggle={(on) => {
                                                reset();
                                                toggle(on);
                                                edit(undefined);
                                            }}
                                            onCap={(v) => {
                                                reset();
                                                edit(undefined);
                                                select(v);
                                            }}
                                            draft={draft}
                                            onDraft={(value) => {
                                                reset();
                                                edit(value);
                                            }}
                                            review
                                        />
                                    )}
                            </>
                        )}
                        {status?.confirm ? (
                            <ConfirmAccount
                                account={account}
                                onConfirmed={prepare}
                            />
                        ) : (
                            status && <p role="alert">{status.summary}</p>
                        )}
                    </div>
                </div>
                {signedIn && !status?.confirm && (busy || action) && (
                    <footer>
                        <div className="actions">
                            <ActionButton
                                data-main-action
                                aria-live="polite"
                                aria-atomic="true"
                                aria-describedby={
                                    price ? "bird-price" : undefined
                                }
                                $variant="white"
                                disabled={
                                    !!busy || needsQuote || draft !== undefined
                                }
                                onClick={(e) => {
                                    if (e.detail < 2) runAction();
                                }}
                            >
                                <span className="action-label">
                                    {busy ? (
                                        <span
                                            className="spinner"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        price &&
                                        !funds && (
                                            <img
                                                src="/icons/lock.svg"
                                                alt=""
                                                width="17"
                                                height="17"
                                            />
                                        )
                                    )}
                                    {busy || action}
                                </span>
                            </ActionButton>
                        </div>
                        <small className="support">
                            {shortfall
                                ? "Estimated total with fees"
                                : fund && !expired
                                ? "If the bird moves, any converted funds stay in your wallet."
                                : review && !expired
                                ? paymentSource(review) +
                                  " · Est. total with fees"
                                : record
                                ? "Birds.app"
                                : "Real funds"}
                        </small>
                    </footer>
                )}
            </aside>
        </Sheet>
    );
}
