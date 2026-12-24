import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base } from "@styles/tokens";
import { ActionButton } from "../interface/gameControls";
import { Panel } from "../commerce/checkoutStyles";
import { buyEstimate, marketLink, type Market } from "./markets";
import type { TradingAccess } from "./regions";

const AMOUNTS = [5, 10, 25, 50];

const cents = (price: number) => {
    const c = price * 100;
    return (c < 1 || c > 99 ? c.toFixed(1) : Math.round(c)) + "¢";
};
const dollars = (n: number) =>
    "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Why orders can't be placed yet, in a visitor's words. */
export function tradeBlocker(
    access: TradingAccess | null,
    ordersOpen: boolean,
    signedIn: boolean
): string | null {
    if (access && access.trade === false) {
        if (access.reason === "blocked")
            return "Polymarket doesn’t allow trading from your country.";
        if (access.reason === "close-only")
            return "Polymarket only lets people in your country close positions, not open new ones.";
        return "We couldn’t check where you are, so trading stays off.";
    }
    if (!ordersOpen) return "Trading from Oncyber opens soon.";
    if (!signedIn) return "Sign in to Oncyber to trade with your wallet.";
    return null;
}

const Trade = styled(Panel)`
    .question {
        font-size: 20px;
        line-height: 1.3;
        font-weight: ${base.font.weight.medium};
        color: var(--title-color);
        margin: 0;
    }
    .choices,
    .amounts {
        display: grid;
        gap: 8px;
    }
    .choices {
        grid-template-columns: 1fr 1fr;
    }
    .amounts {
        grid-template-columns: repeat(4, 1fr);
    }
    .choice,
    .chip {
        min-height: 48px;
        border-radius: var(--oc-radius-inset);
        border: 1px solid var(--oc-line-strong);
        background: transparent;
        color: var(--oc-ink);
        font: inherit;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 14px;
        gap: 8px;
    }
    .chip {
        justify-content: center;
        min-height: 40px;
    }
    .choice[aria-pressed="true"],
    .chip[aria-pressed="true"] {
        background: var(--oc-ink);
        color: var(--oc-panel);
        border-color: var(--oc-ink);
    }
    .choice span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .estimate {
        display: grid;
        gap: 6px;
    }
    .estimate .row b {
        font-variant-numeric: tabular-nums;
    }
    .note {
        color: var(--oc-secondary);
    }
    a.more {
        color: var(--oc-secondary);
        font-size: ${base.font.size.sm}px;
    }
    footer {
        display: grid;
        gap: 10px;
    }
    footer > button {
        width: 100%;
    }
`;

export function TradePanel({
    market,
    access,
    ordersOpen,
    signedIn,
    onClose,
}: {
    market: Market;
    access: TradingAccess | null;
    ordersOpen: boolean;
    signedIn: boolean;
    onClose: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [side, setSide] = useState(0);
    const [amount, setAmount] = useState(10);
    useEffect(() => {
        const el = dialog.current;
        if (!el) return;
        el.showModal();
        el.focus();
        return () => el.close();
    }, []);
    const price = market.prices[side];
    const estimate = buyEstimate(amount, price);
    const blocker = tradeBlocker(access, ordersOpen, signedIn);

    return (
        <Trade
            ref={dialog}
            aria-label="Trade on Polymarket"
            data-game-overlay="purchase"
            onKeyDown={(event) => event.stopPropagation()}
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <aside>
                <header>
                    <h2>{market.category}</h2>
                    <button type="button" aria-label="Close" onClick={onClose}>
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="body">
                    <p className="question">
                        <bdi>{market.question}</bdi>
                    </p>
                    <div className="choices" role="group" aria-label="Outcome">
                        {market.outcomes.map((name, i) => (
                            <button
                                key={i}
                                type="button"
                                className="choice"
                                aria-pressed={side === i}
                                onClick={() => setSide(i)}
                            >
                                <span>
                                    <bdi>{name}</bdi>
                                </span>
                                <b>{cents(market.prices[i])}</b>
                            </button>
                        ))}
                    </div>
                    <div className="amounts" role="group" aria-label="Amount">
                        {AMOUNTS.map((n) => (
                            <button
                                key={n}
                                type="button"
                                className="chip"
                                aria-pressed={amount === n}
                                onClick={() => setAmount(n)}
                            >
                                {dollars(n)}
                            </button>
                        ))}
                    </div>
                    {estimate && (
                        <section className="estimate" aria-live="polite">
                            <div className="row">
                                <small>Shares</small>
                                <b>{estimate.shares.toFixed(2)}</b>
                            </div>
                            <div className="row">
                                <small>
                                    Pays if <bdi>{market.outcomes[side]}</bdi>
                                </small>
                                <b>{dollars(estimate.payout)}</b>
                            </div>
                            <small>
                                Estimate at the last price, before fees. Each
                                share pays $1 if it happens.
                            </small>
                        </section>
                    )}
                    <a
                        className="more"
                        href={marketLink(market)}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Rules and full order book on Polymarket
                    </a>
                </div>
                <footer>
                    {blocker && <p className="note">{blocker}</p>}
                    <ActionButton
                        $variant="white"
                        type="button"
                        disabled={!!blocker}
                    >
                        Buy <bdi>{market.outcomes[side]}</bdi> for{" "}
                        {dollars(amount)}
                    </ActionButton>
                </footer>
            </aside>
        </Trade>
    );
}
