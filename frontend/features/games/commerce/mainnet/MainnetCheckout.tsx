import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { baseTokens as base } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "../../interface/gameControls";
import { balanceChanged, registerCounter } from "../accountWallet";
import { connectFrame, foreground, type Offer } from "../social/bridge";
import { balanceText, cents, drinks } from "./display";
import { walletView } from "./WalletView";
import { useFundingBalance } from "./useFundingBalance";
import { screeningEnabled } from "./screen";
import {
    FundingChoices,
    fundingAmount,
    savedFundingAmount,
    rememberFundingAmount,
} from "./FundingChoices";
import { CheckoutBrand } from "./CheckoutBrand";
import { Sheet, paidHold } from "./checkoutStyle";
import { walletActivity, type WalletActivity } from "./WalletActivity";
import {
    address,
    amount,
    CAP,
    MAX_DRINK_FEE,
    catalog,
    RECIPIENT,
    ORIGIN,
    PRICE,
} from "./terms";
import {
    hostedAccount,
    mainnetVisit,
    type State,
    type MainnetVisit,
} from "./visit";

// Refresh expiry and recovery controls even when the wallet stays open
// untouched. Recheck after a mobile browser suspends and resumes timers.
function useDeadline(time?: number) {
    const [, rerender] = useState(0);
    const passed = !!time && Date.now() >= time;
    useEffect(() => {
        if (!time || passed) return;
        const check = () => rerender((value) => value + 1);
        const timer = setTimeout(check, Math.max(0, time - Date.now()) + 1);
        document.addEventListener("visibilitychange", check);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", check);
        };
    }, [time, passed]);
    return passed;
}

function Address({
    address,
    deposit = false,
    expanded = false,
}: {
    address: string;
    deposit?: boolean;
    expanded?: boolean;
}) {
    const [copy, setCopy] = useState<"ready" | "copied" | "manual">("ready");
    useEffect(() => {
        if (copy !== "copied") return;
        const timer = setTimeout(() => setCopy("ready"), 2400);
        return () => clearTimeout(timer);
    }, [copy]);
    const label = deposit ? "Your Tempo address" : "Pay to";
    return (
        <details open={expanded || undefined}>
            <summary className="line">
                <span>{label}</span>
                <span className="suffix">
                    <bdi>
                        {address.slice(0, 6)}…{address.slice(-4)}
                    </bdi>
                    <Icon name="chevron" size={16} />
                </span>
            </summary>
            <div className="expanded">
                <code dir="ltr">{address}</code>
                {deposit && (
                    <>
                        <p>Only send OUSD on Tempo to this address.</p>
                        <button
                            className="link"
                            type="button"
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(
                                        address
                                    );
                                    setCopy("copied");
                                } catch {
                                    setCopy("manual");
                                }
                            }}
                        >
                            <Icon
                                name={copy === "copied" ? "check" : "copy"}
                                size={16}
                            />
                            <span aria-live="polite">
                                {copy === "copied"
                                    ? "Address copied"
                                    : "Copy address"}
                            </span>
                        </button>
                        {copy === "manual" && (
                            <p role="status">
                                Select the address above to copy it manually.
                            </p>
                        )}
                    </>
                )}
            </div>
        </details>
    );
}

function WalletLinks({ receipt }: { receipt?: string }) {
    return (
        <div className="links">
            {receipt && (
                <a
                    href={"https://explore.tempo.xyz/tx/" + receipt}
                    rel="noopener noreferrer"
                    target="_blank"
                >
                    View transaction <Icon name="arrow" size={15} />
                </a>
            )}
            <a
                href="https://wallet.tempo.xyz"
                rel="noopener noreferrer"
                target="_blank"
            >
                Open Tempo Wallet <Icon name="arrow" size={15} />
            </a>
        </div>
    );
}

function Budget({
    view,
    visit,
    locked,
}: {
    view: State;
    visit: MainnetVisit;
    locked: boolean;
}) {
    const { grant, paused } = view;
    const end = new Date(grant.expires * 1000);
    const until = end.toLocaleString(undefined, {
        ...(grant.remembered
            ? ({ month: "short", day: "numeric" } as const)
            : {}),
        hour: "numeric",
        minute: "2-digit",
    });
    return (
        <div className="limit">
            <label className="auto">
                <span>Auto-pay in Luna Luna</span>
                <input
                    type="checkbox"
                    aria-label="Auto-pay in Luna Luna"
                    aria-describedby="budget-left"
                    checked={!paused}
                    disabled={locked}
                    onChange={(e) => visit.pause(!e.target.checked)}
                />
            </label>
            <div className="meter" aria-hidden="true">
                <span
                    style={{
                        width:
                            (Number(grant.remaining) / Number(CAP)) * 100 + "%",
                    }}
                />
            </div>
            <p id="budget-left">
                {paused && "Paused · "}
                {cents(grant.remaining)} of 10¢ left
                {drinks(grant.remaining) &&
                    " · " + drinks(grant.remaining) + " with fees"}
                <br />
                {grant.remembered
                    ? "On this browser until "
                    : "Until you leave or "}
                <time dateTime={end.toISOString()}>{until}</time>.
            </p>
            <button
                className="link"
                disabled={locked}
                onClick={() => void visit.revoke()}
            >
                Remove allowance
            </button>
        </div>
    );
}

type SheetProps = {
    view: State;
    visit: MainnetVisit;
    closing?: boolean;
    paid?: boolean;
    payer?: string;
};

// Use only the checkout site's signed-in profile. A Google UID is private.
function payerLabel(account: string, username?: string) {
    const id = account.toLowerCase();
    if (address(account)) return `${account.slice(0, 6)}…${account.slice(-4)}`;
    const name = username?.trim().replace(/^@/, "");
    return name && /^[\w.-]{1,32}$/.test(name) && name.toLowerCase() !== id
        ? `@${name}`
        : "Google account";
}

export function CheckoutSheet({
    view,
    visit,
    closing,
    paid,
    payer,
}: SheetProps) {
    const [allow, setAllow] = useState(false);
    const [returned, setReturned] = useState(false);
    const ref = useRef<HTMLDialogElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const { buying, busy, grant, owner, receipt, ready, checking, balance } =
        view;
    const pending = !!busy && !paid;
    const locked = !!busy || !ready || closing;
    const funding = !!(view.funding && owner && !returned && !checking);
    const increase = useFundingBalance(funding && !closing, view, visit);
    const canDeposit =
        funding && !increase && !view.embedded && view.deposit !== "received";
    const [fundingValue, setFundingValue] = useState(() =>
        savedFundingAmount(view.account)
    );
    const submitted = useRef<string>();
    useEffect(() => {
        if (increase && submitted.current)
            rememberFundingAmount(view.account, submitted.current);
        if (!funding || increase) submitted.current = undefined;
    }, [funding, increase, view.account]);
    const buyer = buying && !funding;
    const manage = !funding && !buying;
    const openGameWallet = view.embeddedAvailable && !owner && !grant;
    const walletIssue = openGameWallet && !checking && view.walletIssue;
    const gameWallet = openGameWallet || view.embedded;
    const visitLimit = view.embedded && view.visitAllowanceAvailable;
    const privyFunding = view.embedded && view.embeddedFunding;
    const lowBalance =
        view.embedded && balance !== undefined && balance <= PRICE;
    const [value, change] = useState("");
    const addFunds = () => {
        setAllow(false);
        setReturned(false);
        if (openGameWallet) void visit.chooseEmbedded(true);
        else if (!view.funding) void visit.connect();
    };
    const { stage, record, quote } = view.personal || {};
    const deadlinePassed = useDeadline(
        stage === "review" && quote
            ? quote.expires * 1000
            : stage === "activity" && record && record.status !== "verified"
            ? record.started + 120000
            : undefined
    );
    const walletHome = manage && !stage && !!(owner || openGameWallet);
    const wallet = manage
        ? walletView({
              view,
              visit,
              locked,
              value,
              change,
              fund: addFunds,
              deadlinePassed,
          })
        : undefined;
    // Bind confirmation to one review. A double tap on "Review" must
    // never turn on automatic transfers or send to a newly linked address.
    const review =
        wallet?.stage === "consent" ||
        (wallet?.stage === "review" &&
            !deadlinePassed &&
            (view.embedded || view.personal.caution))
            ? view.personal
            : undefined;
    const [approved, approve] = useState<State["personal"]>();
    useEffect(() => {
        approve(undefined);
    }, [review]);
    const back = () => {
        if (funding) setReturned(true);
        if (stage !== "review" && stage !== "consent") change("");
        visit.back();
    };
    const title = funding
        ? increase
            ? "Balance updated"
            : "Add funds"
        : buyer
        ? catalog.lemonade.name
        : wallet.title;
    const sub = buyer
        ? "Luna Luna 1987"
        : funding
        ? increase
            ? "+" + amount(increase) + " received"
            : privyFunding
            ? "Use Privy or send OUSD on Tempo."
            : view.embedded
            ? "Receive OUSD on Tempo mainnet."
            : buying && canDeposit && fundingValue === "0.10"
            ? "10¢ covers " + drinks(CAP) + " with auto-pay fees."
            : "Choose a network and token in Tempo."
        : wallet.sub;
    // Privy's prompts mount outside the dialog. Release the browser's
    // top layer before paint, keeping this same sheet above the game.
    const providerOpen =
        !!view.connectingEmbedded || !!(view.embedded && pending);
    useLayoutEffect(() => {
        const el = ref.current;
        // Native dialog focus must not jump to Close during a handoff.
        heading.current?.setAttribute("autofocus", "");
        if (providerOpen) el.show();
        else el.showModal();
        return () => el.close();
    }, [providerOpen]);
    const activity = manage && stage === "activity" && record;
    const confirmed = activity && record.status === "verified";
    const screen = walletHome ? "wallet" : activity ? "activity" : title;
    useLayoutEffect(() => {
        if (!providerOpen) heading.current?.focus({ preventScroll: true });
    }, [screen, providerOpen]);
    useLayoutEffect(() => {
        ref.current?.querySelector(".scroll")?.scrollTo?.(0, 0);
    }, [screen]);
    // An invitation to enable auto-pay belongs to this review only.
    // Never leave a checked, disabled switch after a failed attempt.
    const canOfferLimit =
        !gameWallet || (visitLimit && balance != null && !lowBalance);
    useEffect(() => {
        if (
            gameWallet &&
            !busy &&
            (!canOfferLimit ||
                grant ||
                !view.allowanceCheck ||
                view.allowanceCheck === "block")
        )
            setAllow(false);
    }, [gameWallet, busy, canOfferLimit, grant, view.allowanceCheck]);
    const autoPay =
        allow && !checking && canOfferLimit && !view.restoreProblem && !grant;
    const limitBlocked =
        autoPay &&
        !grant &&
        buyer &&
        (((screeningEnabled || visitLimit) && !view.allowanceCheck) ||
            view.allowanceCheck === "block");
    const action = !ready
        ? { label: "Retry connection", run: visit.init }
        : walletIssue
        ? { label: buyer ? "Back to game" : "Done", run: visit.close }
        : funding
        ? increase
            ? {
                  label: buying ? "Back to checkout" : "Back to wallet",
                  run: back,
              }
            : privyFunding && view.deposit !== "received"
            ? { label: "Add funds with Privy", run: visit.addEmbeddedFunds }
            : view.embedded || view.deposit === "received"
            ? { label: "Check balance", run: visit.refresh }
            : {
                  label: "Deposit OUSD",
                  run: () => {
                      if (!fundingAmount(fundingValue)) return;
                      submitted.current = fundingValue;
                      void visit.fund(fundingValue);
                  },
              }
        : buyer && !checking && openGameWallet
        ? { label: "Continue", run: () => visit.chooseEmbedded() }
        : buyer && !checking && lowBalance
        ? { label: "Add funds", run: addFunds }
        : buyer
        ? {
              label:
                  autoPay && visitLimit
                      ? "Pay 2¢ & set 10¢ limit"
                      : "Pay " + cents(PRICE),
              run: () => visit.confirm(autoPay && !grant),
          }
        : wallet.action;
    const label = paid
        ? "Paid 2¢"
        : activity && busy && record.status === "pending"
        ? "Verifying transfer…"
        : confirmed && busy
        ? "Updating balance…"
        : busy || action.label;
    const dismiss = () => {
        if (closing) return;
        visit.close();
    };
    return createPortal(
        <Sheet
            ref={ref}
            data-game-overlay="purchase"
            data-closing={closing || undefined}
            data-paid={paid || undefined}
            aria-label={
                funding
                    ? "Add funds"
                    : buying
                    ? "Luna Luna checkout"
                    : gameWallet
                    ? "Game wallet"
                    : "Tempo wallet"
            }
            onCancel={(event) => {
                event.preventDefault();
                if ((funding || wallet?.stage) && !busy && !closing) back();
                else dismiss();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) dismiss();
            }}
        >
            <aside>
                <header>
                    <CheckoutBrand busy={pending} />
                    <button
                        type="button"
                        aria-label="Close"
                        disabled={!!busy || closing}
                        onClick={dismiss}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="scroll">
                    {(funding || wallet?.stage) && (
                        <button
                            className="back link"
                            type="button"
                            disabled={locked}
                            onClick={back}
                        >
                            <Icon name="back" size={18} />
                            Back
                        </button>
                    )}
                    <div className="content" key={screen}>
                        <div className="hero">
                            {buyer && (
                                <img
                                    src="/game-media/lemonade.webp"
                                    alt=""
                                    width="112"
                                    height="112"
                                />
                            )}
                            {((activity && (confirmed || pending)) ||
                                !!increase) && (
                                <span
                                    className="transfer-symbol"
                                    data-progress={
                                        (activity && !confirmed) || undefined
                                    }
                                >
                                    <Icon
                                        name={
                                            confirmed || increase
                                                ? "check"
                                                : "arrow"
                                        }
                                        size={24}
                                    />
                                </span>
                            )}
                            <h2
                                ref={heading}
                                aria-live={
                                    activity || walletHome
                                        ? "polite"
                                        : undefined
                                }
                                tabIndex={-1}
                                className={walletHome ? "balance" : undefined}
                            >
                                {walletHome ? (
                                    <>
                                        {owner && balance != null
                                            ? balanceText(balance)
                                            : "—"}{" "}
                                        <span>OUSD</span>
                                    </>
                                ) : (
                                    title
                                )}
                            </h2>
                            {walletHome && owner ? (
                                <button
                                    type="button"
                                    className="link network"
                                    onClick={visit.refresh}
                                    aria-label="Refresh balance"
                                    disabled={locked}
                                >
                                    {sub} <Icon name="refresh" size={15} />
                                </button>
                            ) : (
                                <p
                                    className={
                                        walletHome ? "link network" : undefined
                                    }
                                >
                                    {sub}
                                </p>
                            )}
                            {buyer && payer && (
                                <small>
                                    Paying as <bdi>{payer}</bdi>
                                </small>
                            )}
                        </div>
                        {buyer && !walletIssue && (
                            <div className="group">
                                <button
                                    type="button"
                                    className="line"
                                    aria-label="Add funds"
                                    disabled={locked || checking}
                                    onClick={addFunds}
                                >
                                    <span>
                                        <Icon name="wallet" size={20} />
                                        {balance !== undefined
                                            ? balanceText(balance) + " OUSD"
                                            : gameWallet
                                            ? "Game wallet"
                                            : "Tempo Wallet"}
                                    </span>
                                    <span className="add">
                                        <Icon name="plus" size={16} />
                                        Add funds
                                    </span>
                                </button>
                                <Address address={RECIPIENT} />
                            </div>
                        )}
                        {wallet?.body}
                        {review && (
                            <label className="confirm-address">
                                <input
                                    type="checkbox"
                                    checked={approved === review}
                                    disabled={locked}
                                    onChange={(event) =>
                                        approve(
                                            event.target.checked
                                                ? review
                                                : undefined
                                        )
                                    }
                                />
                                <Icon name="check" size={14} />
                                {review.stage === "consent"
                                    ? "Allow automatic transfers to this address"
                                    : "I checked the address and network"}
                            </label>
                        )}
                        {canDeposit && (
                            <FundingChoices
                                value={fundingValue}
                                onChange={setFundingValue}
                                disabled={locked}
                            />
                        )}
                        {funding && owner && (
                            <div className="group">
                                <div className="line">
                                    <span>
                                        {balance === undefined
                                            ? "OUSD balance"
                                            : balanceText(balance) + " OUSD"}
                                    </span>
                                    <button
                                        type="button"
                                        aria-label="Refresh balance"
                                        className="link refresh"
                                        disabled={locked}
                                        onClick={visit.refresh}
                                    >
                                        <Icon name="refresh" size={18} />
                                    </button>
                                </div>
                                <Address
                                    key={owner}
                                    address={owner}
                                    deposit
                                    expanded={view.embedded}
                                />
                            </div>
                        )}
                        {funding && !increase && view.deposit && (
                            <p className="deposit-status" role="status">
                                {view.deposit === "received"
                                    ? view.embedded
                                        ? "Funding submitted. Your balance will update when it arrives."
                                        : "Tempo reported a deposit. Check your balance before adding more."
                                    : "Deposits can take a few minutes. Check your balance before adding more."}
                            </p>
                        )}
                        {!checking &&
                            !wallet?.stage &&
                            (!view.embedded || visitLimit) &&
                            !funding &&
                            (grant && !(buyer && allow && busy) ? (
                                <Budget
                                    view={view}
                                    visit={visit}
                                    locked={locked}
                                />
                            ) : view.restoreProblem ? (
                                <div className="limit" role="status">
                                    <p>
                                        Couldn’t check auto-pay. Automatic
                                        purchases are off here.
                                    </p>
                                    {!(manage && openGameWallet) && (
                                        <button
                                            className="link"
                                            disabled={locked}
                                            onClick={visit.init}
                                        >
                                            Check again
                                        </button>
                                    )}
                                    {!openGameWallet && <WalletLinks />}
                                </div>
                            ) : (
                                buyer &&
                                !lowBalance &&
                                !openGameWallet && (
                                    <label
                                        className="auto"
                                        data-visit-limit={
                                            visitLimit || undefined
                                        }
                                    >
                                        <span>Auto-pay in Luna Luna</span>
                                        <input
                                            aria-label="Auto-pay in Luna Luna"
                                            aria-describedby="lemonade-cap"
                                            type="checkbox"
                                            checked={allow}
                                            disabled={locked || !canOfferLimit}
                                            onChange={(event) => {
                                                setAllow(event.target.checked);
                                                if (event.target.checked)
                                                    void visit.checkAllowance();
                                            }}
                                        />
                                        <small id="lemonade-cap">
                                            {visitLimit ? (
                                                <>
                                                    Allow 10¢ total for lemonade
                                                    and fees, including this
                                                    drink. Ends in 15 minutes or
                                                    when you leave this tab.
                                                </>
                                            ) : (
                                                <>
                                                    Allow 10¢ total for lemonade
                                                    and fees, including this
                                                    drink.{" "}
                                                    {view.rememberAvailable
                                                        ? "7 days on this browser. No refills."
                                                        : "Ends in 15 minutes or when you leave."}
                                                </>
                                            )}
                                        </small>
                                    </label>
                                )
                            ))}
                        {buyer && !checking && view.embedded && !visitLimit && (
                            <p>
                                Only this drink. You’ll spend 0.02 OUSD plus a
                                fee of up to 0.005 OUSD.
                            </p>
                        )}
                        {buyer &&
                            autoPay &&
                            view.allowanceCheck === "review" && (
                                <p>
                                    Review the full 10¢ limit. The game can use
                                    it without asking again.
                                </p>
                            )}
                        {buyer && checking && (
                            <div className="limit">
                                <p role="status" id="payment-status">
                                    A previous payment may still settle.{" "}
                                    {(receipt || !gameWallet) && (
                                        <a
                                            className="link"
                                            href={
                                                receipt
                                                    ? "https://explore.tempo.xyz/tx/" +
                                                      receipt
                                                    : "https://wallet.tempo.xyz"
                                            }
                                            rel="noopener noreferrer"
                                            target="_blank"
                                        >
                                            View activity{" "}
                                            <Icon name="arrow" size={15} />
                                        </a>
                                    )}
                                </p>
                                <button
                                    type="button"
                                    className="link"
                                    disabled={locked}
                                    onClick={visit.dismissUnconfirmed}
                                >
                                    I reviewed my activity
                                </button>
                            </div>
                        )}
                        {manage &&
                            !wallet.stage &&
                            receipt &&
                            !view.account &&
                            !gameWallet && <WalletLinks receipt={receipt} />}
                    </div>
                </div>
                <footer>
                    {walletIssue ? (
                        <p role="alert">
                            {walletIssue === "wallet-link"
                                ? "We couldn’t verify this game wallet for your Oncyber account. No funds moved."
                                : "Oncyber hasn’t finished setting up game wallets for this preview."}
                        </p>
                    ) : (
                        view.message && <p role="alert">{view.message}</p>
                    )}
                    <div className="actions">
                        <ActionButton
                            data-main-action
                            aria-describedby={
                                ready && buyer && !pending && !walletIssue
                                    ? checking
                                        ? "payment-status"
                                        : autoPay
                                        ? "lemonade-cap drink-terms"
                                        : grant
                                        ? "budget-left drink-terms"
                                        : "drink-terms"
                                    : undefined
                            }
                            data-pending={!!busy || paid || undefined}
                            aria-live="polite"
                            aria-atomic="true"
                            $variant="white"
                            disabled={
                                !!busy ||
                                closing ||
                                paid ||
                                (ready && buyer && checking) ||
                                limitBlocked ||
                                (canDeposit && !fundingAmount(fundingValue)) ||
                                (!!review && approved !== review) ||
                                (ready && wallet?.action.disabled)
                            }
                            onClick={(event) => {
                                // The primary action stays anchored between steps.
                                // A double click on Back or Review is only one action.
                                if (event.detail < 2) void action.run();
                            }}
                        >
                            <span
                                className="action-label"
                                key={pending ? "pending" : label}
                            >
                                {paid ? (
                                    <Icon
                                        className="tick"
                                        name="check"
                                        size={21}
                                        strokeWidth={2.4}
                                    />
                                ) : busy ? (
                                    <span
                                        className="spinner"
                                        aria-hidden="true"
                                    />
                                ) : ready &&
                                  buyer &&
                                  !checking &&
                                  !walletIssue ? (
                                    <img
                                        src="/icons/lock.svg"
                                        alt=""
                                        width="17"
                                        height="17"
                                    />
                                ) : null}
                                {pending ? (
                                    <span key={label}>{label}</span>
                                ) : (
                                    label
                                )}
                                {!busy && !paid && canDeposit && (
                                    <Icon name="arrow" size={17} />
                                )}
                            </span>
                        </ActionButton>
                        {walletHome && owner && (
                            <ActionButton
                                disabled={locked}
                                onClick={() => {
                                    change("");
                                    visit.personal.start();
                                }}
                            >
                                Cash out
                            </ActionButton>
                        )}
                    </div>
                    <div className="support">
                        {pending ? (
                            <button
                                className="link"
                                type="button"
                                disabled={closing}
                                onClick={visit.stop}
                            >
                                Stop waiting
                            </button>
                        ) : walletIssue ? null : buyer ? (
                            <small id="drink-terms">
                                {amount(PRICE)}
                                {autoPay ||
                                visitLimit ||
                                (grant && !view.paused)
                                    ? " + " + cents(MAX_DRINK_FEE) + " max fee"
                                    : view.embedded
                                    ? " + fee"
                                    : ""}{" "}
                                · Tempo mainnet
                            </small>
                        ) : funding ? (
                            view.embedded ? (
                                <small>OUSD on Tempo only</small>
                            ) : (
                                <WalletLinks />
                            )
                        ) : wallet?.stage === "review" ||
                          wallet?.stage === "consent" ? (
                            <small>
                                {deadlinePassed ? (
                                    "No funds sent"
                                ) : (
                                    <>
                                        {view.personal.screened
                                            ? "AI review · "
                                            : ""}
                                        Verified destination · Tempo
                                    </>
                                )}
                            </small>
                        ) : manage && !wallet?.stage ? (
                            <button
                                className="link"
                                type="button"
                                disabled={closing}
                                onClick={dismiss}
                            >
                                Done
                            </button>
                        ) : null}
                    </div>
                </footer>
            </aside>
        </Sheet>,
        document.body
    );
}
export function MainnetCheckout({
    account,
    frame,
    hostedOffer,
    hostedUsername,
    onActivity,
    onBusyChange,
    onClose,
}: {
    account?: string;
    frame?: RefObject<HTMLIFrameElement>;
    hostedOffer?: Offer;
    hostedUsername?: string;
    onActivity?: (activity?: WalletActivity) => void;
    onBusyChange?: (busy: boolean) => void;
    onClose?: () => void;
}) {
    const [view, set] = useState<State>({ open: false });
    // Keep only the presentation alive through the exit. Receipt verification
    // and fulfillment in the game never wait for a CSS animation.
    const [sheet, setSheet] = useState<State>();
    const session = useRef(0);
    const visible = !!sheet;
    const closing = visible && !view.open;
    const paid = closing && !!view.purchase;
    const ref = useRef<MainnetVisit>();
    const close = useRef(onClose);
    close.current = onClose;
    // The visit clears its balance when a purchase settles. A transaction
    // hash alone can still be awaiting verification.
    const walletUpdate =
        view.balance ??
        (view.needsReview || view.checking ? undefined : view.receipt);
    useEffect(() => {
        if (
            account &&
            view.account === account &&
            view.embedded &&
            walletUpdate !== undefined
        )
            balanceChanged();
    }, [account, view.account, view.embedded, walletUpdate]);
    useEffect(() => {
        const embedded =
            !!account && process.env.NEXT_PUBLIC_GAME_TEMPO_EMBEDDED === "1";
        const trusted = location.origin === ORIGIN && window === window.top;
        if (
            hostedOffer &&
            (!trusted || frame || !embedded || !hostedAccount(account))
        ) {
            const reject = setTimeout(() => {
                hostedOffer.finish({ ok: false, reason: "unavailable" });
                close.current?.();
            }, 0);
            return () => clearTimeout(reject);
        }
        if (!trusted) {
            close.current?.();
            return;
        }
        // Never carry the last account’s review or wallet into a new visit.
        setSheet(undefined);
        set({ open: false });
        let open = false;
        const visit = mainnetVisit(
            async () =>
                (
                    await import("@features/games/commerce/mainnet/sdk")
                ).openTempo(),
            foreground,
            (value) => {
                if (value.open && !open) session.current++;
                open = value.open;
                if (open) setSheet(value);
                set(value);
            },
            {
                gameVisit: !!frame,
                hostedOffer,
                autoPayFocused: () => {
                    const game = frame?.current;
                    return (
                        !!game?.isConnected &&
                        document.hasFocus() &&
                        document.activeElement === game &&
                        !game.hasAttribute("inert")
                    );
                },
                account,
                connectEmbedded: embedded
                    ? async (signal, disconnected) => {
                          const { connectEmbedded } = await import(
                              "@features/games/commerce/moments/sepolia/EmbeddedTempo"
                          );
                          return connectEmbedded(account, signal, disconnected);
                      }
                    : undefined,
            }
        );
        ref.current = visit;
        if (hostedOffer) {
            // Wait through React's development mount/cleanup cycle. Focus
            // events must neither cancel the popup nor restore a saved grant.
            const start = setTimeout(() => visit.suggest(hostedOffer), 0);
            return () => {
                clearTimeout(start);
                ref.current = undefined;
                visit.dispose();
            };
        }
        const unlink =
            frame && account
                ? registerCounter(account, visit.manage)
                : undefined;
        // The frame may already be loaded. Coalesce the initial mount and
        // its load event so we only read the on-chain key policy once.
        let initial: ReturnType<typeof setTimeout>;
        const resume = () => {
            clearTimeout(initial);
            void visit.resume();
        };
        const cleanup = frame?.current
            ? connectFrame(
                  frame.current,
                  catalog,
                  visit.suggest,
                  visit.cancel,
                  () => {
                      visit.reset();
                      resume();
                  }
              )
            : undefined;
        const visibility = () =>
            document.hidden ? visit.invalidateAuto() : resume();
        window.addEventListener("blur", visit.invalidateAuto);
        window.addEventListener("pagehide", visit.leavePage);
        window.addEventListener("storage", visit.resume);
        window.addEventListener("focus", resume);
        document.addEventListener("visibilitychange", visibility);
        if (!frame) visit.manage();
        else if (account) initial = setTimeout(resume, base.motion.standard);
        return () => {
            clearTimeout(initial);
            window.removeEventListener("blur", visit.invalidateAuto);
            window.removeEventListener("pagehide", visit.leavePage);
            window.removeEventListener("storage", visit.resume);
            window.removeEventListener("focus", resume);
            document.removeEventListener("visibilitychange", visibility);
            ref.current = undefined;
            visit.dispose();
            unlink?.();
            cleanup?.();
        };
    }, [frame, account, hostedOffer]);
    useEffect(() => {
        if (!closing) return;
        const reduced = window.matchMedia?.(
            "(prefers-reduced-motion: reduce)"
        ).matches;
        const delay =
            (paid ? paidHold : 0) + (reduced ? 0 : base.motion.standard);
        const timer = setTimeout(() => {
            setSheet(undefined);
            if (!frame) close.current?.();
        }, delay);
        return () => clearTimeout(timer);
    }, [closing, paid, frame]);
    useEffect(() => {
        if (!visible) return;
        document.exitPointerLock?.();
        const game = frame?.current;
        const inert = game?.hasAttribute("inert");
        game?.setAttribute("inert", "");
        onBusyChange?.(true);
        return () => {
            if (!inert) game?.removeAttribute("inert");
            onBusyChange?.(false);
            frame?.current?.focus();
        };
    }, [visible, onBusyChange, frame]);
    // The sheet covers the account until its exit finishes. Auto-pay can
    // skip the sheet, but uses the same verified receipt and header slot.
    useLayoutEffect(() => {
        if (!onActivity || visible || view.account !== account) return;
        const activity = walletActivity(view, ref.current?.manage);
        if (!activity) return;
        onActivity(activity);
        return () => onActivity(undefined);
    }, [account, onActivity, view, visible]);
    if (sheet && ref.current)
        return (
            <CheckoutSheet
                key={session.current}
                view={sheet}
                payer={
                    hostedOffer && account
                        ? payerLabel(account, hostedUsername)
                        : undefined
                }
                visit={ref.current}
                closing={closing}
                paid={paid}
            />
        );
    return null;
}
