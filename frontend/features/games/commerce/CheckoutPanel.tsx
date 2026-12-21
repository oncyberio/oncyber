import { type ReactNode, useEffect, useRef, useState } from "react";
import Icon from "@features/landing-carousel/components/Icon";
import ExperienceControlIcon from "@ui/components/ExperienceControlIcon";
import { ActionButton } from "../interface/gameControls";
import {
    priceLabel,
    type Storefront,
} from "../../../../games/runtime/src/storefront";
import type { Checkout, CheckoutView } from "./checkout";
import { spendingLimits } from "./spendingLimit";
import { Panel } from "./checkoutStyles";
import { WalletOverview } from "./WalletOverview";

const shortAddress = (address: string) =>
    address.slice(0, 6) + "…" + address.slice(-4);

function SpendingLimit({
    cents,
    limit,
    select,
    disabled,
}: {
    cents: number;
    limit: number;
    select: (cents: number) => void;
    disabled: boolean;
}) {
    const choices = spendingLimits(cents);
    const index = choices.indexOf(limit);
    const after = limit - cents;
    return (
        <section>
            {choices.length > 1 && (
                <>
                    <div className="row limit">
                        <h3>Spending limit</h3>
                        <small>Luna Luna · {priceLabel(limit)}</small>
                    </div>
                    <div
                        className="scale"
                        dir="ltr"
                        style={
                            {
                                "--slot": 100 / choices.length + "%",
                            } as React.CSSProperties
                        }
                    >
                        <input
                            type="range"
                            min={0}
                            max={choices.length - 1}
                            step={1}
                            value={index}
                            aria-label="Spending limit"
                            aria-valuetext={priceLabel(limit)}
                            disabled={disabled}
                            onChange={(event) =>
                                select(
                                    choices[event.currentTarget.valueAsNumber]
                                )
                            }
                        />
                        {choices.map((c) => (
                            <span
                                aria-hidden="true"
                                data-selected={limit === c || undefined}
                                key={c}
                            >
                                {c >= 100 ? "$" + c / 100 : priceLabel(c)}
                            </span>
                        ))}
                        <i
                            aria-hidden="true"
                            style={{
                                width: "var(--slot)",
                                transform: "translateX(" + index * 100 + "%)",
                            }}
                        />
                    </div>
                </>
            )}
            <p aria-live="polite" className="remainder">
                {after ? (
                    <>
                        <b>{priceLabel(cents)} now</b>. Press E again to spend
                        another {priceLabel(cents)} per bottle, up to{" "}
                        <strong>{priceLabel(after)}</strong> more. Revoke
                        anytime in Account → Wallet.
                    </>
                ) : (
                    <>
                        <b>One purchase only.</b> You’ll be asked again the next
                        time you buy here.
                    </>
                )}
            </p>
        </section>
    );
}

function FundingHelp({ target }: { target: CheckoutView["funding"] }) {
    const [copied, setCopied] = useState(false);
    const [manual, setManual] = useState(false);
    const label = target.fees ? "fee wallet" : "wallet";
    return (
        <div className="funding-help">
            <button
                type="button"
                title={target.address}
                aria-label={"Copy " + label + " address for Tempo"}
                onClick={async () => {
                    try {
                        await navigator.clipboard.writeText(target.address);
                        setCopied(true);
                    } catch {
                        setManual(true);
                    }
                }}
            >
                <Icon name={copied ? "check" : "copy"} size={14} />
                {copied ? "Copied" : "Copy " + label}
            </button>
            <a
                href="https://tempo.com/developers/docs/quickstart/faucet"
                target="_blank"
                rel="noopener noreferrer"
            >
                Tempo faucet <Icon name="arrow" size={14} />
            </a>
            {manual && <code>{target.address}</code>}
        </div>
    );
}

function PaymentDetails({
    shop,
    wallet,
}: {
    shop: Storefront;
    wallet: CheckoutView["wallet"];
}) {
    return (
        <section className="details">
            <h2>Payment details</h2>
            <dl>
                <dt>Network</dt>
                <dd>AlphaUSD on Tempo Moderato</dd>
                <dt>Paid to</dt>
                <dd>
                    <code>{shop.recipient}</code>
                </dd>
                {wallet && (
                    <>
                        <dt>Your wallet</dt>
                        <dd>
                            <code>{wallet.address}</code>
                        </dd>
                        {wallet.spender && (
                            <>
                                <dt>Luna Luna spender</dt>
                                <dd>
                                    <code>{wallet.spender}</code>
                                </dd>
                            </>
                        )}
                    </>
                )}
            </dl>
            <p>
                The limit stays on this browser for Luna Luna. Each purchase
                takes the displayed price from your wallet. Revoke in Account →
                Wallet before clearing site data. Reject unlimited approvals.
            </p>
        </section>
    );
}

export function CheckoutPanel({
    view,
    shop,
    title,
    cover,
    visit,
    account,
    signIn,
}: {
    view: CheckoutView;
    shop: Storefront;
    title: string;
    cover: string;
    visit: Checkout;
    account?: string | null;
    signIn?: ReactNode;
}) {
    const { wallet, progress, funds } = view;
    const item = view.product && shop.products[view.product];
    const [limit, setLimit] = useState(Math.max(10, item?.cents ?? 0));
    const [details, setDetails] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const navigation = useRef<HTMLButtonElement>(null);
    const guest = !!signIn;
    const loginAddress =
        account && /^0x[a-f0-9]{40}$/i.test(account) ? account : undefined;
    const navigating = useRef(false);
    const toggleDetails = () => {
        navigating.current = true;
        setDetails(!details);
    };
    useEffect(() => {
        const el = dialog.current;
        // Wallet sign-in may open its own portaled dialog. Keep those
        // controls reachable until this becomes a payment approval.
        if (guest) el.show();
        else el.showModal();
        el.focus();
        return () => el.close();
    }, [guest]);
    useEffect(() => {
        if (navigating.current) navigation.current?.focus();
    }, [details]);
    const blocked = funds?.unexpectedApproval || view.stopped;
    const revoke = !!funds?.remaining || funds?.unexpectedApproval;
    const covered = item && !blocked && funds?.remaining >= item.cents;
    const choosing = !guest && item && !blocked && !revoke;
    const low = funds && funds.balance < (covered ? item?.cents : limit);
    const price = item && priceLabel(item.cents);

    const walletRow = wallet && (
        <section className="wallet row">
            <Icon name="wallet" size={20} />
            <div>
                <h3>{wallet.external ? "Your wallet" : "Browser wallet"}</h3>
                <small>{shortAddress(wallet.address)}</small>
            </div>
            <strong>{funds ? priceLabel(funds.balance) : "—"}</strong>
            <button
                className="icon"
                aria-label="Refresh"
                title="Refresh balance"
                disabled={!!progress}
                onClick={visit.refresh}
            >
                <ExperienceControlIcon name="reload" size={16} />
            </button>
            <button
                className="icon fund"
                aria-label="Add test funds"
                title="Add test funds"
                disabled={!!progress || !!view.funding}
                onClick={() => visit.fund(false)}
            >
                <Icon name="plus" size={18} />
            </button>
        </section>
    );

    function actions() {
        if (guest) return null;
        if (view.waitingForFunds)
            return (
                <ActionButton $variant="white" onClick={visit.stopWaiting}>
                    Stop waiting
                </ActionButton>
            );
        if (view.funding)
            return (
                <>
                    <FundingHelp
                        key={view.funding.address}
                        target={view.funding}
                    />
                    <ActionButton
                        $variant="white"
                        disabled={!!progress}
                        onClick={visit.refresh}
                    >
                        Check balance
                    </ActionButton>
                </>
            );
        if (!wallet && (loginAddress || view.walletAction))
            return (
                <ActionButton
                    $variant="white"
                    disabled={!!progress}
                    onClick={() => visit.connect(true)}
                >
                    {view.walletAction ||
                        (progress
                            ? "Checking wallet…"
                            : "Use signed-in wallet")}
                </ActionButton>
            );
        if (!wallet && (choosing || !item))
            return (
                <>
                    <ActionButton
                        $variant="white"
                        disabled={!!progress}
                        onClick={() => visit.connect(true)}
                    >
                        Connect external wallet
                    </ActionButton>
                    <ActionButton
                        disabled={!!progress}
                        onClick={() => visit.connect(false)}
                    >
                        Use browser test wallet
                    </ActionButton>
                </>
            );
        if (wallet && !funds)
            return (
                <ActionButton
                    $variant="white"
                    disabled={!!progress}
                    onClick={visit.refresh}
                >
                    Check balance
                </ActionButton>
            );
        if (
            !item &&
            wallet &&
            funds &&
            !blocked &&
            (funds.balance === 0 || funds.needsFees)
        )
            return (
                <>
                    <p>
                        {funds.balance === 0
                            ? "Request test dollars for this wallet and gas for Luna Luna."
                            : "Luna Luna needs test gas to process purchases."}
                    </p>
                    <ActionButton
                        $variant="white"
                        disabled={!!progress}
                        onClick={() => visit.fund(funds.balance > 0)}
                    >
                        {funds.balance === 0
                            ? "Fund my wallet"
                            : "Fund test gas"}
                    </ActionButton>
                </>
            );
        if (!item && wallet && !blocked) return null;
        if (!choosing && !covered)
            return (
                <ActionButton
                    $variant="white"
                    disabled={!!progress}
                    onClick={visit.close}
                >
                    Done
                </ActionButton>
            );
        if (low || funds?.needsFees)
            return (
                <>
                    <p className="verify">
                        {low
                            ? "Request test dollars for your wallet" +
                              (funds.needsFees
                                  ? " and gas for Luna Luna."
                                  : ".")
                            : "Your funds stay in your wallet. The Luna Luna spender needs test gas."}
                    </p>
                    <ActionButton
                        $variant="white"
                        disabled={!!progress}
                        onClick={() => visit.fund(!low)}
                    >
                        {low ? "Fund my wallet" : "Fund test gas"}
                    </ActionButton>
                </>
            );
        return (
            <>
                {choosing && wallet?.external && funds && (
                    <p className="verify">
                        Approve exactly{" "}
                        <b>{(limit / 100).toFixed(2)} AlphaUSD</b> for{" "}
                        <code>{shortAddress(wallet.spender)}</code>.
                    </p>
                )}
                <ActionButton
                    $variant="white"
                    disabled={!!progress || (!!wallet && !funds)}
                    onClick={
                        covered ? visit.resume : () => visit.approve(limit)
                    }
                >
                    <svg
                        width="16"
                        height="16"
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        aria-hidden="true"
                    >
                        <rect x="3.5" y="8.5" width="13" height="10" rx="2.5" />
                        <path d="M6 8V5.7a4 4 0 0 1 8 0V8M10 12v3" />
                    </svg>
                    {covered
                        ? "Buy for " + price
                        : `Allow ${priceLabel(limit)} and buy for ${price}`}
                </ActionButton>
            </>
        );
    }

    return (
        <Panel
            ref={dialog}
            aria-label={item ? "Oncyber checkout" : "Manage wallet"}
            data-game-overlay="purchase"
            data-manage={!item || undefined}
            data-guest={guest || undefined}
            onKeyDown={(event) => {
                event.stopPropagation();
                if (guest && event.key === "Escape") {
                    if (details) toggleDetails();
                    else visit.close();
                }
            }}
            onCancel={(event) => {
                event.preventDefault();
                if (details) toggleDetails();
                else visit.close();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) visit.close();
            }}
        >
            <aside>
                <header>
                    {!item ? (
                        <h2>Wallet</h2>
                    ) : (
                        <div className="brand">
                            <img
                                src="/brand/oncyber-original.svg"
                                width="24"
                                alt=""
                            />
                            <img
                                src="/brand/oncyber-wordmark-white.png"
                                width="84"
                                alt="Oncyber"
                            />
                        </div>
                    )}
                    <button
                        type="button"
                        aria-label="Close"
                        disabled={!!progress}
                        onClick={visit.close}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                {details ? (
                    <div className="body" key="details">
                        <PaymentDetails shop={shop} wallet={wallet} />
                    </div>
                ) : !item ? (
                    <WalletOverview
                        account={account}
                        loginAddress={loginAddress}
                        shop={shop}
                        view={view}
                        visit={visit}
                        title={title}
                    />
                ) : (
                    <div className="body" key="order">
                        <div className="preview">
                            <img src={cover} alt={item.name} />
                        </div>
                        <section className="purchase">
                            <div>
                                <h2>
                                    <bdi>{item.name}</bdi>
                                </h2>
                                <p>
                                    <bdi>{title}</bdi>
                                </p>
                            </div>
                            <div className="amount">{price}</div>
                        </section>
                        {guest && (
                            <section className="signin">
                                <h3>Sign in to Oncyber</h3>
                                {signIn}
                                <p>
                                    Next, choose a spending limit. Signing in
                                    won’t buy anything.
                                </p>
                            </section>
                        )}
                        {!wallet && loginAddress && !guest && (
                            <section className="wallet row">
                                <Icon name="wallet" size={20} />
                                <div>
                                    <h3>Signed-in wallet</h3>
                                    <small>{shortAddress(loginAddress)}</small>
                                </div>
                            </section>
                        )}
                        {choosing && !wallet && !loginAddress && (
                            <p>
                                Keep test dollars in your wallet. Set a Luna
                                Luna limit after connecting. Unused allowance
                                stays available here on this browser.
                            </p>
                        )}
                        {choosing && wallet && !view.funding && (
                            <SpendingLimit
                                cents={item.cents}
                                limit={limit}
                                select={setLimit}
                                disabled={!!progress}
                            />
                        )}
                        {!choosing && walletRow}
                        {revoke && (
                            <section className="allowance">
                                {item && !blocked && (
                                    <div className="row">
                                        <h3>World allowance</h3>
                                        <strong>
                                            {priceLabel(funds.remaining)} left
                                        </strong>
                                    </div>
                                )}
                                {funds.unexpectedApproval ? (
                                    <p role="alert">
                                        Purchases blocked. The limit changed or
                                        a payment is unconfirmed. Check your
                                        wallet and revoke before continuing.
                                    </p>
                                ) : (
                                    item &&
                                    !covered &&
                                    !blocked && (
                                        <p>
                                            Remove the remaining allowance to
                                            set a new limit.
                                        </p>
                                    )
                                )}
                                <ActionButton
                                    disabled={!!progress}
                                    onClick={visit.revoke}
                                >
                                    Remove allowance
                                </ActionButton>
                            </section>
                        )}
                        {!guest && wallet && !choosing && !blocked && (
                            <p>
                                {!revoke
                                    ? "Your next purchase will need your approval."
                                    : "This limit applies only to Luna Luna on this browser. Revoke it before clearing site data."}
                            </p>
                        )}
                    </div>
                )}
                <footer>
                    {details ? (
                        <ActionButton ref={navigation} onClick={toggleDetails}>
                            <Icon name="back" size={16} /> Back to{" "}
                            {item ? "checkout" : "wallet"}
                        </ActionButton>
                    ) : (
                        <>
                            {choosing && walletRow}
                            {choosing && wallet && !view.funding && (
                                <small className="privacy-note">
                                    Receipts include a game image saved only on
                                    this device.
                                </small>
                            )}
                            {view.error && <p role="alert">{view.error}</p>}
                            {progress && <p role="status">{progress}</p>}
                            {actions()}
                        </>
                    )}
                    <div className="network">
                        <small>Tempo testnet · No real money</small>
                        {!details && (
                            <button
                                ref={navigation}
                                disabled={!!progress}
                                onClick={toggleDetails}
                            >
                                Payment details{" "}
                                <Icon name="forward" size={14} />
                            </button>
                        )}
                    </div>
                </footer>
            </aside>
        </Panel>
    );
}
