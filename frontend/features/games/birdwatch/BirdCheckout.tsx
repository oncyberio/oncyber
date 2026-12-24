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
import CommerceSignIn from "../commerce/CommerceSignIn";
import { ObservationArt } from "./ObservationArt";
import { ObservationAction } from "./ObservationAction";
import { UNTIL_REMOVED } from "../commerce/mainnet/visitFunds";
import { AutoPay } from "../commerce/mainnet/AutoPay";
import { ChainMark } from "../commerce/mainnet/ChainMark";
import { CheckoutProfile } from "../commerce/mainnet/CheckoutProfile";
import items from "../commerce/checkoutItems.json";
import { paidHold, Sheet } from "../commerce/mainnet/checkoutStyle";
import { balanceText, budgetText } from "../commerce/mainnet/display";
import { amount } from "../commerce/mainnet/terms";
import { previewIssues } from "../commerce/mainnet/previewIssues";
import type { EmbeddedTempo } from "../commerce/mainnet/embedded";
import type { MainnetVisit } from "../commerce/mainnet/visit";
import { balanceChanged } from "../commerce/accountWallet";
import { watchBirds } from "./host";
import { readReceipt } from "./receipt";
import { dollars } from "./budget";
import { OBSERVATIONS, type Sighting } from "./birds";
import {
    birdSession,
    samePair,
    type BirdSession,
    type Receipt,
    type Review,
} from "./session";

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
    account?: string;
    onBusyChange: (visible: boolean) => void;
};
const eth = (v: bigint) => formatEther(v) + " ETH";
const now = () => Math.floor(Date.now() / 1000);
const issues = {
    ...previewIssues,
    "wallet-link":
        "Oncyber couldn’t confirm your existing wallet. Check your account before funding.",
    "wallet-setup":
        "Complete your game wallet setup in Luna Luna before trying again.",
    account: "Your wallet changed. Close this view and reconnect.",
    collected:
        "This browser already verified that bird and sanctuary. Try another pair.",
    expired: "The bird or price may have changed. Check the sanctuary again.",
    fee: "The quote exceeded the fee limit. Try again later.",
    funds: "Add funds to your game wallet to observe this bird.",
    limit: "Increase the limit or choose another time. The fee and gas must both fit.",
    screen: "The spending limit couldn’t be verified. Try again later.",
    pending: "An earlier payment still needs checking.",
    inactive: "Keep this window in focus and review again.",
    storage: "Enable local storage to save the payment receipt.",
    "swap-busy": "Please wait a minute before requesting another swap quote.",
    "swap-permission":
        "This preview needs permission from Privy to request swap quotes. You can still use ETH in your game wallet.",
    "swap-denied":
        "Privy declined this preview’s quote request. You can still use ETH in your game wallet.",
    "swap-unavailable":
        "Privy couldn’t provide a swap quote. Try again or use ETH already in your game wallet.",
    "swap-gas":
        "Privy couldn’t verify the total in OUSD. No swap was requested.",
    route: "Privy couldn’t quote this swap. Try again or fund this wallet with ETH on Ethereum.",
    busy: "Finish the other wallet action first.",
};
type Access = {
    connect: () => Promise<BirdSession>;
    current: () => BirdSession;
    addFunds: (signal: AbortSignal) => Promise<void>;
    parkLimit?: () =>
        | { cap: bigint; remaining: bigint; expires: number }
        | undefined;
    inlineReady?: () => boolean;
    persistent?: () => boolean;
};

export function BirdCheckout({
    frame,
    account,
    onBusyChange,
    birdVisit,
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
        access.current = {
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
            addFunds(signal) {
                if (!current() || !wallet?.addFunds) throw Error("funds");
                return wallet.addFunds(signal);
            },
        };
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
        />,
        document.body
    );
}

// The allowance ledger deducts previously converted ETH only once. A
// purchase still has a price, even when all of it is already covered.
function estimatedTotal(q: Review) {
    const wei = q.bird.sighting.fee + q.bird.gas;
    if (!q.funding) return dollars(wei, q.rate);
    const existing = wei - q.funding.output;
    return q.debit + (existing > 0n ? dollars(existing, q.rate) : 0n);
}

const checking = "Getting total…";

export function ObservationPanel({
    request,
    access,
    signedIn,
    account,
}: {
    request: Request;
    access: Access;
    signedIn: boolean;
    account?: string;
}) {
    const { s, finish, leave } = request;
    const [details, showDetails] = useState(false);
    const inline = !!leave && !details;
    const dialog = useRef<HTMLDialogElement>(null);
    const job = useRef<AbortController>();
    const [busy, setBusy] = useState("");
    const [status, message] = useState("");
    const [funds, needsFunds] = useState(false);
    const [enabled, toggle] = useState(false);
    const [cap, select] = useState(3_000_000n);
    const [draft, edit] = useState<string>();
    const [review, show] = useState<Review>();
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
    const provider = (!!busy && (!inline || busy !== checking)) || !signedIn;
    useLayoutEffect(() => {
        const el = dialog.current;
        if (inline)
            el.querySelector("[data-observe]")?.setAttribute("autofocus", "");
        if (provider) el.show();
        else el.showModal();
        return () => el.close();
    }, [provider, inline]);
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
    const expired = !!review && (review.expires <= now() || !session);
    const fund = review?.funding;
    const selecting = !!limit || enabled;
    const pricing = busy === checking;
    const locked = !!busy && !pricing;
    const reset = () => {
        show(undefined);
        selection.current++;
        message("");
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
        message("");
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
                        ? "Check this transaction before trying again."
                        : Object.hasOwn(issues, e?.message)
                        ? issues[e.message]
                        : "Couldn’t verify the quote or wallet. The bird may have moved. Try again shortly."
                );
                needsFunds(e?.message === "funds");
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
        message("Still pending. Check the receipt before retrying.");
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
            const q = await client.review(
                s,
                client.limit()?.cap ?? cap,
                signal
            );
            if (!signal.aborted && version === selection.current) show(q);
        });
    }

    // A slider drag should request one new quote and never retain the old
    // price. No wallet is connected just by looking at a bird.
    const needsQuote =
        signedIn &&
        selecting &&
        draft === undefined &&
        !review &&
        !record &&
        !busy &&
        !status;
    useEffect(() => {
        if (!needsQuote) return;
        const timer = setTimeout(prepare, inline ? 0 : 400);
        return () => clearTimeout(timer);
    }, [needsQuote, cap, s, access, inline]);

    function submit() {
        if (
            (inline && (!limit || !access.inlineReady?.())) ||
            !session ||
            !review ||
            expired ||
            !selecting ||
            draft !== undefined ||
            review.cap !== (limit?.cap ?? cap)
        )
            return;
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
            ? "Swap unsuccessful"
            : "Transaction reverted"
        : shown.name;
    const tx =
        record?.step === "legacy"
            ? record.record.receipt.transaction
            : record?.step === "observation"
            ? record.record.transaction
            : undefined;
    const action = pending
        ? "Check receipt"
        : topped
        ? "Review again"
        : record
        ? "Done"
        : expired
        ? "Refresh total"
        : review
        ? "Pay & observe · $" + balanceText(estimatedTotal(review))
        : funds
        ? "Add funds"
        : status
        ? "Try again"
        : !selecting
        ? "Set spending limit"
        : draft !== undefined
        ? "Choose amount"
        : checking;
    const runAction = () => {
        if (pending)
            return run("Checking receipt…", (signal) =>
                poll(session, signal, 1)
            );
        if (topped || expired) {
            if (!selecting) {
                reset();
                toggle(true);
                return;
            }
            return prepare();
        }
        if (record) return close();
        if (review) return submit();
        if (!selecting && !status) {
            toggle(true);
            return;
        }
        if (funds)
            return run("Adding funds…", async (signal) => {
                await access.addFunds(signal);
                balanceChanged();
            });
        prepare();
    };
    if (inline) {
        const ready =
            review && !expired && !!limit && !busy && !status && !record;
        const issue = !!status || (!busy && (!!record || !limit));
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
                        <CheckoutProfile
                            account={account}
                            item={
                                !confirmed && items.birds[shown.bird]
                                    ? {
                                          name:
                                              shown.name + " · " + shown.place,
                                          image:
                                              "/" +
                                              items.birds[shown.bird].image,
                                      }
                                    : undefined
                            }
                        />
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
                            <h2>{title}</h2>
                            <p>
                                {record ? shown.name + " · " : ""}
                                {shown.place}
                            </p>
                        </div>
                        {!signedIn ? (
                            <>
                                <p>
                                    Sign in to Oncyber to review an observation
                                    on Ethereum.
                                </p>
                                <CommerceSignIn />
                            </>
                        ) : record ? (
                            <>
                                <p>
                                    {pending
                                        ? "Waiting for confirmation."
                                        : topped
                                        ? busy
                                            ? "Checking the bird…"
                                            : "Your ETH is in your wallet. No observation was recorded."
                                        : record.record.status === "refund"
                                        ? "Relay reported a refund. Check activity to confirm the credit."
                                        : record.step === "funding"
                                        ? "Privy didn’t confirm delivery. Check your wallet before trying again."
                                        : record.record.status === "failed"
                                        ? "Ethereum reverted the transaction. Gas may still have been spent."
                                        : "Saved to your game wallet."}
                                </p>
                                {record.step === "funding" && (
                                    <div className="breakdown">
                                        {record.record.delivered && (
                                            <p>
                                                Received{" "}
                                                <bdi>
                                                    {eth(
                                                        record.record.delivered
                                                    )}
                                                </bdi>
                                            </p>
                                        )}
                                        <details>
                                            <summary>
                                                Privy swap reference
                                            </summary>
                                            <code>
                                                {
                                                    record.record.receipt
                                                        .reference
                                                }
                                            </code>
                                        </details>
                                    </div>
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
                                {!limit &&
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
                                <details className="bird-details">
                                    <summary className="line">
                                        Advanced
                                        <span className="suffix">
                                            <Icon name="chevron" size={16} />
                                        </span>
                                    </summary>
                                    <div className="breakdown">
                                        <p>
                                            Bird #{s.bird}
                                            <bdi>Sanctuary {s.sanctuary}</bdi>
                                        </p>
                                        <p>
                                            Observation<bdi>{eth(s.fee)}</bdi>
                                        </p>
                                        {review && (
                                            <>
                                                <p>
                                                    Max network fee
                                                    <bdi>
                                                        {eth(review.bird.gas)}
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
                                                <p>
                                                    Against limit
                                                    <bdi>
                                                        {budgetText(
                                                            review.total
                                                        )}
                                                    </bdi>
                                                </p>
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
                                                <code>{review.bird.owner}</code>
                                            </>
                                        )}
                                        <p>Birds contract · Ethereum</p>
                                        <code>{OBSERVATIONS}</code>
                                        <p>
                                            One ERC-1155 goes to your wallet.
                                            Network fees can change and may
                                            apply if the observation fails.
                                        </p>
                                        {limit && (
                                            <div className="limit">
                                                <p>
                                                    $
                                                    {balanceText(
                                                        limit.remaining
                                                    )}{" "}
                                                    of {budgetText(limit.cap)}{" "}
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
                                                    onClick={() => {
                                                        session.clear();
                                                        toggle(false);
                                                        reset();
                                                    }}
                                                >
                                                    Remove limit
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </details>
                            </>
                        )}
                        {status && <p role="alert">{status}</p>}
                    </div>
                </div>
                {signedIn && (
                    <footer>
                        {fund && !expired && (
                            <p className="swap-note">
                                If the bird moves after the swap, you keep the
                                ETH.
                            </p>
                        )}
                        <div className="actions">
                            <ActionButton
                                $variant="white"
                                disabled={
                                    !!busy || needsQuote || draft !== undefined
                                }
                                onClick={(e) => {
                                    if (e.detail < 2) runAction();
                                }}
                            >
                                {busy || action}
                            </ActionButton>
                        </div>
                        <small className="support">
                            {!record && <ChainMark name="ethereum" size={18} />}
                            {review && !expired
                                ? (fund ? "OUSD → ETH" : "From wallet ETH") +
                                  " · Est. total includes fees"
                                : record
                                ? "Birds.app"
                                : "Real funds · Ethereum"}
                        </small>
                    </footer>
                )}
            </aside>
        </Sheet>
    );
}
