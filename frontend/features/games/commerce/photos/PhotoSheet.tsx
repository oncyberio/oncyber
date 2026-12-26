import { useCyberTranslation } from "@components/context/I18nContext";
import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import Icon from "@features/landing-carousel/components/Icon";
import { PadOr } from "@features/controller/PadGlyph";
import { ActionButton } from "../../interface/gameControls";
import {
    BirdFundingSheet,
    type BirdDeposit,
} from "../../birdwatch/BirdFundingSheet";
import CommerceSignIn from "../CommerceSignIn";
import { balanceChanged, useAccountWallet } from "../accountWallet";
import { CheckoutBalance } from "../mainnet/CheckoutBalance";
import { CheckoutBrand } from "../mainnet/CheckoutBrand";
import { CheckoutProfile } from "../mainnet/CheckoutProfile";
import { Sheet } from "../mainnet/checkoutStyle";
import { balanceText, cents } from "../mainnet/display";
import { MAX_DRINK_FEE, PHOTO_PRICE, RECIPIENT } from "../mainnet/terms";
import type { FundingProfile } from "../mainnet/useFundingSource";
import { walletIssues } from "../mainnet/walletIssues";
import { photoPage, type Round } from "./photo";
import { photoShort, type PhotoProgress, type PhotoPurchase } from "./purchase";

// Fetched only when somebody has to confirm it's them.
const ConfirmAccount = dynamic(
    () => import("../ConfirmAccount").then((m) => m.ConfirmAccount),
    { ssr: false }
);

/** A print from the shooting gallery. A guest's has no purchase yet. */
export type Photo = {
    /** The whole card, a PNG as a data address. */
    image: string;
    /** A small square of the picture, for the header. */
    small: string;
    round: Round;
    purchase?: PhotoPurchase;
};

export const photoPrice = "$" + balanceText(PHOTO_PRICE);
const unpaid = "Nothing was charged.";
const issues = {
    ...walletIssues,
    closed: "Photos can’t be minted right now. Try again later.",
    limit: "That’s all the photos for today. Come back tomorrow.",
    print: "This browser keeps pages from reading pictures, so your photo can’t be minted here.",
    network: "Couldn’t reach Oncyber. Check your connection and try again.",
    inactive: "Keep this window in focus and try again.",
    fee: "Network fees are high right now. " + unpaid,
    funds: "Add funds to mint your photo.",
    expired: "That took too long. " + unpaid,
    lapsed: "The payment didn’t go through. " + unpaid,
    reverted: "The payment didn’t go through. At most a network fee was spent.",
    unavailable: "Your wallet didn’t answer. " + unpaid,
};
/** After these the same button simply pays again. */
const paying = ["fee", "expired", "lapsed", "reverted", "unavailable"];
/** Trying again wouldn't change these. */
const final = ["limit", "print"];

const codeOf = ({ error }: PhotoProgress) =>
    error === undefined ? undefined : (error as Error)?.message ?? "";
const short = (address: string) =>
    address.slice(0, 6) + "…" + address.slice(-4);

const nobody = () => () => {};
const waiting: PhotoProgress = Object.freeze({ step: "stopped" });

export function PhotoSheet({
    photo,
    account,
    profile,
    addFunds,
    onAccount,
    close,
}: {
    photo: Photo;
    account?: string;
    profile?: FundingProfile;
    addFunds: (signal: AbortSignal) => Promise<BirdDeposit>;
    /** A guest has just signed in. */
    onAccount: (account: string) => void;
    close: () => void;
}) {
    const { image, small, round, purchase } = photo;
    const progress = useSyncExternalStore(
        purchase?.subscribe ?? nobody,
        () => purchase?.progress() ?? waiting,
        () => waiting
    );
    const { step, order } = progress;
    const guest = !purchase;
    const minted = step === "minted";
    const paid = minted || step === "paid";
    const sending = step === "paying" || step === "checking";

    const job = useRef<AbortController>();
    const { t } = useCyberTranslation();
    const [adding, setAdding] = useState(false);
    const [refused, refuse] = useState<string>();
    const [deposit, setDeposit] = useState<BirdDeposit>();
    const [credit, setCredit] = useState<bigint>();
    useEffect(() => () => job.current?.abort(), []);
    useEffect(() => {
        if (!credit) return;
        const timer = setTimeout(() => setCredit(undefined), 3500);
        return () => clearTimeout(timer);
    }, [credit]);
    // The network settles in about a second. Say so when it doesn't.
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        setSlow(false);
        if (step !== "checking") return;
        const timer = setTimeout(() => setSlow(true), 12_000);
        return () => clearTimeout(timer);
    }, [step]);

    const code = codeOf(progress);
    const confirming = code === "preview-login" || code === "signin";
    const low = !paid && (photoShort(progress) || code === "funds");
    const busy = adding
        ? "Adding funds…"
        : sending || progress.pressed
        ? "Paying…"
        : "";
    // Privy's own windows open outside the dialog, so while the wallet is at
    // work this can't be a modal one.
    const provider = guest || !!busy || confirming || step === "preparing";
    const dialog = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        if (deposit) return;
        const el = dialog.current;
        // Never on Close, or on the account: the sheet starts at its title.
        el.querySelector("h2")?.setAttribute("autofocus", "");
        if (provider) el.show();
        else el.showModal();
        return () => el.close();
    }, [provider, deposit]);

    const preview = useAccountWallet(account, !paid);
    const balance = paid
        ? undefined
        : progress.balance !== undefined
        ? "$" + balanceText(progress.balance)
        : preview?.amount ??
          (preview?.failed
              ? "Unavailable"
              : preview?.spendable
              ? "Setup needed"
              : "Checking…");

    function fund() {
        if (job.current) return;
        const task = (job.current = new AbortController());
        refuse(undefined);
        setCredit(undefined);
        setAdding(true);
        void addFunds(task.signal)
            .then(setDeposit, (error) => refuse(error?.message ?? ""))
            .finally(() => {
                job.current = undefined;
                setAdding(false);
            });
    }
    const item = { name: "Your photo", image: small };
    if (deposit)
        return (
            <BirdFundingSheet
                source={deposit}
                account={account}
                profile={profile}
                item={item}
                brand={<CheckoutBrand busy={false} />}
                close={close}
                back={(_, received) => {
                    setCredit(received);
                    setDeposit(undefined);
                    balanceChanged();
                    void purchase.prepare();
                }}
            />
        );

    const over = final.includes(code);
    const again = () => {
        refuse(undefined);
        void purchase.prepare();
    };
    const action = paid
        ? { label: "Done", run: close }
        : low
        ? { label: "Add funds", run: fund }
        : over
        ? { label: "Close", run: close }
        : code !== undefined && !paying.includes(code)
        ? { label: "Try again", run: again }
        : {
              label: t("PAY_PRICE", { price: photoPrice }),
              run: () => void purchase.pay(),
              lock: true,
          };
    const issue = refused ?? code;
    const words =
        issue !== undefined &&
        (Object.hasOwn(issues, issue)
            ? issues[issue]
            : "That didn’t work. " + unpaid);
    const to = order?.to;
    return (
        <Sheet
            ref={dialog}
            aria-label={t("PAYMENT_FOR", { item: "Photo" })}
            data-game-overlay="purchase"
            data-product
            data-photo=""
            onCancel={(e) => {
                e.preventDefault();
                close();
            }}
            onClick={(e) => {
                if (e.target === dialog.current) close();
            }}
            onKeyDown={(e) => {
                // Only a modal dialog closes on Escape by itself.
                if (!provider || e.key !== "Escape" || e.defaultPrevented)
                    return;
                e.preventDefault();
                close();
            }}
        >
            <aside>
                <header>
                    <CheckoutBrand busy={!!busy} />
                    {!provider && !paid && (
                        <CheckoutProfile account={account} item={item} />
                    )}
                    <button type="button" aria-label="Close" onClick={close}>
                        <PadOr name="menu-back">
                            <Icon name="close" size={20} />
                        </PadOr>
                    </button>
                </header>
                <div className="scroll">
                    <div className="content">
                        <div className="hero">
                            <img
                                src={image}
                                width="1064"
                                height="1064"
                                alt={`Your card from the shooting gallery, ${round.score.toLocaleString(
                                    "en-US"
                                )} points`}
                            />
                            <h2 tabIndex={-1}>
                                {paid ? "It’s yours" : "Your photo"}
                            </h2>
                            <p role={paid ? "status" : undefined}>
                                {minted
                                    ? "In your wallet."
                                    : paid
                                    ? "On its way to your wallet. You can walk on."
                                    : "NFT · Luna Luna 1987"}
                            </p>
                        </div>
                        {guest ? (
                            <>
                                <p>
                                    Sign in to mint it for {photoPrice}. Your
                                    photo waits here.
                                </p>
                                <CommerceSignIn onAccount={onAccount} />
                            </>
                        ) : (
                            !paid && (
                                <div className="group">
                                    <CheckoutBalance
                                        displayBalance={balance}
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
                                        lowBalance={low}
                                        addFunds={fund}
                                        onRetry={
                                            balance === "Unavailable"
                                                ? preview?.refresh
                                                : undefined
                                        }
                                    />
                                    <details>
                                        <summary className="line">
                                            <span>Price</span>
                                            <span className="suffix">
                                                <bdi id="photo-price">
                                                    {photoPrice}
                                                </bdi>
                                                <Icon
                                                    name="chevron"
                                                    size={16}
                                                />
                                            </span>
                                        </summary>
                                        <div className="expanded">
                                            <p>
                                                Minting on Ethereum is included.
                                                It goes to{" "}
                                                {to
                                                    ? "your wallet "
                                                    : "the wallet that pays"}
                                                {to && <bdi>{short(to)}</bdi>}.
                                            </p>
                                            <p>OUSD on Tempo · Pay to</p>
                                            <code dir="ltr">{RECIPIENT}</code>
                                        </div>
                                    </details>
                                </div>
                            )
                        )}
                        {minted && (
                            <div className="links">
                                <a
                                    href={photoPage(
                                        order.collection,
                                        order.token
                                    )}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                >
                                    See it on OpenSea{" "}
                                    <Icon name="arrow" size={16} />
                                </a>
                            </div>
                        )}
                    </div>
                </div>
                {!guest && (
                    <footer>
                        {confirming ? (
                            <ConfirmAccount
                                account={account}
                                onConfirmed={again}
                            />
                        ) : slow ? (
                            <p role="status">
                                Still waiting for the network. You can close
                                this, it won’t be charged twice.
                            </p>
                        ) : (
                            words && !busy && <p role="alert">{words}</p>
                        )}
                        {!confirming && (
                            <div className="actions">
                                <ActionButton
                                    key={paid ? "done" : "pay"}
                                    data-main-action
                                    data-pending={!!busy || undefined}
                                    aria-describedby={
                                        action.lock
                                            ? "photo-price photo-terms"
                                            : undefined
                                    }
                                    aria-live="polite"
                                    aria-atomic="true"
                                    $variant="white"
                                    disabled={!!busy}
                                    onClick={(e) => {
                                        // A double click is one press.
                                        if (e.detail < 2) action.run();
                                    }}
                                >
                                    <span
                                        className="action-label"
                                        key={busy || action.label}
                                    >
                                        {busy ? (
                                            <span
                                                className="spinner"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <PadOr name="menu-select">
                                                {action.lock && (
                                                    <img
                                                        src="/icons/lock.svg"
                                                        alt=""
                                                        width="17"
                                                        height="17"
                                                    />
                                                )}
                                            </PadOr>
                                        )}
                                        {busy || action.label}
                                    </span>
                                </ActionButton>
                            </div>
                        )}
                        <div className="support">
                            {!paid && !confirming && (
                                <small id="photo-terms">
                                    {"Fee up to " + cents(MAX_DRINK_FEE)}
                                </small>
                            )}
                        </div>
                    </footer>
                )}
            </aside>
        </Sheet>
    );
}
