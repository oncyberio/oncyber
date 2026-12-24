import type { ReactNode } from "react";
import styled, { keyframes } from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import {
    actionTokens as action,
    baseTokens as base,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { CENTS, catalog } from "./terms";
import items from "../checkoutItems.json";
import { commerceTokens as commerce } from "@styles/tokens/commerce";
import { feeText, remainingText } from "./display";
import { OrbitBolt } from "./OrbitBolt";
import type { State } from "./visit";

// Presentation only. The account header never gets the payer, receipt
// hash or a signing capability. Manage opens the host wallet sheet.
export type WalletActivity = {
    row: ReactNode;
    paid?: boolean;
    automatic?: boolean;
    fee?: string;
};

export function walletActivity(
    view: State,
    manage: () => void
): WalletActivity | undefined {
    const { purchase, grant, busy, notice, restoreProblem, personal, paused } =
        view;
    const fee = view.embedded && purchase && feeText(purchase.fee);
    if (purchase)
        return {
            paid: !!view.embedded,
            automatic: purchase.automatic,
            fee,
            row: (
                <Activity
                    key="paid"
                    data-receipt=""
                    role="status"
                    aria-atomic="true"
                >
                    <button
                        type="button"
                        onClick={manage}
                        title="Manage wallet"
                        aria-label={`Lemonade paid · ${CENTS}¢${
                            fee ? ", fee " + fee : ""
                        }. Manage wallet`}
                    >
                        <span className="copy">
                            <span className="drink">
                                {catalog.lemonade.name}
                            </span>
                            <span className="paid">
                                <svg
                                    viewBox="0 0 14 14"
                                    width="14"
                                    height="14"
                                    aria-hidden="true"
                                >
                                    <path
                                        d="M2.5 7.4 5.6 10.4 11.8 3.8"
                                        pathLength="1"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                                Paid {CENTS}¢
                            </span>
                        </span>
                        <span className="product">
                            <img
                                src={"/" + items.products.lemonade.image}
                                alt=""
                            />
                        </span>
                    </button>
                </Activity>
            ),
        };
    if (grant && !busy && !notice) {
        const left = remainingText(grant.remaining);
        const label = paused
            ? "Auto-pay paused"
            : "Auto-pay, " + left + " left";
        return {
            row: (
                <Activity
                    role="status"
                    aria-atomic="true"
                    data-limit={paused ? "paused" : "active"}
                >
                    <button
                        type="button"
                        onClick={manage}
                        title="Manage wallet"
                        aria-label={label + ". Manage wallet"}
                    >
                        <OrbitBolt size={19} />
                        {paused ? (
                            "Auto-pay paused"
                        ) : (
                            <span>
                                {left} <span>left</span>
                            </span>
                        )}
                    </button>
                </Activity>
            ),
        };
    }
    const label =
        busy ||
        notice ||
        (restoreProblem
            ? "Check auto-pay"
            : personal?.sweep
            ? "Auto cash-out"
            : "");
    if (!label) return;
    return {
        row: (
            <Activity role="status">
                {busy ? (
                    <span className="working">{busy}</span>
                ) : (
                    <button
                        type="button"
                        onClick={manage}
                        title="Manage wallet"
                    >
                        <span className="copy">{label}</span>
                        <span className="wallet-icon">
                            <Icon
                                name={notice ? "check" : "wallet"}
                                size={18}
                            />
                        </span>
                    </button>
                )}
            </Activity>
        ),
    };
}

const tuck = keyframes`
    to { opacity: 0; transform: translateY(-25%) scale(.97); }
`;
const appear = keyframes`
    0% { opacity: 0; transform: translateY(-45%) scale(.94); }
    65% { opacity: 1; transform: translateY(2px) scale(1.01); }
    100% { transform: none; }
`;
const tip = keyframes`
    0% { transform: scale(.54) rotate(-30deg); }
    58% { transform: scale(1.12) rotate(9deg); }
    100% { transform: none; }
`;
const check = keyframes`
    from { stroke-dashoffset: 1; }
    to { stroke-dashoffset: 0; }
`;
const Activity = styled.div`
    position: absolute;
    top: calc(100% + ${base.radius.control}px);
    right: 0;
    width: 100%;
    min-width: calc(var(--portrait) + var(--profile-gap) + 116px);
    max-width: calc(100vw - 48px);
    pointer-events: none;
    font-variant-numeric: tabular-nums;
    color: ${lobby.color.ink};
    text-shadow: none;

    > button,
    .working {
        pointer-events: auto;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: var(--profile-gap);
        width: 100%;
        box-sizing: border-box;
        min-height: var(--portrait);
        padding: 0 0 0 ${base.radius.card}px;
        border: 0;
        border-radius: ${action.radius.pill}px;
        background: ${lobby.glass.sheen}, ${lobby.control.notice};
        box-shadow: inset 0 0 0 1px ${base.color.line.default},
            ${lobby.glass.shadow};
        font: inherit;
        color: inherit;
        cursor: pointer;
        text-align: right;
    }
    .working {
        pointer-events: none;
        padding: 0 ${base.radius.control}px;
        justify-content: center;
        font-size: ${base.font.size.md}px;
    }
    button:hover,
    button:focus-visible {
        box-shadow: inset 0 0 0 1px ${base.color.line.hover},
            ${lobby.glass.shadow};
    }
    &[data-limit] {
        top: calc(100% + ${base.radius.inset}px);
        width: max-content;
        min-width: 0;
        > button {
            min-height: 30px;
            padding: 0 12px 0 8px;
            gap: 6px;
            white-space: nowrap;
            font-size: ${base.font.size.md}px;
            font-weight: ${base.font.weight.medium};
            font-variant-numeric: tabular-nums;
            line-height: 1;
        }
        svg {
            color: ${base.color.selectionEnd};
        }
        span span,
        &[data-limit="paused"] svg {
            color: ${lobby.color.tooltipInk};
            font-weight: ${base.font.weight.regular};
        }
        @media (pointer: coarse) {
            button::after {
                content: "";
                position: absolute;
                inset: -7px 0;
            }
        }
    }
    .copy {
        display: grid;
        justify-items: end;
        line-height: 1.2;
        font-size: ${base.font.size.md}px;
        font-weight: ${base.font.weight.medium};
        gap: 2px;
    }
    .paid {
        display: flex;
        align-items: center;
        gap: 3px;
        font: ${base.font.size.xs}px / 1.15 var(--oc-mono);
        color: ${lobby.color.live};
    }
    .product,
    .wallet-icon {
        width: var(--portrait);
        height: var(--portrait);
        flex: none;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: ${base.color.line.subtle};
    }
    .product {
        background: radial-gradient(
            circle at 35% 20%,
            ${base.color.paper},
            ${base.color.selectionEnd} 75%
        );
        box-shadow: inset 0 0 0 1px ${base.color.line.selected};
    }
    img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
        filter: drop-shadow(${lobby.glass.textShadow});
    }
    @media (max-width: ${base.breakpoint.compact}px) {
        .copy {
            font-size: ${base.font.size.sm}px;
            gap: 0;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        transform-origin: top right;
        animation: ${appear} calc(2 * var(--oc-standard)) var(--oc-ease) both;
        &[data-receipt] {
            animation: ${appear} calc(2 * var(--oc-standard)) var(--oc-ease)
                    both,
                ${tuck} var(--oc-standard) var(--oc-ease)
                    calc(
                        var(--receipt-time, ${commerce.receiptMs}ms) -
                            var(--oc-standard)
                    )
                    forwards;
        }
        img {
            animation: ${tip} calc(2 * var(--oc-enter)) var(--oc-ease) both;
        }
        path[pathLength] {
            stroke-dasharray: 1;
            animation: ${check} var(--oc-enter) var(--oc-ease)
                var(--oc-standard) both;
        }
    }
`;
