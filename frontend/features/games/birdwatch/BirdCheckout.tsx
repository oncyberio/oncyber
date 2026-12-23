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
import items from "../commerce/checkoutItems.json";
import { AutoPay } from "../commerce/mainnet/AutoPay";
import { Sheet } from "../commerce/mainnet/checkoutStyle";
import { balanceText, budgetText } from "../commerce/mainnet/display";
import { amount } from "../commerce/mainnet/terms";
import { previewIssues } from "../commerce/mainnet/previewIssues";
import type { EmbeddedTempo } from "../commerce/mainnet/embedded";
import type { MainnetVisit } from "../commerce/mainnet/visit";
import { balanceChanged } from "../commerce/accountWallet";
import { watchBirds } from "./host";
import { OBSERVATIONS, type Sighting } from "./birds";
import {
    birdSession,
    samePair,
    type BirdSession,
    type Receipt,
    type Review,
} from "./session";

type Request = { s: Sighting; finish: (confirmed: boolean) => void };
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
    funds: "Add OUSD to your game wallet before funding Ethereum.",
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
            session?.clear();
            session = undefined;
            lifetime?.abort();
            if (!birdVisit) old?.dispose();
        }
        const current = () =>
            !birdVisit || park?.current(wallet) ? session : undefined;
        access.current = {
            current,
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
                session = birdSession(verified, balance, live, account);
                return session;
            },
            addFunds(signal) {
                if (!current() || !wallet?.addFunds) throw Error("funds");
                return wallet.addFunds(signal);
            },
        };
        const stop = watchBirds(
            source,
            true,
            (s, finish) => {
                if (birdVisit) {
                    park = birdVisit.current?.openBirdReview();
                    if (!park) throw Error("busy");
                }
                const was = source.inert;
                source.inert = true;
                onBusyChange(true);
                document.exitPointerLock?.();
                setRequest({ s, finish });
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
            },
            !!birdVisit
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
        />,
        document.body
    );
}

export function ObservationPanel({
    request,
    access,
    signedIn,
}: {
    request: Request;
    access: Access;
    signedIn: boolean;
}) {
    const { s, finish } = request;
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
    // Only the verified token ID selects a portrait, never a game-supplied URL.
    const shown = record?.step === "observation" ? record.record.sighting : s;
    const portrait = items.birds[shown.bird]?.image;
    const [accepted, accept] = useState<Review>();
    const [, tick] = useState(0);
    useEffect(() => {
        const timer = setInterval(() => tick((n) => n + 1), 1000);
        return () => {
            clearInterval(timer);
            job.current?.abort();
        };
    }, []);
    const provider = !!busy || !signedIn;
    useLayoutEffect(() => {
        const el = dialog.current;
        if (provider) el.show();
        else el.showModal();
        return () => el.close();
    }, [provider]);
    const session = access.current();
    const limit = session?.limit();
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
    const expired = !!review && (review.expires <= now() || !session);
    const fund = review?.funding;
    const reset = () => {
        show(undefined);
        accept(undefined);
        message("");
        display(undefined);
        needsFunds(false);
    };
    function run(label: string, work: (signal: AbortSignal) => Promise<void>) {
        if (job.current) return;
        const task = (job.current = new AbortController());
        const timer = setTimeout(() => task.abort(), 100000);
        setBusy(label);
        message("");
        needsFunds(false);
        void work(task.signal)
            .catch((e) => {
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
        attempts: number
    ) {
        for (let i = 0; i < attempts && !signal.aborted; i++) {
            if (i) await new Promise<void>((r) => setTimeout(r, 5000));
            if (signal.aborted) return;
            const receipt = await client.check(signal);
            if (signal.aborted) return;
            display(receipt);
            if (receipt.record.status !== "pending") {
                balanceChanged();
                return;
            }
        }
    }
    function prepare() {
        run("Checking costs…", async (signal) => {
            reset();
            const client = await access.connect();
            if (signal.aborted) return;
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
            if (!signal.aborted) show(q);
        });
    }
    function submit() {
        if (accepted !== review || !session || !review || expired) return;
        run(
            fund ? "Funding Ethereum…" : "Recording sighting…",
            async (signal) => {
                const result = await session.sign(review, signal);
                if (signal.aborted) return;
                show(undefined);
                accept(undefined);
                display(result);
                setBusy("Checking receipt…");
                await poll(session, signal, 7);
            }
        );
    }
    const title = record
        ? pending
            ? "Awaiting confirmation"
            : topped
            ? "Ethereum funded"
            : record.record.status === "confirmed"
            ? "Observation recorded"
            : record.record.status === "refund"
            ? "Refund reported"
            : record.step === "funding"
            ? "Swap unsuccessful"
            : "Transaction reverted"
        : review
        ? expired
            ? "Review again"
            : fund
            ? "Fund Ethereum"
            : "Record observation"
        : "Observe onchain";
    const tx =
        record?.step === "legacy"
            ? record.record.receipt.transaction
            : record?.step === "observation"
            ? record.record.transaction
            : undefined;
    const action = pending
        ? "Check receipt"
        : topped
        ? "Review observation"
        : record
        ? "Done"
        : expired
        ? "Refresh review"
        : review
        ? fund
            ? "Fund with " + amount(fund.units)
            : "Pay & observe"
        : funds
        ? "Add funds"
        : "Review costs";
    const runAction = () => {
        if (pending)
            return run("Checking receipt…", (signal) =>
                poll(session, signal, 1)
            );
        if (topped || expired) return prepare();
        if (record) return close();
        if (review) return submit();
        if (funds)
            return run("Adding funds…", async (signal) => {
                await access.addFunds(signal);
                balanceChanged();
            });
        prepare();
    };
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
                    <span>Birds.app</span>
                    <button type="button" aria-label="Close" onClick={close}>
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="scroll">
                    <div className="content">
                        <div className="hero">
                            {portrait && (
                                <img
                                    className="bird-portrait"
                                    src={"/" + portrait}
                                    width="112"
                                    height="112"
                                    alt={shown.name + " · Bird #" + shown.bird}
                                />
                            )}
                            <h2>{title}</h2>
                            <p>
                                {shown.name} · {shown.place}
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
                                        ? "You can close this view. The next observation will check the saved transaction first."
                                        : topped
                                        ? "The ETH is in your game wallet. Check that the same bird is still here before paying Birds."
                                        : record.record.status === "refund"
                                        ? "Relay reported a refund. Check activity to confirm the credit."
                                        : record.step === "funding"
                                        ? "Privy didn’t confirm delivery. Check your wallet before trying again."
                                        : record.record.status === "failed"
                                        ? "Ethereum reverted the transaction. Gas may still have been spent."
                                        : "Verified the observation and ERC-1155 mint to your game wallet."}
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
                        ) : review ? (
                            <>
                                <div className="destination">
                                    <p>
                                        <Icon name="wallet" size={16} /> Your
                                        game wallet
                                    </p>
                                    <code dir="ltr">{review.bird.owner}</code>
                                </div>
                                <div className="breakdown">
                                    <p>
                                        Tempo balance{" "}
                                        <bdi>
                                            {balanceText(review.balance)} OUSD
                                        </bdi>
                                    </p>
                                    {fund ? (
                                        <>
                                            <p>
                                                Swap with Privy{" "}
                                                <bdi>{amount(fund.units)}</bdi>
                                            </p>
                                            <p>
                                                Expected on Ethereum{" "}
                                                <bdi>{eth(fund.estimated)}</bdi>
                                            </p>
                                            <p>
                                                Estimated total{" "}
                                                <bdi>
                                                    {amount(review.debit)}
                                                </bdi>
                                            </p>
                                        </>
                                    ) : (
                                        <>
                                            <p>
                                                Observation total{" "}
                                                <bdi>
                                                    Up to{" "}
                                                    {eth(
                                                        s.fee + review.bird.gas
                                                    )}
                                                </bdi>
                                            </p>
                                        </>
                                    )}
                                    {(!fund || review.total > review.debit) && (
                                        <p>
                                            {fund
                                                ? "Including existing ETH"
                                                : "Against your limit"}{" "}
                                            <bdi>
                                                {budgetText(review.total)}
                                            </bdi>
                                        </p>
                                    )}
                                </div>
                                <p>
                                    {fund
                                        ? "Privy converts this amount of OUSD into ETH in your wallet. Fees and the ETH received can vary. You’ll review the observation separately. If the bird moves, the ETH stays yours."
                                        : "This records one sighting and mints an ERC-1155 to your game wallet. A late change can still cost a network fee."}
                                </p>
                                {!fund && (
                                    <details>
                                        <summary>
                                            Birds contract · Ethereum
                                        </summary>
                                        <code>{OBSERVATIONS}</code>
                                    </details>
                                )}
                                {!expired && (
                                    <label className="confirm-address">
                                        <input
                                            type="checkbox"
                                            checked={accepted === review}
                                            disabled={!!busy}
                                            onChange={(e) =>
                                                accept(
                                                    e.currentTarget.checked
                                                        ? review
                                                        : undefined
                                                )
                                            }
                                        />
                                        <Icon name="check" size={14} />
                                        {limit
                                            ? fund
                                                ? "I checked the funding amount"
                                                : "I checked the bird and cost"
                                            : "Allow up to " +
                                              budgetText(review.cap) +
                                              " for 15 minutes"}
                                    </label>
                                )}
                            </>
                        ) : (
                            <>
                                <div className="breakdown">
                                    <p>
                                        Bird #{s.bird}
                                        <bdi>Sanctuary {s.sanctuary}</bdi>
                                    </p>
                                    <p>
                                        Observation <bdi>{eth(s.fee)}</bdi>
                                    </p>
                                </div>
                                {!limit && (
                                    <AutoPay
                                        birdwatch
                                        enabled={enabled}
                                        disabled={!!busy}
                                        cap={cap}
                                        remembered={false}
                                        onToggle={(on) => {
                                            toggle(on);
                                            edit(undefined);
                                        }}
                                        onCap={(v) => {
                                            edit(undefined);
                                            select(v);
                                        }}
                                        draft={draft}
                                        onDraft={edit}
                                        review
                                    />
                                )}
                            </>
                        )}
                        {limit && (
                            <div className="limit">
                                <p>
                                    {budgetText(limit.remaining)} of{" "}
                                    {budgetText(limit.cap)} left ·{" "}
                                    {Math.max(
                                        1,
                                        Math.ceil((limit.expires - now()) / 60)
                                    )}{" "}
                                    min
                                </p>
                                <button
                                    type="button"
                                    className="link"
                                    disabled={!!busy || pending}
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
                        {status && <p role="alert">{status}</p>}
                    </div>
                </div>
                {signedIn && (
                    <footer>
                        <div className="actions">
                            <ActionButton
                                $variant="white"
                                disabled={
                                    !!busy ||
                                    (!review &&
                                        !record &&
                                        !limit &&
                                        (!enabled || draft !== undefined)) ||
                                    (!!review &&
                                        !expired &&
                                        accepted !== review)
                                }
                                onClick={(e) => {
                                    if (e.detail < 2) runAction();
                                }}
                            >
                                {busy || action}
                            </ActionButton>
                        </div>
                        <small className="support">
                            {review && !expired
                                ? "Review valid for " +
                                  Math.max(0, review.expires - now()) +
                                  "s"
                                : "Ethereum mainnet · Real funds"}
                        </small>
                    </footer>
                )}
            </aside>
        </Sheet>
    );
}
