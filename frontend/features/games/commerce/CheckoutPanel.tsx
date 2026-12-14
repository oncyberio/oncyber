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
                    <div>
                        <h3>
                            <bdi>{item?.name ?? title}</bdi>
                        </h3>
                        {item && (
                            <p>
                                <Icon name="globe" size={14} />
                                <bdi>{title}</bdi>
                            </p>
                        )}
                    </div>
                    <span className="amount">
                        {item
                            ? price
                            : priceLabel(funds?.remaining ?? 0) + " left"}
                    </span>
                </section>
                {choosing && (
                    <section>
                        <div className="row limit">
                            <h4>Spending limit</h4>
                            <span>This visit</span>
                        </div>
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
                            <strong aria-live="polite">
                                <svg
                                    aria-hidden="true"
                                    width="48"
                                    height="10"
                                    viewBox="0 0 48 10"
                                    stroke="currentColor"
                                    strokeWidth="10"
                                    strokeDasharray="2 3"
                                >
                                    <path d="M0 5h48" opacity=".22" />
                                    <line
                                        y1="5"
                                        y2="5"
                                        x2={(50 * after) / limit}
                                    />
                                </svg>
                                {priceLabel(after)}
                            </strong>
                        </div>
                    </section>
                )}
                {wallet && (
                    <section className="wallet">
                        <div className="row">
                            <span className="wallet-icon">
                                <Icon name="wallet" size={19} />
                            </span>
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
                                    ? "Automatic charges are capped at " +
                                      priceLabel(limit) +
                                      ", including this purchase. Revoke anytime in Manage."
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
                                <svg
                                    width="16"
                                    height="16"
                                    viewBox="0 0 20 20"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.7"
                                    aria-hidden="true"
                                >
                                    <rect
                                        x="3.5"
                                        y="8.5"
                                        width="13"
                                        height="10"
                                        rx="2.5"
                                    />
                                    <path d="M6 8V5.7a4 4 0 0 1 8 0V8M10 12v3" />
                                </svg>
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
                <small className="network">
                    <span>Tempo testnet</span>
                    <span aria-hidden="true">·</span>
                    No real money
                </small>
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
    --oc-ink: ${base.color.white};
    --oc-secondary: color-mix(in srgb, var(--oc-ink) 68%, var(--oc-canvas));
    --oc-muted: color-mix(in srgb, var(--oc-ink) 56%, var(--oc-canvas));
    --gutter: 26px;
    &,
    * {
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
    background: var(--oc-canvas);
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
        background: color-mix(in srgb, ${base.color.black} 40%, transparent);
    }
    ::selection {
        background: var(--oc-ink);
        color: var(--oc-canvas);
    }
    header,
    .row,
    .purchase,
    .purchase p,
    .choices,
    .scope,
    summary,
    .network {
        display: flex;
        align-items: center;
        gap: 10px;
    }
    header {
        padding: 18px var(--gutter) 6px;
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
    b,
    .amount {
        font-weight: ${base.font.weight.medium};
    }
    h2 {
        font-size: 16px;
        letter-spacing: -0.03em;
    }
    h4 {
        font-size: 14px;
        letter-spacing: -0.01em;
    }
    p,
    .remainder,
    .limit span,
    summary {
        color: var(--oc-secondary);
        font-size: 13px;
    }
    small {
        font-size: 12px;
        color: var(--oc-muted);
    }
    .row strong,
    .limit span,
    header button,
    .amount {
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
        outline: ${base.focus.width}px solid var(--oc-ink);
        outline-offset: ${base.focus.offset}px;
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
        min-height: 40px;
        transition: background var(--oc-fast), color var(--oc-fast),
            border-color var(--oc-fast);
        &:hover:not(:disabled) {
            color: var(--oc-ink);
            background: var(--oc-surface);
        }
        &:disabled {
            opacity: 0.6;
        }
    }
    .icon {
        width: 40px;
        border-radius: 50%;
        margin-right: -10px;
        &:focus-visible {
            outline: 1px solid var(--oc-muted);
            outline-offset: -3px;
        }
    }
    .body {
        min-height: 0;
        overflow: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: var(--oc-line-strong) transparent;
        padding: 0 var(--gutter);
        display: flex;
        flex-direction: column;
        gap: 24px;
    }
    .body > * {
        flex: none;
    }
    .purchase {
        padding: 26px 0 28px;
        border-bottom: 1px solid var(--oc-line-strong);
        align-items: baseline;
        gap: 18px;
    }
    .purchase > div {
        min-width: 0;
    }
    h3,
    .amount {
        font-size: 27px;
        letter-spacing: -0.03em;
        word-spacing: 0.05em;
        line-height: 1.2;
    }
    .purchase p {
        margin-top: 7px;
        gap: 6px;
    }
    .purchase svg {
        flex: none;
    }
    .choices {
        margin: 14px 0;
        gap: 8px;
    }
    .choices button {
        position: relative;
        flex: 1;
        padding: 0 2px;
        min-width: 0;
        height: 46px;
        border-radius: var(--oc-radius-control);
        border: 1px solid var(--oc-line-strong);
        font-weight: ${base.font.weight.medium};
    }
    .choices button[aria-pressed="true"] {
        color: var(--oc-ink);
        border-color: currentColor;
        background: var(--oc-surface);
    }
    .choices button[aria-pressed="true"]::before,
    .choices button[aria-pressed="true"]::after {
        content: "";
        position: absolute;
        width: 3px;
        height: 10px;
        border-radius: 3px;
        background: currentColor;
        box-shadow: 0 0 0 2px var(--oc-canvas);
    }
    .choices button::before {
        left: -2px;
    }
    .choices button::after {
        right: -2px;
    }
    .row strong {
        color: var(--oc-ink);
        font-size: 15px;
    }
    .remainder strong {
        display: flex;
        align-items: center;
        gap: 9px;
        font-size: 14px;
    }
    .wallet {
        padding: 16px 16px 4px;
        border-radius: ${base.radius.card}px;
        background: var(--oc-panel);
        border: 1px solid var(--oc-line);
    }
    .wallet-icon {
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        background: var(--oc-surface);
        border-radius: 50%;
    }
    .wallet .actions {
        margin-top: 12px;
        border-top: 1px solid var(--oc-line);
        justify-content: space-between;
    }
    .actions button {
        padding: 0 6px;
        margin-inline: -6px;
        font-size: 13px;
    }
    section > button {
        width: 100%;
        margin-top: 8px;
    }
    section > button,
    footer button {
        filter: grayscale(1);
    }
    .scope {
        align-items: flex-start;
        gap: 10px;
    }
    .scope svg {
        flex: none;
        margin-top: 1px;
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
        padding: 14px 0;
        &:focus-visible {
            outline-offset: -2px;
        }
    }
    summary:hover {
        color: var(--oc-ink);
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
        margin: 12px 0;
    }
    footer {
        padding: 18px 0 max(18px, env(safe-area-inset-bottom));
        margin-inline: var(--gutter);
        border-top: 1px solid var(--oc-line-strong);
        display: grid;
        gap: 12px;
        text-align: center;
    }
    footer p {
        text-wrap: balance;
    }
    footer button {
        min-height: 48px;
        justify-content: center;
        font-size: 14px;
    }
    footer b,
    footer code {
        white-space: nowrap;
        color: var(--oc-ink);
    }
    [role="alert"] {
        color: var(--oc-ink);
    }
    .network {
        justify-content: center;
        gap: 6px;
    }
    @media (max-width: 540px) {
        & {
            inset: 0;
            height: 100dvh;
            width: 100%;
            border-radius: 0;
            border: 0;
            --gutter: 22px;
        }
        header {
            padding-top: max(12px, env(safe-area-inset-top));
        }
        .actions button,
        .icon {
            min-height: 44px;
        }
    }
    @media (max-height: 760px) {
        .body {
            gap: 18px;
        }
        .purchase {
            padding-block: 16px 22px;
        }
        footer {
            padding-top: 14px;
            gap: 10px;
        }
    }
    @media (max-width: 360px) {
        & {
            --gutter: 18px;
        }
        h3,
        .amount {
            font-size: 23px;
        }
        .choices {
            gap: 6px;
        }
        .choices button {
            font-size: 13px;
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
