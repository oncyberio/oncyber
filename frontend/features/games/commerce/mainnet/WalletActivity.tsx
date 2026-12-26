import { useEffect, useState, type ReactNode } from "react";
import styled, { keyframes } from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import {
    actionTokens as action,
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { CENTS } from "./terms";
import items from "../checkoutItems.json";
import { commerceTokens as commerce } from "@styles/tokens/commerce";
import { balanceText, feeText } from "./display";
import { OrbitBolt } from "./OrbitBolt";
import type { State } from "./visit";

// Presentation only. The account header never gets the payer, receipt
// hash or a signing capability. Manage opens the host wallet sheet.
export type WalletActivity = {
    limit?: ReactNode;
    row?: ReactNode;
    paid?: boolean;
    automatic?: boolean;
    fee?: string;
};

export function walletActivity(
    view: State,
    manage: () => void
): WalletActivity | undefined {
    const { purchase, grant, notice, restoreProblem, personal, paused } = view;
    const fee = view.embedded && purchase && feeText(purchase.fee);
    const left = grant && balanceText(grant.remaining) + "$ left";
    const limit = grant && (
        <Limit
            type="button"
            data-limit={paused ? "paused" : "active"}
            onClick={manage}
            title="Manage auto-pay"
            aria-label={
                (paused ? "Auto-pay paused" : "Auto-pay, " + left) +
                ". Manage wallet"
            }
            aria-live="polite"
        >
            <OrbitBolt size={17} />
            {paused ? (
                "Paused"
            ) : (
                <Allowance key={String(grant.remaining)} left={left} />
            )}
        </Limit>
    );
    if (purchase) {
        const { bird } = purchase;
        const remaining = !paused && left;
        const receipt = bird
            ? {
                  label: `${bird.name} collected${
                      bird.price ? " · " + bird.price : ""
                  }`,
                  name: bird.name,
                  charge: bird.price ? "−" + bird.price : "Collected",
                  image: bird.image,
              }
            : {
                  label: `Lemonade paid · ${CENTS}¢${
                      fee ? ", fee " + fee : ""
                  }`,
                  name: "Lemonade",
                  charge: `−${CENTS}¢`,
                  image: "/" + items.products.lemonade.image,
              };
        return {
            limit,
            paid: !!view.embedded,
            automatic: purchase.automatic,
            fee,
            row: (
                <Activity data-receipt="" role="status" aria-atomic="true">
                    <button
                        type="button"
                        onClick={manage}
                        title="Manage wallet"
                        aria-label={
                            receipt.label +
                            (remaining ? ". Auto-pay, " + remaining : "") +
                            ". Manage wallet"
                        }
                    >
                        <span className="copy">
                            <span>{receipt.name}</span>
                        </span>
                        <span className="charge">{receipt.charge}</span>
                        <span
                            className="product"
                            data-portrait={!!bird || undefined}
                        >
                            {receipt.image ? (
                                <img src={receipt.image} alt="" />
                            ) : (
                                <Icon name="check" size={18} />
                            )}
                        </span>
                    </button>
                </Activity>
            ),
        };
    }
    // A bird on its way is only mentioned while there is no other news.
    const busy = view.busy || (!notice && view.birdStatus);
    const label =
        busy ||
        notice ||
        (restoreProblem
            ? "Check auto-pay"
            : personal?.sweep
            ? "Auto cash-out"
            : "");
    if (!label) return limit ? { limit } : undefined;
    return {
        limit,
        row: (
            <Activity
                role="status"
                aria-atomic="true"
                data-pending={!!busy || undefined}
            >
                {busy ? (
                    <span className="working">
                        <span className="copy">{busy}</span>
                        <span className="wallet-icon">
                            <Icon name="wallet" size={17} />
                        </span>
                        <span className="progress-rim" aria-hidden="true" />
                    </span>
                ) : (
                    <button
                        type="button"
                        onClick={manage}
                        title="Manage wallet"
                    >
                        <span className="copy">{label}</span>
                        <span className="wallet-icon">
                            <Icon name="wallet" size={18} />
                        </span>
                    </button>
                )}
            </Activity>
        ),
    };
}

/** Only mount on grant, resume or a changed allowance. Re-rendering the
 * surrounding game, including for a pending payment, never restarts it. */
function Allowance({ left }: { left: string }) {
    const [recent, setRecent] = useState(true);
    useEffect(() => {
        const timeout = window.setTimeout(() => setRecent(false), 4200);
        return () => window.clearTimeout(timeout);
    }, []);
    return (
        <span data-recent={recent || undefined} aria-hidden="true">
            {left}
        </span>
    );
}

const Limit = styled.button`
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0;
    &[data-limit="paused"] {
        gap: 4px;
    }
    > span {
        overflow: hidden;
        opacity: 0;
        max-width: 0;
        margin-left: 0;
        @media (prefers-reduced-motion: no-preference) {
            transition: opacity var(--oc-standard) var(--oc-ease),
                max-width var(--oc-enter) var(--oc-ease),
                margin-left var(--oc-enter) var(--oc-ease);
        }
    }
    > span[data-recent],
    &:focus-visible > span {
        opacity: 1;
        max-width: 24ch;
        margin-left: 4px;
    }
    @media (hover: hover) {
        &:hover > span {
            opacity: 1;
            max-width: 24ch;
            margin-left: 4px;
        }
    }
    padding: 0;
    border: 0;
    background: none;
    color: ${lobby.color.noticeInk};
    text-shadow: ${lobby.header.textShadow};
    cursor: pointer;
    white-space: nowrap;
    font: ${base.font.size.sm}px / 1.35 var(--oc-mono);
    font-variant-numeric: tabular-nums;
    svg {
        flex: none;
        color: ${base.color.selectionEnd};
        filter: drop-shadow(${lobby.glass.textShadow});
    }
    &[data-limit="paused"] svg {
        color: ${lobby.color.tooltipInk};
    }
    &:hover,
    &:focus-visible {
        color: ${base.color.selectionEnd};
    }
`;

const tuck = keyframes`
    to { opacity: 0; transform: translateY(-35%) scale(.96); visibility: hidden; }
`;
const appear = keyframes`
    0% { opacity: 0; transform: translateY(-45%) scale(.96); }
    70% { opacity: 1; transform: translateY(1px); }
    100% { transform: none; }
`;
const tip = keyframes`
    0% { transform: scale(.72) rotate(-16deg); }
    60% { transform: scale(1.06) rotate(4deg); }
    100% { transform: none; }
`;
const orbit = keyframes`
    from { transform: rotate(-90deg); }
    to { transform: rotate(270deg); }
`;

const Activity = styled.div`
    position: absolute;
    top: calc(100% + ${base.radius.inset}px);
    right: 0;
    width: max-content;
    min-width: min(188px, 100vw - 48px);
    max-width: min(310px, 100vw - 48px);
    pointer-events: none;
    color: ${base.color.white};
    font: ${base.font.weight.medium} ${base.font.size.body}px / 1.2
        var(--oc-font);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.015em;
    text-shadow: none;
    border-radius: ${action.radius.pill}px;
    background: ${lobby.chat.tint};
    box-shadow: inset 0 0 0 1px ${base.color.line.strong}, ${lobby.glass.shadow};
    -webkit-backdrop-filter: blur(${lobby.glass.blur}px);
    backdrop-filter: blur(${lobby.glass.blur}px);
    @media (prefers-reduced-transparency: reduce) {
        background: ${base.color.frame};
    }

    > button,
    .working {
        display: flex;
        align-items: center;
        gap: ${base.radius.inset}px;
        width: 100%;
        box-sizing: border-box;
        min-height: 44px;
        padding: 4px 4px 4px ${base.radius.card}px;
        border: 0;
        border-radius: inherit;
        background: transparent;
        color: inherit;
        font: inherit;
        letter-spacing: inherit;
        text-align: left;
    }
    > button {
        pointer-events: auto;
        cursor: pointer;
        &:hover {
            background: ${base.color.line.subtle};
        }
        &:focus-visible {
            outline: 2px solid var(--oc-ink);
            outline-offset: 3px;
        }
    }

    /* A thin moving reflection follows the perimeter. The mask keeps
       the text and artwork completely still, even when the label wraps. */
    .progress-rim {
        position: absolute;
        inset: 0;
        overflow: hidden;
        border-radius: inherit;
        padding: 1.5px;
        box-sizing: border-box;
        pointer-events: none;
        box-shadow: inset 0 0 0 1px ${landing.console.active};
        @supports (mask-composite: exclude) {
            box-shadow: none;
            mask: linear-gradient(white 0 0) content-box,
                linear-gradient(white 0 0);
            mask-composite: exclude;
            &::before {
                content: "";
                position: absolute;
                width: 120%;
                aspect-ratio: 1;
                top: 50%;
                left: 50%;
                translate: -50% -50%;
                background: conic-gradient(
                    from 80deg,
                    transparent 54%,
                    ${landing.console.active} 88%,
                    ${base.color.white} 95%,
                    transparent 100%
                );
            }
        }
    }
    .copy {
        display: grid;
        flex: 1;
        min-width: 0;
        gap: 2px;
        overflow-wrap: anywhere;
    }
    .copy > span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .charge {
        color: ${landing.console.active};
        white-space: nowrap;
    }
    .product,
    .wallet-icon {
        width: 36px;
        height: 36px;
        flex: none;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: ${base.color.line.subtle};
    }
    img {
        display: block;
        width: 86%;
        height: 86%;
        object-fit: contain;
    }
    /* A bird fills its place, as the visitor's own portrait does above it. */
    [data-portrait] img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: 50%;
    }
    @media (max-width: ${base.breakpoint.compact}px) {
        .copy {
            font-size: ${base.font.size.sm}px;
            gap: 0;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        .progress-rim::before {
            animation: ${orbit} 1.85s cubic-bezier(0.42, 0.28, 0.58, 0.72)
                infinite;
        }
        transform-origin: top right;
        animation: ${appear} calc(2 * var(--oc-standard)) var(--oc-ease) both;
        &[data-receipt] {
            animation: ${tuck} var(--oc-standard) var(--oc-ease)
                calc(
                    var(--receipt-time, ${commerce.receiptMs}ms) -
                        var(--oc-standard)
                )
                forwards;
        }
        img {
            animation: ${tip} calc(2 * var(--oc-enter)) var(--oc-ease) both;
        }
    }
`;
