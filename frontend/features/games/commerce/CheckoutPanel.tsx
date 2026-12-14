import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";
import { ActionButton, GameControl } from "../interface/gameControls";
import {
    priceLabel,
    type Storefront,
} from "../../../../games/runtime/src/storefront";
import type { Checkout, CheckoutView } from "./checkout";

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
    const revoke = !!funds?.remaining;
    const covered = item && funds?.remaining >= item.cents;
    return (
        <Panel
            ref={dialog}
            aria-label="World purchases"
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
                <span>Tempo testnet</span>
                <ActionButton
                    $shape="pill"
                    disabled={!!progress}
                    onClick={visit.close}
                >
                    Close
                </ActionButton>
            </header>
            <h2>{title}</h2>
            {item && (
                <section className="row">
                    <b>{item.name}</b>
                    <b>{priceLabel(item.cents)}</b>
                </section>
            )}
            <section>
                <div className="row">
                    <b>
                        {wallet?.external ? "External wallet" : "Test wallet"}
                    </b>
                    <strong>{funds ? priceLabel(funds.balance) : "—"}</strong>
                </div>
                {wallet ? (
                    <>
                        <code>{wallet.address}</code>
                        <div className="row">
                            <ActionButton
                                disabled={!!progress}
                                onClick={visit.fund}
                            >
                                Add test funds
                            </ActionButton>
                            <ActionButton
                                disabled={!!progress}
                                onClick={visit.refresh}
                            >
                                Refresh
                            </ActionButton>
                        </div>
                    </>
                ) : (
                    <p>
                        Try the counter with free test tokens. A temporary
                        wallet lasts for this visit only.
                    </p>
                )}
            </section>
            {signIn ? (
                <ActionButton $variant="blue" onClick={signIn}>
                    Sign in to Oncyber
                </ActionButton>
            ) : !wallet ? (
                <>
                    <ActionButton
                        disabled={!!progress}
                        $variant="white"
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
            ) : (
                <section>
                    <div className="row">
                        <b>World allowance</b>
                        {funds && (
                            <strong>{priceLabel(funds.remaining)} left</strong>
                        )}
                    </div>
                    {revoke ? (
                        <ActionButton
                            disabled={!!progress}
                            onClick={visit.revoke}
                        >
                            Remove allowance
                        </ActionButton>
                    ) : (
                        item &&
                        !view.stopped && (
                            <div
                                className="choices"
                                role="group"
                                aria-label="Spending limit"
                            >
                                {choices.map((c) => (
                                    <ActionButton
                                        key={c}
                                        disabled={!!progress}
                                        aria-pressed={c === limit}
                                        $variant={
                                            c === limit ? "white" : "outline"
                                        }
                                        onClick={() => setLimit(c)}
                                    >
                                        {priceLabel(c)}
                                    </ActionButton>
                                ))}
                            </div>
                        )
                    )}
                    {item && revoke && !covered && (
                        <p>
                            Remove the remaining allowance to set a new limit
                            for this item.
                        </p>
                    )}
                    <p>
                        This world can charge for items automatically up to your
                        limit during this visit.{" "}
                        {wallet.external
                            ? "Remove any unused allowance here before leaving to clear it on chain."
                            : "Remove the allowance at any time."}
                    </p>
                    <small>Paid to</small>
                    <code>{shop.recipient}</code>
                </section>
            )}
            {progress && <p role="status">{progress}</p>}
            {view.error && <p role="alert">{view.error}</p>}
            {wallet && covered && !view.stopped && (
                <ActionButton
                    disabled={!!progress || funds.balance < item.cents}
                    $variant="white"
                    onClick={visit.resume}
                >
                    {funds.balance < item.cents
                        ? "Add test funds to continue"
                        : "Buy for " + priceLabel(item.cents)}
                </ActionButton>
            )}
            {wallet && item && !revoke && !view.stopped && (
                <ActionButton
                    $variant="white"
                    disabled={!!progress || !funds || funds.balance < limit}
                    onClick={() => visit.approve(limit)}
                >
                    {funds && funds.balance < limit
                        ? "Add test funds to continue"
                        : "Allow " +
                          priceLabel(limit) +
                          " and buy for " +
                          priceLabel(item.cents)}
                </ActionButton>
            )}
            <footer>AlphaUSD · No real money</footer>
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
    box-sizing: border-box;
    position: fixed;
    inset: 0 0 0 auto;
    margin: 0;
    width: min(100%, 392px);
    height: 100dvh;
    max-height: 100%;
    max-width: 100%;
    padding: max(20px, env(safe-area-inset-top)) 24px
        max(20px, env(safe-area-inset-bottom));
    background: ${landing.color.panel};
    color: ${base.color.ink};
    border: 0;
    border-left: 1px solid ${landing.color.line};
    font: ${base.font.size.body}px / 1.5 ${base.font.sans};
    overflow-y: auto;
    overscroll-behavior: contain;
    &[open] {
        display: flex;
        flex-direction: column;
        gap: 16px;
    }
    &::backdrop {
        background: ${base.color.black}80;
    }
    header,
    .row,
    .choices {
        display: flex;
        align-items: center;
        gap: 8px;
        justify-content: space-between;
    }
    h2 {
        margin: 8px 0 0;
        font-size: 24px;
        font-weight: ${base.font.weight.medium};
        overflow-wrap: anywhere;
    }
    header span,
    footer,
    small,
    code {
        font: ${base.font.size.xs}px / 1.5 ${base.font.mono};
        color: ${base.color.secondary};
        overflow-wrap: anywhere;
    }
    header span {
        text-transform: uppercase;
        letter-spacing: 0.06em;
    }
    section {
        display: grid;
        gap: 12px;
        padding: 16px;
        background: ${landing.color.surface};
        border-radius: ${base.radius.card}px;
    }
    strong {
        font-family: ${base.font.mono};
        font-weight: ${base.font.weight.regular};
        white-space: nowrap;
    }
    b {
        font-weight: ${base.font.weight.medium};
        overflow-wrap: anywhere;
    }
    p {
        margin: 0;
        color: ${base.color.secondary};
    }
    [role="alert"] {
        color: ${base.color.ink};
    }
    button {
        min-height: 44px;
    }
    .choices {
        flex-wrap: wrap;
    }
    .choices button {
        flex: 1;
        padding-inline: 8px;
    }
    footer {
        margin-top: auto;
        text-align: center;
    }
    @media (prefers-reduced-motion: no-preference) {
        &[open] {
            animation: slide-in ${base.motion.enter}ms ${base.motion.ease};
        }
        @keyframes slide-in {
            from {
                transform: translateX(100%);
            }
        }
    }
`;
