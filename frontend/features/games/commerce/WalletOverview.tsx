import { useEffect, useState } from "react";
import Icon from "@features/landing-carousel/components/Icon";
import {
    priceLabel,
    type Storefront,
} from "../../../../games/runtime/src/storefront";
import type { Checkout, CheckoutView } from "./checkout";
import { useAccountWallet } from "./accountWallet";
import {
    activity,
    activityChanged,
    activityKey,
    historySize,
    type Receipt,
} from "./walletActivity";
import preview from "./moments/preview.json";

function Copy({ value, label }: { value: string; label: string }) {
    const [status, set] = useState("");
    useEffect(() => {
        if (!status) return;
        const timer = setTimeout(() => set(""), 2000);
        return () => clearTimeout(timer);
    }, [status]);
    return (
        <button
            type="button"
            className="copy-value"
            title={value}
            aria-label={status || "Copy " + label}
            onClick={async () => {
                try {
                    await navigator.clipboard.writeText(value);
                    set("Copied");
                } catch {
                    set("Copy failed");
                }
            }}
        >
            <code>{status || value.slice(0, 6) + "…" + value.slice(-4)}</code>
            <Icon name={status === "Copied" ? "check" : "copy"} size={14} />
        </button>
    );
}

function ReceiptIcon() {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 64 56"
            fill="none"
            width="64"
            height="56"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <g transform="rotate(-10 32 28)">
                <path
                    d="M16 40V11a4 4 0 0 1 4-4h26a4 4 0 0 1 4 4v37l-5-3-4 3-5-3-5 3-5-3-5 3-5-3z"
                    fill="var(--oc-panel)"
                />
                <path d="M24 17h10m-10 6h18m-18 6h18m-6 8h6" />
            </g>
            <path d="M51 3v10M46 8h10M7 28v6m-3-3h6" />
        </svg>
    );
}

function Transaction({ row, shop }: { row: Receipt; shop: Storefront }) {
    const paid = !!row.product;
    const product =
        paid && Object.hasOwn(shop.products, row.product)
            ? shop.products[row.product]
            : null;
    const date = new Date(row.time);
    const name = paid
        ? product?.name ?? "Purchase"
        : row.cents
        ? "Allowance set"
        : "Allowance removed";
    return (
        <li>
            <details>
                <summary>
                    <span className="receipt-thumb">
                        {row.image ? (
                            <img alt="" src={row.image} loading="lazy" />
                        ) : (
                            <Icon name={paid ? "game" : "wallet"} size={21} />
                        )}
                    </span>
                    <span className="receipt-info">
                        <strong>{name}</strong>
                        <time
                            dateTime={date.toISOString()}
                            title={date.toLocaleString()}
                        >
                            {date.toLocaleString(undefined, {
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                            })}
                        </time>
                    </span>
                    <span className="receipt-value">
                        {paid
                            ? "−" + priceLabel(row.cents)
                            : row.cents
                            ? priceLabel(row.cents) + " limit"
                            : "Revoked"}
                    </span>
                    <Icon name="down" size={14} />
                </summary>
                {row.image && (
                    <img
                        alt="Game view at purchase"
                        className="receipt-photo"
                        loading="lazy"
                        src={row.image}
                    />
                )}
                <div className="row receipt-detail">
                    <small>Transaction ID</small>
                    <Copy value={row.hash} label="transaction ID" />
                </div>
            </details>
        </li>
    );
}

function Transactions({ scope, shop }: { scope?: string; shop: Storefront }) {
    const [rows, setRows] = useState<Receipt[] | null>();
    useEffect(() => {
        if (!scope) return;
        let generation = 0;
        const read = () => {
            const current = ++generation;
            activity(scope)
                .then((data) => {
                    if (current === generation) setRows(data);
                })
                .catch(() => {
                    if (current === generation) setRows(null);
                });
        };
        read();
        window.addEventListener(activityChanged, read);
        return () => {
            generation++;
            window.removeEventListener(activityChanged, read);
        };
    }, [scope]);
    return (
        <section className="transactions">
            <h3>Transactions{rows?.length ? " · " + rows.length : ""}</h3>
            {scope && rows === undefined ? (
                <p role="status">Loading transactions…</p>
            ) : scope && rows === null ? (
                <p role="status">
                    Transaction history is unavailable in this browser.
                </p>
            ) : rows?.length ? (
                <>
                    <ul>
                        {rows.map((row) => (
                            <Transaction key={row.hash} row={row} shop={shop} />
                        ))}
                    </ul>
                    <p className="history-note">
                        Last {historySize} purchases and allowance changes on
                        this browser. Game thumbnails stay on this device.
                    </p>
                </>
            ) : (
                <div className="empty-receipts">
                    <ReceiptIcon />
                    <strong>
                        {scope
                            ? "No transactions yet"
                            : "Your transaction history"}
                    </strong>
                    <p>
                        {scope
                            ? "Purchases and allowance changes will appear here on this browser."
                            : "Choose a wallet to see its activity on this browser."}
                    </p>
                </div>
            )}
        </section>
    );
}

export function WalletOverview({
    view,
    account,
    loginAddress,
    shop,
    visit,
    title,
}: {
    view: CheckoutView;
    account?: string | null;
    loginAddress?: string;
    shop: Storefront;
    visit: Checkout;
    title: string;
}) {
    const { wallet, funds, progress } = view;
    // A network prompt shouldn't hide previously confirmed purchases. This
    // preview is read-only and cannot authorize a payment or a revocation.
    const previewBalance = useAccountWallet(
        !wallet && !progress ? account || undefined : undefined,
        loginAddress,
        false
    );
    const payer = wallet ?? previewBalance?.payer;
    const address = payer?.address ?? loginAddress;
    const balance =
        funds?.balance ?? (!wallet ? previewBalance?.payer?.cents : undefined);
    const scope =
        address && account ? activityKey(account, address, shop) : undefined;
    const blocked = funds?.unexpectedApproval || view.stopped;
    const [imageFailed, fail] = useState(false);
    return (
        <div className="body wallet-overview">
            <section className="balance-cover">
                {!imageFailed && (
                    <img
                        alt=""
                        src={
                            "/api/games/releases/luna-luna-1987/" +
                            preview.base +
                            "/thumbnail.jpg"
                        }
                        onError={() => fail(true)}
                    />
                )}
                <h3>Balance · AlphaUSD</h3>
                <strong className={balance == null ? "balance-status" : ""}>
                    {balance != null
                        ? (balance / 100).toLocaleString("en-US", {
                              style: "currency",
                              currency: "USD",
                          })
                        : progress || previewBalance?.checking
                        ? "Checking balance…"
                        : address
                        ? "Balance unavailable"
                        : "Choose a wallet"}
                </strong>
            </section>
            {address && (
                <div className="payer">
                    <span className="wallet-icon">
                        <Icon name="wallet" size={20} />
                    </span>
                    <div>
                        <strong>
                            {payer?.external === false
                                ? "Browser wallet"
                                : loginAddress
                                ? "Signed-in wallet"
                                : "Your wallet"}
                        </strong>
                        <Copy
                            value={address}
                            label="wallet address"
                            key={address}
                        />
                    </div>
                    <button
                        className="icon"
                        aria-label="Refresh balance"
                        title="Refresh balance"
                        disabled={!!progress || !!previewBalance?.checking}
                        onClick={
                            wallet ? visit.refresh : previewBalance?.refresh
                        }
                    >
                        <Icon name="refresh" size={17} />
                    </button>
                    {wallet && (
                        <button
                            className="icon"
                            aria-label="Add test funds"
                            title="Add test funds"
                            disabled={!!progress || !!view.funding}
                            onClick={() => visit.fund(false)}
                        >
                            <Icon name="plus" size={18} />
                        </button>
                    )}
                </div>
            )}
            <section className="world-limit">
                <h3>World allowance</h3>
                <div className="row">
                    <strong>
                        <bdi>{title}</bdi>
                    </strong>
                    <span>
                        {blocked
                            ? "Check wallet"
                            : funds?.remaining
                            ? priceLabel(funds.remaining) + " left"
                            : funds
                            ? "No allowance"
                            : progress
                            ? "Checking…"
                            : view.walletAction === "Switch to Tempo testnet"
                            ? "Switch network to view"
                            : "Unavailable"}
                    </span>
                </div>
                {funds?.unexpectedApproval ? (
                    <p role="alert">
                        Purchases blocked. The limit changed or a payment is
                        unconfirmed. Check your wallet and revoke before
                        continuing.
                    </p>
                ) : funds ? (
                    <p>
                        {funds.remaining
                            ? "Only on this browser. Revoke before clearing site data."
                            : "You can set a limit on your next purchase."}
                    </p>
                ) : null}
                {(!!funds?.remaining || funds?.unexpectedApproval) && (
                    <button
                        className="remove-limit"
                        disabled={!!progress}
                        onClick={visit.revoke}
                    >
                        Remove allowance
                    </button>
                )}
            </section>
            <Transactions key={scope || "none"} scope={scope} shop={shop} />
        </div>
    );
}
