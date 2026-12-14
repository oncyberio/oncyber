import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { brandFoundation } from "@styles/brand";
import { baseTokens as base, gameTokens as game } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton, GameControl } from "../interface/gameControls";
import {
    priceLabel,
    type Storefront,
} from "../../../../games/runtime/src/storefront";
import type { Checkout, CheckoutView } from "./checkout";

const colors = game.checkout;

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
                <div className="network">
                    <span>Tempo testnet</span>
                    No real money
                </div>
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
                <Stage data-preview={!wallet || !item || undefined}>
                    <div className="sky" aria-hidden="true" />
                    <div className="title-frame">
                        <p>
                            <bdi>{title}</bdi>
                        </p>
                        {item && (
                            <h3>
                                <bdi>{item.name}</bdi>
                            </h3>
                        )}
                    </div>
                    <div className="amount">
                        {item
                            ? price
                            : priceLabel(funds?.remaining ?? 0) + " left"}
                    </div>
                </Stage>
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
                            <span className="wallet-icon">
                                <Icon name="wallet" size={21} />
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
                    <ActionButton className="primary" onClick={signIn}>
                        Sign in to Oncyber
                    </ActionButton>
                ) : !wallet ? (
                    <>
                        <ActionButton
                            className="primary"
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
                                className="primary"
                                disabled={!!progress}
                                onClick={visit.fund}
                            >
                                Add test funds to continue
                            </ActionButton>
                        ) : (
                            <ActionButton
                                className="primary"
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
    --oc-panel: ${colors.panel};
    --oc-canvas: ${colors.sky};
    --oc-surface: ${colors.tile};
    --oc-hover: ${colors.hover};
    --oc-secondary: ${colors.secondary};
    --oc-muted: ${colors.muted};
    --oc-ink: ${game.color.ink};
    --oc-accent: ${colors.highlight};
    --oc-font: ${game.font.sans};
    font-weight: 500;
    &,
    * {
        box-sizing: border-box;
    }
    position: fixed;
    inset: 16px 16px 16px auto;
    width: 404px;
    height: calc(100dvh - 32px);
    max-width: 100%;
    max-height: none;
    margin: 0;
    padding: 0;
    background: var(--oc-panel);
    color: var(--oc-ink);
    border: 1px solid var(--oc-line-strong);
    border-radius: ${base.radius.panel}px;
    box-shadow: 0 12px 48px ${colors.sky}88;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
    &[open] {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr) auto;
    }
    &::backdrop {
        background: ${colors.sky}80;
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
        background: var(--oc-canvas);
        padding: 16px 20px 8px 24px;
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
        font-weight: ${base.font.weight.bold};
    }
    h2 {
        font-weight: ${game.font.weight.banner};
        font-size: 16px;
        letter-spacing: -0.035em;
    }
    .network {
        margin-left: auto;
        flex-direction: column;
        align-items: flex-end;
        font-size: ${base.font.size.xs}px;
        color: var(--oc-muted);
        gap: 0;
        line-height: 1.4;
    }
    .network span {
        font-weight: ${base.font.weight.bold};
        font-size: ${base.font.size.sm}px;
        color: var(--oc-secondary);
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
    small {
        font-size: 12px;
        color: var(--oc-muted);
    }
    .row strong {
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
        border-radius: var(--oc-radius-control);
        border: 1px solid var(--oc-line-strong);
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
    .choices {
        margin: 12px 0;
        gap: 8px;
    }
    .choices button {
        position: relative;
        flex: 1;
        padding: 0 2px;
        min-width: 0;
        height: 46px;
        background: var(--oc-surface);
        border-radius: var(--oc-radius-control);
        border: 1px solid var(--oc-line-strong);
        font-weight: ${base.font.weight.bold};
        font-size: 15px;
    }
    .choices button[aria-pressed="true"],
    .choices button[aria-pressed="true"]:hover:not(:disabled) {
        background: ${colors.selected};
        color: var(--oc-ink);
        outline: 1px solid currentColor;
        outline-offset: 2px;
        border-color: ${base.color.line.hover};
        box-shadow: 0 3px 15px ${colors.glow}36;
    }
    .choices button[aria-pressed="true"]::before,
    .choices button[aria-pressed="true"]::after {
        content: "";
        position: absolute;
        width: 3px;
        height: 12px;
        border-radius: 4px;
        background: currentColor;
        box-shadow: 0 0 0 2px var(--oc-panel);
    }
    .choices button::before {
        left: -4px;
    }
    .choices button::after {
        right: -4px;
    }
    .choices button:focus-visible {
        box-shadow: inset 0 0 0 2px var(--oc-accent);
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
    .wallet-icon {
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        color: ${colors.highlight};
        background: ${colors.glow}24;
        border-radius: var(--oc-radius-control);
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
        color: ${colors.highlight};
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
    footer p {
        text-wrap: balance;
    }
    footer b,
    footer code {
        white-space: nowrap;
    }
    footer button {
        min-height: 46px;
        justify-content: center;
        font-weight: ${base.font.weight.bold};
        font-size: 14px;
        border-color: var(--oc-line-strong);
    }
    footer .primary,
    footer .primary:hover:not(:disabled) {
        background: ${colors.action};
        border-color: ${base.color.line.hover};
        color: var(--oc-ink);
        box-shadow: inset 0 1px 0 ${base.color.line.strong},
            0 5px 22px ${colors.glow}2e;
    }
    footer .primary:hover:not(:disabled) {
        filter: brightness(1.08);
    }
    footer .primary:active:not(:disabled) {
        filter: brightness(0.94);
    }
    @media (forced-colors: active) {
        .choices button[aria-pressed="true"] {
            outline: 3px solid Highlight;
        }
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
    @media (max-width: 360px) {
        header {
            padding-inline: 16px;
            gap: 6px;
        }
        h2 {
            font-size: 14px;
        }
        .choices button {
            font-size: 13px;
        }
    }
    @media (max-height: 820px) {
        .body {
            gap: 14px;
            padding-bottom: 12px;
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

// A self-contained backdrop for the price. Artwork and CSS from the game
// never enter this dialog. A long item or world name expands the stage.
const Stage = styled.section`
    position: relative;
    isolation: isolate;
    text-align: center;
    margin: 0 -24px;
    padding: 16px 32px 24px;
    background: radial-gradient(
            ellipse 88% 52% at 70% 91%,
            ${colors.glow}55,
            transparent
        ),
        linear-gradient(var(--oc-canvas) 3%, ${colors.tile} 92%);
    overflow: hidden;
    .sky {
        position: absolute;
        inset: 0;
        z-index: -1;
        overflow: hidden;
        background: radial-gradient(
                ellipse 65% 41% at 28% 83%,
                ${colors.horizon}22,
                transparent
            ),
            radial-gradient(
                ellipse 44% 37% at 81% 71%,
                ${colors.glow}30,
                transparent
            ),
            radial-gradient(
                    circle at 14% 44%,
                    ${base.color.line.hover} 0.6px,
                    transparent 1px
                )
                0 0 / 79px 53px,
            radial-gradient(
                    circle at 78% 19%,
                    ${base.color.line.selected} 0.7px,
                    transparent 1.3px
                )
                0 0 / 167px 101px,
            radial-gradient(
                    circle at 74% 82%,
                    ${base.color.line.strong} 0.6px,
                    transparent 1px
                )
                0 0 / 39px 37px;
    }
    .sky::before {
        content: "";
        position: absolute;
        bottom: 0;
        inset-inline: 0;
        height: 52px;
        border-top: 1px solid ${colors.horizon}aa;
        box-shadow: 0 -5px 22px ${colors.horizon}44;
        background: linear-gradient(${colors.horizon}44, transparent 22%),
            linear-gradient(${colors.rim}bb, var(--oc-panel) 82%);
    }
    .sky::after {
        content: "";
        position: absolute;
        inset: auto -10% 0;
        height: 52px;
        transform: perspective(42px) rotateX(58deg);
        transform-origin: top;
        background: linear-gradient(
                    to bottom,
                    ${game.color.rule} 1px,
                    transparent 1px
                )
                center top / 100% 9px,
            linear-gradient(to right, ${game.color.rule} 1px, transparent 1px)
                center top / 30px 100%;
        mask-image: linear-gradient(black, transparent 62%);
    }
    .title-frame {
        position: relative;
        padding: 16px 6px 24px;
        border: 1px solid ${base.color.line.strong};
        border-radius: ${base.radius.panel}px;
        background: ${colors.sky}40;
    }
    .title-frame::before,
    .title-frame::after {
        content: "";
        position: absolute;
        top: calc(50% - 8px);
        height: 16px;
        width: 3px;
        background: ${base.color.line.hover};
        border-radius: 4px;
        box-shadow: 0 0 0 3px ${colors.sky};
    }
    .title-frame::before {
        left: -2px;
    }
    .title-frame::after {
        right: -2px;
    }
    && p {
        font-size: 12px;
        font-weight: ${game.font.weight.line};
    }
    h3 {
        font-size: clamp(24px, 8vw, 33px);
        line-height: 1.06;
        text-wrap: balance;
        text-transform: uppercase;
        margin: 5px -5% 0;
        font-weight: ${game.font.weight.banner};
        letter-spacing: -0.018em;
        word-spacing: 0.06em;
        -webkit-text-stroke: 0.03em;
        transform: scaleX(0.88);
    }
    .amount {
        position: relative;
        display: inline-grid;
        place-items: center;
        min-width: 66px;
        height: 66px;
        margin-top: -14px;
        padding: 0 12px 3px;
        border-radius: 36px;
        border: 2px solid ${colors.highlight};
        color: var(--oc-ink);
        font: ${game.font.weight.banner} 32px/1 var(--oc-font);
        letter-spacing: -0.045em;
        background: linear-gradient(
            145deg,
            ${colors.glow},
            ${colors.rim} 60%,
            ${colors.glow}
        );
        text-shadow: 0 2px 2px ${colors.sky}66;
        box-shadow: inset 0 0 0 4px ${colors.rim},
            inset 0 0 0 5px ${base.color.line.hover}, 0 3px 0 ${colors.rim},
            0 4px 0 ${colors.highlight}, 0 6px 24px ${colors.glow}99;
    }
    .amount::after {
        content: "";
        position: absolute;
        width: 112%;
        height: 6px;
        border-radius: 50%;
        bottom: -17px;
        background: ${colors.sky}a6;
        box-shadow: 0 0 10px ${colors.glow};
        filter: blur(1px);
    }
    @media (max-height: 820px) {
        padding-block: 10px 20px;
        .title-frame {
            padding-block: 12px 22px;
        }
        .amount {
            height: 56px;
            min-width: 56px;
            font-size: 27px;
        }
        .amount::after {
            bottom: -14px;
        }
    }
    @media (min-height: 740px) {
        &[data-preview] {
            padding-top: 24px;
            padding-bottom: 30px;
        }
        &[data-preview] .title-frame {
            padding-block: 20px 32px;
        }
        &[data-preview] .amount {
            height: 72px;
            min-width: 72px;
            font-size: 34px;
            margin-top: -20px;
        }
    }
`;
