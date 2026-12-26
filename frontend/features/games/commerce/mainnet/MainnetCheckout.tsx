import { useCyberTranslation } from "@components/context/I18nContext";
import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type RefObject,
    type MutableRefObject,
} from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { baseTokens as base } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "../../interface/gameControls";
import { PadOr } from "@features/controller/PadGlyph";
import {
    balanceChanged,
    registerCounter,
    useAccountWallet,
} from "../accountWallet";
import { connectFrame, foreground, type Offer } from "../social/bridge";
import { balanceText, cents, drinks } from "./display";
import { DepositAddress, walletView } from "./WalletView";
import { useFundingBalance } from "./useFundingBalance";
import { screeningEnabled } from "./screen";
import { ActiveLimit } from "./ActiveLimit";
import { AutoPay } from "./AutoPay";
import type { FundingProfile } from "./useFundingSource";
import { useFundingPanel, type FundingRoute } from "./RelayPanel";
import { relayRecipient } from "./relayFunding";
import {
    FundingChoices,
    fundingAmount,
    savedFundingAmount,
    rememberFundingAmount,
} from "./FundingChoices";
import { lunaStorage } from "./lunaAllowance";
import { connectAhead } from "./connectAhead";
import { CheckoutBrand, OncyberMark } from "./CheckoutBrand";
import { CheckoutBalance } from "./CheckoutBalance";
import { CheckoutProfile } from "./CheckoutProfile";
import items from "../checkoutItems.json";
import { Sheet, paidHold } from "./checkoutStyle";
import { walletActivity, type WalletActivity } from "./WalletActivity";
import {
    address,
    CAP,
    MAX_DRINK_FEE,
    MIN_CAP,
    catalog,
    RECIPIENT,
    ORIGIN,
    PRICE,
} from "./terms";
import {
    hostedAccount,
    mainnetVisit,
    type BirdVisit,
    type State,
    type MainnetVisit,
} from "./visit";

// Fetched only when somebody has to confirm it's them.
const ConfirmAccount = dynamic(
    () => import("../ConfirmAccount").then((m) => m.ConfirmAccount),
    { ssr: false }
);

// Both are large, so they load when a purchase looks likely, not with a game.
const tempoSdk = () => import("@features/games/commerce/mainnet/sdk");
const gameWallet = () =>
    import("@features/games/commerce/moments/sepolia/EmbeddedTempo");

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
}: {
    address: string;
    deposit?: boolean;
}) {
    const label = deposit ? "Advanced" : "Price";
    return (
        <details>
            <summary className="line">
                <span>{label}</span>
                <span className="suffix">
                    <bdi id={deposit ? undefined : "drink-price"}>
                        {deposit
                            ? address.slice(0, 6) + "…" + address.slice(-4)
                            : cents(PRICE)}
                    </bdi>
                    <Icon name="chevron" size={16} />
                </span>
            </summary>
            <div className="expanded">
                {deposit ? (
                    <DepositAddress key={address} address={address} />
                ) : (
                    <>
                        <p>OUSD on Tempo · Pay to</p>
                        <code dir="ltr">{address}</code>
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

type SheetProps = {
    view: State;
    visit: MainnetVisit;
    closing?: boolean;
    paid?: boolean;
    payer?: string;
    fundingProfile?: FundingProfile;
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
    fundingProfile,
}: SheetProps) {
    const { t } = useCyberTranslation();
    const [allow, setAllow] = useState(false);
    const [cap, setCap] = useState((MIN_CAP + CAP) / 2n);
    const [draft, setDraft] = useState<string>();
    const editing = draft !== undefined;
    const fundingDraft = useRef<{ draft?: string }>();
    const [route, setRoute] = useState<FundingRoute>();
    const [returned, setReturned] = useState(false);
    const [credit, setCredit] = useState<{ owner: string; amount: bigint }>();
    const ref = useRef<HTMLDialogElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const { buying, busy, grant, owner, receipt, checking, balance } = view;
    const ready = view.ready || view.opening;
    useEffect(() => {
        if (fundingDraft.current) setCap((MIN_CAP + CAP) / 2n);
        fundingDraft.current = undefined;
        setRoute(undefined);
        setReturned(false);
        setCredit(undefined);
    }, [owner, view.account, visit]);
    const pending = !!busy && !paid;
    const locked = !!busy || !ready || closing || view.pressed;
    const funding = !!(view.funding && owner && !returned && !checking);
    const increase = useFundingBalance(funding && !closing, view, visit);
    const canBridge =
        funding && !increase && !view.deposit && relayRecipient(owner);
    const bridge =
        canBridge &&
        (route?.owner === owner
            ? route
            : view.embedded
            ? { owner, amount: "5" }
            : undefined);
    const panel = useFundingPanel(
        bridge || undefined,
        (next) => {
            if (view.message && next?.sourceId !== bridge?.sourceId)
                visit.clearFundingMessage();
            setRoute(next);
        },
        view,
        visit,
        locked,
        fundingProfile
    );
    const canDeposit =
        funding &&
        !increase &&
        !bridge &&
        !view.embedded &&
        view.deposit !== "received";
    const [fundingValue, setFundingValue] = useState(() =>
        savedFundingAmount(view.account)
    );
    const submitted = useRef<string>();
    useEffect(() => {
        if (increase && submitted.current)
            rememberFundingAmount(view.account, submitted.current);
        if (!funding || increase) submitted.current = undefined;
    }, [funding, increase, view.account]);
    // The watcher only compares balances from the same wallet and visit.
    // Wait for the funding prompt to release the sheet before navigating.
    // Never turn a deposit into a purchase or a spending permission.
    useEffect(() => {
        if (!funding || !increase || busy || closing || !view.open || !ready)
            return;
        fundingDraft.current = undefined;
        setCredit({ owner, amount: increase });
        setRoute(undefined);
        setAllow(false);
        setReturned(true);
        visit.back();
    }, [funding, increase, busy, closing, view.open, ready, owner, visit]);
    useEffect(() => {
        if (!credit) return;
        const timer = setTimeout(() => setCredit(undefined), 3500);
        return () => clearTimeout(timer);
    }, [credit]);
    const received =
        credit &&
        credit.owner === owner &&
        !funding &&
        (credit.amount < 10000n
            ? "Balance updated"
            : "+$" + balanceText(credit.amount) + " received");
    const buyer = buying && !funding;
    const manage = !funding && !buying;
    const openGameWallet = view.embeddedAvailable && !owner && !grant;
    const walletIssue = openGameWallet && !checking && view.walletIssue;
    const gameWallet = openGameWallet || view.embedded;
    const visitLimit = view.embedded && view.visitAllowanceAvailable;
    const previewing = openGameWallet || (view.opening && view.embedded);
    const proposal =
        buyer && !walletIssue && !grant && previewing
            ? view.proposedLimit
            : undefined;
    // The navbar can read the verified profile before a user chooses to
    // open a signer. That estimate never sets payment eligibility or a cap.
    const preview = useAccountWallet(
        previewing && view.open ? view.account : undefined,
        false
    );
    const accountPreview = preview?.mainnet ? preview : undefined;
    const walletBalance =
        owner && balance != null
            ? "$" + balanceText(balance)
            : previewing
            ? accountPreview?.amount
            : undefined;
    const failedBalance =
        !walletBalance &&
        (owner ? view.balanceStatus === "failed" : accountPreview?.failed);
    const displayBalance =
        walletBalance ||
        (failedBalance
            ? "Unavailable"
            : openGameWallet && accountPreview?.spendable
            ? "Setup needed"
            : !gameWallet && !owner
            ? "Connect"
            : "Checking…");
    const lowBalance =
        view.embedded && balance !== undefined && balance <= PRICE;
    const canOfferLimit =
        !gameWallet ||
        !!proposal ||
        (visitLimit && balance != null && !lowBalance);
    const canSetLimit =
        !checking && canOfferLimit && !view.restoreProblem && !grant;
    const lunaDraft =
        buying &&
        canSetLimit &&
        view.parkBudget &&
        visitLimit &&
        view.account &&
        relayRecipient(owner);
    const [value, change] = useState("");
    const addFunds = () => {
        // The existing + can suggest the shortfall without a second top-up
        // action. A limit is never a requirement to deposit that amount.
        const suggest =
            allow &&
            !editing &&
            balance != null &&
            cap > balance &&
            relayRecipient(owner);
        const cents = suggest ? (cap - balance) / 10_000n : 0n;
        setRoute(
            suggest
                ? {
                      owner,
                      amount: cents < 5n ? "" : balanceText(cents * 10_000n),
                  }
                : undefined
        );
        // Keep the slider here and restore unfinished input only on Back.
        // A fresh allowance check is required before Pay can be enabled.
        fundingDraft.current = allow && lunaDraft ? { draft } : undefined;
        if (fundingDraft.current) visit.cancelAllowanceCheck();
        setAllow(false);
        setCredit(undefined);
        setReturned(false);
        if (openGameWallet || view.opening) void visit.chooseEmbedded(true);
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
        if (bridge?.picking && !view.embedded && bridge.sourceId == null) {
            setRoute(undefined);
            return;
        }
        if (bridge?.picking || bridge?.receiving) {
            setRoute({ ...bridge, picking: false, receiving: false });
            return;
        }
        if (bridge && !view.embedded) {
            setFundingValue(bridge.amount);
            setRoute(undefined);
            return;
        }
        setRoute(undefined);
        if (funding) {
            const saved = fundingDraft.current;
            fundingDraft.current = undefined;
            setReturned(true);
            if (
                saved &&
                lunaDraft &&
                !locked &&
                !view.needsReview &&
                !view.deposit &&
                !increase &&
                !bridge?.opened &&
                !view.message
            ) {
                setDraft(saved.draft);
                setAllow(true);
            }
        }
        if (stage !== "review" && stage !== "consent") change("");
        visit.back();
    };
    const title = funding
        ? bridge?.receiving
            ? "Receive"
            : panel?.menu
            ? "Fund from"
            : "Add funds"
        : buyer
        ? catalog.lemonade.name
        : wallet.title;
    const sub = buyer
        ? "Luna Luna 1987"
        : funding
        ? bridge || view.embedded || increase
            ? undefined
            : buying && canDeposit && fundingValue === "0.10"
            ? "10¢ covers " + drinks(CAP) + " with auto-pay fees."
            : "Choose a payment method in your wallet."
        : wallet.sub;
    // Privy's prompts mount outside the dialog. Release the browser's
    // top layer before paint, keeping this same sheet above the game.
    const [confirmBusy, setConfirmBusy] = useState(false);
    const startCheck = useRef<() => void>();
    const confirming = openGameWallet && !checking && !!view.confirming;
    const checkOnPay =
        confirming &&
        buyer &&
        view.confirming === "wallet" &&
        !!proposal &&
        !view.pressed;
    const providerOpen =
        !!(view.connectingEmbedded && pending) ||
        !!(view.embedded && pending) ||
        (confirming && confirmBusy);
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
    const autoPay = allow && buyer && canSetLimit;
    const decision =
        view.allowanceCap === cap ? view.allowanceCheck : undefined;
    // Check only a player's selection. Installing and then dropping a
    // grant during a failed payment must not recheck it or hide the error.
    useEffect(() => {
        if (!allow || closing || editing || view.opening || openGameWallet)
            return;
        if (!screeningEnabled) {
            void visit.checkAllowance(cap);
            return;
        }
        // Wait until a drag settles before sending a remote check.
        const timer = setTimeout(() => void visit.checkAllowance(cap), 300);
        return () => clearTimeout(timer);
    }, [allow, cap, closing, editing, visit, view.opening, openGameWallet]);
    useEffect(() => {
        if (!busy && !autoPay) setAllow(false);
    }, [autoPay, busy]);
    useEffect(() => {
        if (!allow) setDraft(undefined);
    }, [allow]);
    // Keep a rejected amount visible for adjustment. A failed payment
    // invalidates the whole review, as does leaving the page.
    useEffect(() => {
        if (!busy && view.message && !view.allowanceCheck) setAllow(false);
    }, [busy, view.message, view.allowanceCheck]);
    useEffect(() => {
        const reset = () => {
            fundingDraft.current = undefined;
            setAllow(false);
        };
        window.addEventListener("pagehide", reset);
        return () => window.removeEventListener("pagehide", reset);
    }, []);
    const limitBlocked =
        autoPay &&
        (editing ||
            (!proposal &&
                decision !== "review" &&
                (cap > CAP || decision !== "standard")));
    const action = !ready
        ? { label: "Retry connection", run: visit.init }
        : funding
        ? panel
            ? panel.action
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
        : buyer && checking
        ? view.awaiting
            ? { label: "Check again", run: visit.checkAgain }
            : { label: "I reviewed my activity", run: visit.dismissUnconfirmed }
        : buyer && lowBalance
        ? { label: "Add funds", run: addFunds }
        : buyer
        ? {
              label: t("PAY_PRICE", { price: cents(PRICE) }),
              run: () =>
                  checkOnPay
                      ? visit.confirm(autoPay, cap, startCheck.current)
                      : autoPay
                      ? visit.confirm(true, cap)
                      : visit.confirm(false),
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
    // Escape, and B on a controller: one step back while there is one.
    const stepped = funding || !!wallet?.stage;
    return createPortal(
        <Sheet
            ref={ref}
            data-game-overlay="purchase"
            data-drink={buyer || undefined}
            data-product={buyer || undefined}
            data-bridge={!!bridge || undefined}
            data-funding={funding || undefined}
            data-closing={closing || undefined}
            data-paid={paid || undefined}
            aria-label={
                funding
                    ? "Add funds"
                    : buying
                    ? t("PAYMENT_FOR", { item: "Luna Luna" })
                    : gameWallet
                    ? "Wallet"
                    : "Tempo wallet"
            }
            onCancel={(event) => {
                event.preventDefault();
                if (stepped && !busy && !closing) back();
                else dismiss();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) dismiss();
            }}
        >
            <aside>
                <header>
                    <CheckoutBrand busy={pending} />
                    {!providerOpen && !closing && !paid && (
                        <CheckoutProfile
                            account={view.account}
                            item={
                                buying && !walletIssue
                                    ? {
                                          name: catalog.lemonade.name,
                                          image:
                                              "/" +
                                              items.products.lemonade.image,
                                      }
                                    : undefined
                            }
                        />
                    )}
                    <button
                        type="button"
                        aria-label="Close"
                        disabled={(!!busy && !view.opening) || closing}
                        onClick={dismiss}
                    >
                        {stepped ? (
                            <Icon name="close" size={20} />
                        ) : (
                            <PadOr name="menu-back">
                                <Icon name="close" size={20} />
                            </PadOr>
                        )}
                    </button>
                </header>
                <div className="scroll">
                    {wallet?.stage &&
                        !(activity && record.status !== "pending") && (
                            <button
                                className="back link"
                                type="button"
                                disabled={locked}
                                onClick={back}
                            >
                                <PadOr name="menu-back">
                                    <Icon name="back" size={18} />
                                </PadOr>
                                Back
                            </button>
                        )}
                    <div className="content" key={screen}>
                        <div className="hero">
                            {funding && !increase && (
                                <button
                                    type="button"
                                    className="link funding-back"
                                    aria-label="Back"
                                    disabled={locked}
                                    onClick={back}
                                >
                                    <PadOr name="menu-back">
                                        <Icon name="back" size={20} />
                                    </PadOr>
                                </button>
                            )}
                            {buyer && (
                                <img
                                    src={"/" + items.products.lemonade.image}
                                    alt=""
                                    width="112"
                                    height="112"
                                />
                            )}
                            {activity && (confirmed || pending) && (
                                <span
                                    className="transfer-symbol"
                                    data-progress={
                                        (activity && !confirmed) || undefined
                                    }
                                >
                                    <Icon
                                        name={confirmed ? "check" : "arrow"}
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
                                {walletHome
                                    ? owner && balance != null
                                        ? "$" + balanceText(balance)
                                        : "—"
                                    : title}
                            </h2>
                            {walletHome && owner ? (
                                <button
                                    type="button"
                                    className="link network"
                                    onClick={visit.refresh}
                                    aria-label="Refresh balance"
                                    disabled={locked}
                                >
                                    {gameWallet && <OncyberMark size={22} />}
                                    {received ? (
                                        <span role="status">{received}</span>
                                    ) : (
                                        sub
                                    )}{" "}
                                    <Icon name="refresh" size={15} />
                                </button>
                            ) : (
                                sub && (
                                    <p
                                        className={
                                            walletHome
                                                ? "link network"
                                                : undefined
                                        }
                                    >
                                        {walletHome && gameWallet && (
                                            <OncyberMark size={22} />
                                        )}
                                        {sub}
                                    </p>
                                )
                            )}
                            {buyer && payer && (
                                <small>
                                    Paying as <bdi>{payer}</bdi>
                                </small>
                            )}
                        </div>
                        {buyer && !walletIssue && (
                            <div className="group">
                                <CheckoutBalance
                                    displayBalance={displayBalance}
                                    received={received}
                                    gameWallet={gameWallet}
                                    locked={locked}
                                    checking={checking}
                                    lowBalance={lowBalance}
                                    addFunds={addFunds}
                                    onRetry={
                                        failedBalance
                                            ? () =>
                                                  owner
                                                      ? visit.refresh()
                                                      : accountPreview?.refresh()
                                            : undefined
                                    }
                                />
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
                        {panel?.body}
                        {!panel && canBridge && (
                            <div className="group">
                                <button
                                    type="button"
                                    className="line"
                                    disabled={locked}
                                    onClick={() =>
                                        setRoute({
                                            owner,
                                            amount: fundingValue,
                                            picking: true,
                                        })
                                    }
                                >
                                    <span>
                                        <Icon name="globe" size={20} />
                                        From another network
                                    </span>
                                    <Icon name="forward" size={16} />
                                </button>
                            </div>
                        )}
                        {funding && owner && !bridge && !increase && (
                            <div className="group">
                                <Address key={owner} address={owner} deposit />
                            </div>
                        )}
                        {funding && !increase && view.deposit && (
                            <p className="deposit-status" role="status">
                                {view.deposit === "received" ? (
                                    view.embedded ? (
                                        view.fundingHash ? (
                                            <a
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                href={
                                                    "https://explore.tempo.xyz/tx/" +
                                                    view.fundingHash
                                                }
                                            >
                                                Transfer pending ↗
                                            </a>
                                        ) : (
                                            "Waiting for your deposit…"
                                        )
                                    ) : (
                                        "Deposit reported. Check your balance before adding more."
                                    )
                                ) : (
                                    "Deposits can take a few minutes. Check your balance before adding more."
                                )}
                            </p>
                        )}
                        {!checking &&
                            !wallet?.stage &&
                            (!view.embedded || visitLimit) &&
                            !funding &&
                            (grant && !(buyer && allow && busy) ? (
                                <ActiveLimit
                                    grant={grant}
                                    park={view.parkBudget}
                                    paused={!!view.paused}
                                    onPause={visit.pause}
                                    onRemove={() => void visit.revoke()}
                                    locked={locked}
                                />
                            ) : view.restoreProblem ? (
                                <div className="limit" role="status">
                                    <p>
                                        Couldn’t check auto-pay. Automatic
                                        purchases are off here.
                                    </p>
                                    {ready && !(manage && openGameWallet) && (
                                        <button
                                            className="link"
                                            disabled={locked}
                                            onClick={visit.init}
                                        >
                                            Check again
                                        </button>
                                    )}
                                    {view.canDiscardLimit && (
                                        <button
                                            type="button"
                                            className="link"
                                            disabled={locked}
                                            onClick={visit.revoke}
                                        >
                                            Remove saved limit
                                        </button>
                                    )}
                                    {!openGameWallet && <WalletLinks />}
                                </div>
                            ) : (
                                buyer &&
                                !lowBalance &&
                                (!openGameWallet || !!proposal) && (
                                    <AutoPay
                                        park={proposal?.park ?? view.parkBudget}
                                        persistent={
                                            proposal?.persistent ??
                                            view.persistentPark
                                        }
                                        enabled={allow}
                                        disabled={locked || !canOfferLimit}
                                        cap={cap}
                                        draft={draft}
                                        review={decision === "review"}
                                        onDraft={(value) => {
                                            if (!editing)
                                                visit.cancelAllowanceCheck();
                                            setDraft(value);
                                        }}
                                        remembered={
                                            !proposal &&
                                            !visitLimit &&
                                            view.rememberAvailable
                                        }
                                        onToggle={(enabled) => {
                                            setAllow(enabled);
                                            if (!enabled)
                                                visit.cancelAllowanceCheck();
                                        }}
                                        onCap={(amount) => {
                                            if (cap === amount && !editing)
                                                return;
                                            visit.cancelAllowanceCheck();
                                            setDraft(undefined);
                                            setCap(amount);
                                        }}
                                    />
                                )
                            ))}
                        {buyer && !checking && view.embedded && !visitLimit && (
                            <p>One drink costs 2¢ plus a fee of up to 0.5¢.</p>
                        )}
                        {buyer && checking && (
                            <div className="limit">
                                <p role="status" id="payment-status">
                                    {view.awaiting
                                        ? "Your payment was sent. We’re still waiting for its receipt, and your drink comes with it."
                                        : "A previous payment may still settle."}{" "}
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
                            </div>
                        )}
                        {manage &&
                            !wallet.stage &&
                            receipt &&
                            !view.account &&
                            !gameWallet && <WalletLinks receipt={receipt} />}
                    </div>
                </div>
                {!panel?.menu && (
                    <footer>
                        {walletIssue ? (
                            <p role="alert">
                                {walletIssue === "wallet-link"
                                    ? "We couldn’t verify this game wallet for your Oncyber account. No funds moved."
                                    : "Oncyber hasn’t finished setting up game wallets for this preview."}
                            </p>
                        ) : confirming ? (
                            <div hidden={checkOnPay}>
                                <ConfirmAccount
                                    account={view.account}
                                    start={checkOnPay ? startCheck : undefined}
                                    onBusy={setConfirmBusy}
                                    onConfirmed={() => {
                                        setConfirmBusy(false);
                                        void visit.confirmed();
                                    }}
                                />
                            </div>
                        ) : (
                            view.message && <p role="alert">{view.message}</p>
                        )}
                        {!walletIssue && (!confirming || checkOnPay) && (
                            <div className="actions">
                                <ActionButton
                                    key={
                                        panel?.actionKey ??
                                        (returned ? "returned" : "initial")
                                    }
                                    data-main-action
                                    aria-describedby={
                                        ready &&
                                        buyer &&
                                        !pending &&
                                        !walletIssue
                                            ? checking
                                                ? "payment-status"
                                                : autoPay
                                                ? "drink-price lemonade-cap drink-terms"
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
                                        !!increase ||
                                        limitBlocked ||
                                        panel?.disabled ||
                                        (canDeposit &&
                                            !fundingAmount(fundingValue)) ||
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
                                        key={
                                            pending
                                                ? "pending"
                                                : autoPay
                                                ? "limit"
                                                : label
                                        }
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
                                        ) : (
                                            <PadOr name="menu-select">
                                                {ready &&
                                                    buyer &&
                                                    !checking &&
                                                    !walletIssue && (
                                                        <img
                                                            src="/icons/lock.svg"
                                                            alt=""
                                                            width="17"
                                                            height="17"
                                                        />
                                                    )}
                                            </PadOr>
                                        )}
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
                                {walletHome &&
                                    owner &&
                                    balance !== 0n &&
                                    (!record ||
                                        record.status === "verified") && (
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
                        )}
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
                            ) : walletIssue ||
                              checking ||
                              (confirming && !checkOnPay) ? null : buyer ? (
                                <small id="drink-terms">
                                    {autoPay ||
                                    visitLimit ||
                                    proposal ||
                                    (grant && !view.paused)
                                        ? "Fee up to " + cents(MAX_DRINK_FEE)
                                        : view.embedded
                                        ? "Network fees apply"
                                        : "Confirm in your wallet"}
                                </small>
                            ) : funding ? (
                                panel ? (
                                    <small>{panel.helper}</small>
                                ) : !view.embedded && !increase ? (
                                    <WalletLinks />
                                ) : null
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
                            ) : null}
                        </div>
                    </footer>
                )}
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
    fundingProfile,
    onActivity,
    onBusyChange,
    onClose,
    birdVisit,
}: {
    account?: string;
    frame?: RefObject<HTMLIFrameElement>;
    hostedOffer?: Offer;
    hostedUsername?: string;
    fundingProfile?: FundingProfile;
    onActivity?: (activity?: WalletActivity) => void;
    onBusyChange?: (busy: boolean) => void;
    onClose?: () => void;
    birdVisit?: MutableRefObject<BirdVisit>;
}) {
    const [view, set] = useState<State>({ open: false });
    // Keep only the presentation alive through the exit. Receipt verification
    // and fulfillment in the game never wait for a CSS animation.
    const [sheet, setSheet] = useState<State>();
    const session = useRef(0);
    const visible = !!sheet;
    const closing = visible && !view.open;
    const paid = closing && !!view.purchase && !view.purchase.bird;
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
            async () => (await tempoSdk()).openTempo(),
            foreground,
            (value) => {
                if (value.open && !open) session.current++;
                open = value.open;
                if (open) setSheet(value);
                set(value);
            },
            {
                gameVisit: !!frame,
                birdwatch: !!birdVisit,
                luna:
                    embedded &&
                    frame &&
                    birdVisit &&
                    !hostedOffer &&
                    hostedAccount(account)
                        ? lunaStorage(account)
                        : undefined,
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
                preload() {
                    connectAhead();
                    // A failure here shows when the purchase needs it.
                    tempoSdk().catch(() => {});
                    if (embedded)
                        gameWallet()
                            .then(({ askEarly }) => askEarly(account))
                            .catch(() => {});
                },
                connectEmbedded: embedded
                    ? async (signal, disconnected, expectedWallet) => {
                          const { connectEmbedded } = await gameWallet();
                          return connectEmbedded(
                              account,
                              signal,
                              disconnected,
                              expectedWallet
                          );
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
        if (birdVisit) birdVisit.current = visit;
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
                  },
                  visit.prepare
              )
            : undefined;
        const visibility = () =>
            document.hidden ? visit.invalidateAuto() : resume();
        window.addEventListener("blur", visit.invalidateAuto);
        window.addEventListener("pagehide", visit.leavePage);
        window.addEventListener("storage", visit.resume);
        window.addEventListener("focus", resume);
        window.addEventListener("pageshow", resume);
        window.addEventListener("online", visit.online);
        document.addEventListener("visibilitychange", visibility);
        if (!frame) visit.manage();
        else if (account) initial = setTimeout(resume, base.motion.standard);
        return () => {
            clearTimeout(initial);
            window.removeEventListener("blur", visit.invalidateAuto);
            window.removeEventListener("pagehide", visit.leavePage);
            window.removeEventListener("storage", visit.resume);
            window.removeEventListener("focus", resume);
            window.removeEventListener("pageshow", resume);
            window.removeEventListener("online", visit.online);
            document.removeEventListener("visibilitychange", visibility);
            ref.current = undefined;
            if (birdVisit?.current === visit) birdVisit.current = undefined;
            visit.dispose();
            unlink?.();
            cleanup?.();
        };
    }, [frame, account, hostedOffer, birdVisit]);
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
    // The account stays in the sheet's top row. Keep its remaining limit
    // in place, but defer receipts and status rows until the sheet exits.
    useLayoutEffect(() => {
        if (!onActivity || view.account !== account) return;
        const activity = walletActivity(view, ref.current?.manage);
        if (!activity || (visible && !activity.limit)) return;
        onActivity(visible ? { limit: activity.limit } : activity);
        return () => onActivity(undefined);
    }, [account, onActivity, view, visible]);
    if (sheet && ref.current)
        return (
            <CheckoutSheet
                key={session.current}
                view={sheet}
                fundingProfile={fundingProfile}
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
