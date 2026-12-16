import { type ReactNode, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import ExperienceControlIcon from "@ui/components/ExperienceControlIcon";
import { ActionButton, GameControl } from "../interface/gameControls";
import {
    priceLabel,
    type Storefront,
} from "../../../../games/runtime/src/storefront";
import type { Checkout, CheckoutView } from "./checkout";
import { Panel } from "./checkoutStyles";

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
    const choices = [cents, ...[10, 25, 50, 100].filter((c) => c > cents)];
    const after = limit - cents;
    return (
        <section>
            {choices.length > 1 && (
                <>
                    <div className="row limit">
                        <h3>Spending limit</h3>
                        <small>Luna Luna</small>
                    </div>
                    <div
                        className="scale"
                        role="radiogroup"
                        aria-label="Spending limit"
                    >
                        {choices.map((c) => (
                            <label key={c}>
                                <input
                                    type="radio"
                                    name="visit-limit"
                                    checked={c === limit}
                                    disabled={disabled}
                                    onChange={() => select(c)}
                                />
                                <span>{priceLabel(c)}</span>
                            </label>
                        ))}
                        <i
                            aria-hidden="true"
                            style={{
                                width: 100 / choices.length + "%",
                                transform: `translateX(${
                                    choices.indexOf(limit) * 100
                                }%)`,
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
                        anytime in Manage.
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
                takes the displayed price from your wallet. Revoke in Manage
                before clearing site data. Reject unlimited approvals.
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
                disabled={!!progress}
                onClick={() => visit.fund(false)}
            >
                <Icon name="plus" size={18} />
            </button>
        </section>
    );

    function actions() {
        if (guest) return null;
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
                ) : (
                    <div className="body" key="order">
                        {item && (
                            <div className="preview">
                                <img src={cover} alt={item.name} />
                            </div>
                        )}
                        <section className="purchase">
                            <div>
                                <h2>
                                    <bdi>{item?.name ?? "Wallet"}</bdi>
                                </h2>
                                <p>
                                    {item ? (
                                        <bdi>{title}</bdi>
                                    ) : (
                                        <bdi>{title} allowance</bdi>
                                    )}
                                </p>
                            </div>
                            <div className="amount">
                                {item
                                    ? price
                                    : funds
                                    ? priceLabel(funds.remaining) + " left"
                                    : "—"}
                            </div>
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
                        {choosing && wallet && (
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
                        {!guest &&
                            !item &&
                            !wallet &&
                            !loginAddress &&
                            !progress && (
                                <p>
                                    Connect your wallet or use a test wallet
                                    that stays in this browser. This won’t
                                    approve any purchases.
                                </p>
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
                            {item ? "checkout" : "allowance"}
                        </ActionButton>
                    ) : (
                        <>
                            {choosing && walletRow}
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

export const TabButton = styled(GameControl)`
    position: fixed;
    z-index: 12;
    top: max(76px, calc(env(safe-area-inset-top) + 60px));
    right: 16px;
    font-variant-numeric: tabular-nums;
`;
