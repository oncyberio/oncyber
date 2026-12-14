import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { brandFoundation } from "@styles/brand";
import { baseTokens as base } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton, GameControl } from "../interface/gameControls";
import {
    priceLabel,
    type Storefront,
} from "../../../../games/runtime/src/storefront";
import type { Checkout, CheckoutView } from "./checkout";

function Shield() {
    return (
        <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M12 2 3.8 5.4v6c0 5 4.7 9 8.2 10.6 3.5-1.6 8.2-5.6 8.2-10.6v-6Z" />
            <path d="m8.6 11.8 2.3 2.3 4.7-4.7" />
        </svg>
    );
}

const shortAddress = (address: string) =>
    address.slice(0, 6) + "…" + address.slice(-4);

export function CheckoutPanel({
    view,
    shop,
    title,
    visit,
    signIn,
}: {
    view: CheckoutView;
    shop: Storefront;
    title: string;
    visit: Checkout;
    signIn?: () => void;
}) {
    const { wallet, progress, funds } = view;
    const item = shop.products[view.product];
    const choices = [...new Set([item?.cents, 10, 25, 50, 100])].filter(
        (c) => c >= item?.cents
    );
    const [limit, setLimit] = useState(Math.max(10, item?.cents ?? 0));
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const el = dialog.current;
        el.showModal();
        return () => el.close();
    }, []);
    const blocked = funds?.unexpectedApproval || view.stopped;
    const revoke = !!funds?.remaining || funds?.unexpectedApproval;
    const covered = item && !blocked && funds?.remaining >= item.cents;
    const choosing = item && !blocked && !revoke;
    const after = (covered ? funds.remaining : limit) - (item?.cents ?? 0);
    const low = funds && funds.balance < (covered ? item?.cents : limit);
    const price = item && priceLabel(item.cents);
    return (
        <Panel
            ref={dialog}
            aria-label="Oncyber checkout"
            data-game-overlay="purchase"
            onKeyDown={(event) => event.stopPropagation()}
            onCancel={(event) => {
                event.preventDefault();
                visit.close();
            }}
            onClick={(event) => {
                if (
                    event.target === dialog.current &&
                    event.clientX < dialog.current.getBoundingClientRect().left
                )
                    visit.close();
            }}
        >
            <header>
                <img
                    src="/brand/oncyber-original.svg"
                    width="29"
                    alt="Oncyber"
                />
                <h2>{item ? "Checkout" : "World allowance"}</h2>
                <button
                    className="icon"
                    aria-label="Close"
                    disabled={!!progress}
                    onClick={visit.close}
                >
                    <Icon name="close" size={20} />
                </button>
            </header>
            <div className="body">
                <section className="purchase">
                    <div className="network">
                        <span>Tempo testnet</span> No real money
                    </div>
                    <div className="amount">
                        {item
                            ? price
                            : priceLabel(funds?.remaining ?? 0) + " left"}
                    </div>
                    {item && (
                        <h3>
                            <bdi>{item.name}</bdi>
                        </h3>
                    )}
                    <p>
                        <bdi>{title}</bdi>
                    </p>
                </section>
                {choosing && (
                    <section>
                        <h4>Spending limit for this visit</h4>
                        <div
                            className="choices"
                            role="group"
                            aria-label="Spending limit"
                        >
                            {choices.map((c) => (
                                <button
                                    key={c}
                                    disabled={!!progress}
                                    aria-pressed={c === limit}
                                    onClick={() => setLimit(c)}
                                >
                                    {priceLabel(c)}
                                </button>
                            ))}
                        </div>
                        <div className="row remainder">
                            <span>Left after this purchase</span>
                            <strong>{priceLabel(after)}</strong>
                        </div>
                    </section>
                )}
                {wallet && (
                    <section className="wallet">
                        <div className="row">
                            <Icon name="wallet" size={21} />
                            <div>
                                <h4>
                                    {wallet.external
                                        ? "External wallet"
                                        : "Test wallet"}
                                </h4>
                                <small>
                                    {wallet.external
                                        ? shortAddress(wallet.address)
                                        : "This visit only"}
                                </small>
                            </div>
                            <strong>
                                {funds ? priceLabel(funds.balance) : "—"}
                            </strong>
                        </div>
                        <div className="row actions">
                            <button disabled={!!progress} onClick={visit.fund}>
                                <Icon name="plus" size={15} />
                                Add test funds
                            </button>
                            <button
                                disabled={!!progress}
                                onClick={visit.refresh}
                            >
                                Refresh
                            </button>
                        </div>
                    </section>
                )}
                {revoke && (
                    <section>
                        {item && !blocked && (
                            <div className="row">
                                <span>World allowance</span>
                                <strong>
                                    {priceLabel(funds.remaining)} left
                                </strong>
                            </div>
                        )}
                        {funds.unexpectedApproval ? (
                            <p role="alert">
                                Purchases blocked. The wallet approval exceeds
                                your limit. Remove it before continuing.
                            </p>
                        ) : (
                            item &&
                            !covered &&
                            !blocked && (
                                <p>
                                    Remove the remaining allowance to set a new
                                    limit.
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
                <div className="scope">
                    <Shield />
                    <div>
                        <h4>
                            {choosing && !after
                                ? "One purchase only"
                                : "Only in this world"}
                        </h4>
                        <p>
                            {choosing
                                ? after
                                    ? "This world can charge up to " +
                                      priceLabel(limit) +
                                      " total, including this purchase. Revoke anytime in Manage."
                                    : "You’ll be asked again before the next purchase."
                                : wallet?.external
                                ? "Remove any unused approval here before leaving to clear it on chain."
                                : "The spending key is discarded when you leave this world."}
                        </p>
                    </div>
                </div>
                <details>
                    <summary>
                        Payment details <Icon name="chevron" size={16} />
                    </summary>
                    <small>Paid to</small>
                    <code>{shop.recipient}</code>
                    {wallet && (
                        <>
                            <small>Your wallet</small>
                            <code>{wallet.address}</code>
                            <small>Oncyber spender for this visit</small>
                            <code>{wallet.spender}</code>
                        </>
                    )}
                    <p>
                        Test AlphaUSD on Tempo Moderato. Reject unlimited
                        approvals and requests to sign messages.
                    </p>
                </details>
            </div>
            <footer>
                {view.error && <p role="alert">{view.error}</p>}
                {progress && <p role="status">{progress}</p>}
                {signIn ? (
                    <ActionButton $variant="white" onClick={signIn}>
                        Sign in to Oncyber
                    </ActionButton>
                ) : !wallet ? (
                    <>
                        <ActionButton
                            $variant="white"
                            disabled={!!progress}
                            onClick={() => visit.connect(false)}
                        >
                            Fund a test wallet
                        </ActionButton>
                        <ActionButton
                            disabled={!!progress}
                            onClick={() => visit.connect(true)}
                        >
                            Connect external wallet
                        </ActionButton>
                    </>
                ) : choosing || covered ? (
                    <>
                        {choosing && wallet.external && !low && (
                            <p>
                                Approve exactly{" "}
                                <b>{(limit / 100).toFixed(2)} AlphaUSD</b> for{" "}
                                <code>{shortAddress(wallet.spender)}</code>.
                            </p>
                        )}
                        {low ? (
                            <ActionButton
                                $variant="white"
                                disabled={!!progress}
                                onClick={visit.fund}
                            >
                                Add test funds to continue
                            </ActionButton>
                        ) : (
                            <ActionButton
                                $variant="white"
                                disabled={!!progress || !funds}
                                onClick={
                                    covered
                                        ? visit.resume
                                        : () => visit.approve(limit)
                                }
                            >
                                {covered
                                    ? "Buy for " + price
                                    : "Allow " +
                                      priceLabel(limit) +
                                      " and buy for " +
                                      price}
                            </ActionButton>
                        )}
                    </>
                ) : (
                    <ActionButton disabled={!!progress} onClick={visit.close}>
                        Done
                    </ActionButton>
                )}
            </footer>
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

const Panel = styled.dialog`
    ${brandFoundation}
    &, * {
        box-sizing: border-box;
    }
    position: fixed;
    inset: 16px 16px 16px auto;
    width: 396px;
    height: calc(100dvh - 32px);
    max-width: 100%;
    max-height: none;
    margin: 0;
    padding: 0;
    background: var(--oc-panel);
    color: var(--oc-ink);
    border: 1px solid var(--oc-line-strong);
    border-radius: ${base.radius.panel}px;
    box-shadow: var(--oc-shadow);
    overflow: hidden;
    font-variant-numeric: tabular-nums;
    &[open] {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr) auto;
    }
    &::backdrop {
        background: ${base.color.black}66;
    }
    header,
    .row,
    .choices,
    .scope,
    summary,
    .network {
        display: flex;
        align-items: center;
        gap: 10px;
    }
    header {
        padding: 16px 20px 0 24px;
    }
    h2,
    h3,
    h4,
    p {
        margin: 0;
        overflow-wrap: anywhere;
    }
    h2,
    h3,
    h4,
    strong,
    b {
        font-weight: ${base.font.weight.medium};
    }
    h2,
    h3 {
        font-size: 18px;
        letter-spacing: -0.02em;
    }
    h4 {
        font-size: 14px;
    }
    p,
    .remainder,
    summary {
        color: var(--oc-secondary);
        font-size: 13px;
    }
    small,
    .network {
        font-size: 12px;
        color: var(--oc-muted);
    }
    .row strong,
    header button {
        margin-left: auto;
        white-space: nowrap;
    }
    button,
    summary {
        cursor: pointer;
    }
    button:disabled {
        cursor: default;
    }
    button:focus-visible,
    summary:focus-visible {
        outline: 2px solid var(--oc-accent);
        outline-offset: -2px;
    }
    .icon,
    .choices button,
    .actions button {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        background: transparent;
        font: inherit;
        color: var(--oc-secondary);
        border: 0;
        border-radius: var(--oc-radius-inset);
        min-height: 38px;
        &:hover:not(:disabled) {
            color: var(--oc-ink);
            background: var(--oc-hover);
        }
    }
    .icon {
        width: 38px;
        border-radius: 50%;
        background: var(--oc-surface);
    }
    .body {
        min-height: 0;
        overflow: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: var(--oc-line-strong) transparent;
        padding: 0 24px 18px;
        display: flex;
        flex-direction: column;
        gap: 20px;
    }
    .body > * {
        flex: none;
    }
    .purchase {
        text-align: center;
        padding: 10px 0 22px;
        border-bottom: 1px solid var(--oc-line-strong);
    }
    .network {
        justify-content: center;
        gap: 8px;
    }
    .network span {
        border-radius: 99px;
        padding: 3px 9px;
        background: var(--oc-surface);
        color: var(--oc-secondary);
    }
    .amount {
        font-size: 52px;
        line-height: 1.15;
        letter-spacing: -0.05em;
        margin: 12px 0 4px;
    }
    .choices {
        margin-top: 10px;
        padding: 4px;
        border-radius: var(--oc-radius-control);
        background: var(--oc-canvas);
        gap: 2px;
    }
    .choices button {
        flex: 1;
        padding: 0 3px;
        min-width: 0;
    }
    .choices button[aria-pressed="true"] {
        color: var(--oc-paper-ink);
        background: var(--oc-paper);
    }
    .choices button[aria-pressed="true"]:hover:not(:disabled) {
        color: var(--oc-paper-ink);
        background: var(--oc-paper);
    }
    .remainder {
        margin-top: 10px;
    }
    .row strong {
        color: var(--oc-ink);
        font-size: 15px;
    }
    .wallet {
        border: 1px solid var(--oc-line);
        background: var(--oc-surface);
        padding: 14px 16px 4px;
        border-radius: ${base.radius.card}px;
    }
    .wallet .actions {
        border-top: 1px solid var(--oc-line-strong);
        margin-top: 10px;
        justify-content: space-between;
    }
    .actions button {
        padding: 0;
        font-size: 13px;
    }
    section > button {
        width: 100%;
        margin-top: 8px;
    }
    .scope {
        align-items: flex-start;
        gap: 12px;
    }
    .scope svg {
        flex: none;
        margin-top: 1px;
        color: ${base.color.selectionStart};
    }
    .scope p {
        margin-top: 4px;
    }
    details {
        margin-top: auto;
    }
    summary {
        justify-content: space-between;
        list-style: none;
        padding: 6px 0;
    }
    summary::-webkit-details-marker {
        display: none;
    }
    details[open] svg {
        transform: rotate(180deg);
    }
    details small {
        display: block;
        margin-top: 10px;
    }
    code {
        font-family: var(--oc-mono);
        font-size: 12px;
        overflow-wrap: anywhere;
    }
    details p {
        margin-top: 12px;
    }
    footer {
        padding: 16px 24px max(20px, env(safe-area-inset-bottom));
        border-top: 1px solid var(--oc-line-strong);
        display: grid;
        gap: 10px;
        text-align: center;
    }
    footer button {
        min-height: 46px;
        justify-content: center;
    }
    footer b,
    [role="alert"] {
        color: var(--oc-ink);
    }
    @media (max-width: 540px) {
        & {
            inset: 0;
            height: 100dvh;
            width: 100%;
            border-radius: 0;
            border: 0;
        }
        header {
            padding-top: max(12px, env(safe-area-inset-top));
        }
        .choices button,
        .actions button {
            min-height: 44px;
        }
    }
    @media (max-height: 820px) {
        .body {
            gap: 14px;
            padding-bottom: 12px;
        }
        .amount {
            font-size: 44px;
            margin-top: 6px;
        }
        .purchase {
            padding: 4px 0 14px;
        }
        footer {
            padding-top: 12px;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        &[open] {
            animation: checkout-in var(--oc-enter) var(--oc-ease);
        }
        @keyframes checkout-in {
            from {
                transform: translateX(100%);
            }
        }
    }
`;
