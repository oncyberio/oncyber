import type { ReactNode } from "react";
import styled, { keyframes } from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import {
    actionTokens as action,
    baseTokens as base,
    gameTokens as game,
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
            {paused ? "Paused" : left}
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
                <Activity
                    key={receipt.name}
                    data-receipt=""
                    role="status"
                    aria-atomic="true"
                >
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
                            {remaining && <small>{remaining}</small>}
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
                            <Icon name="wallet" size={18} />
                        </span>
                    </button>
                )}
            </Activity>
        ),
    };
}

const Limit = styled.button`
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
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
    text-shadow: ${lobby.header.textShadow};
    isolation: isolate;

    /* Pending and informational messages float directly over the world. */
    &:not([data-receipt])::before {
        content: "";
        position: absolute;
        z-index: -1;
        inset: -24px -64px -40px;
        max-width: 320px;
        margin-left: auto;
        background: radial-gradient(
            ellipse closest-side,
            ${lobby.glass.profileWash} 25%,
            ${lobby.glass.profileFade} 70%,
            transparent
        );
    }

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
        padding: 0;
        border: 0;
        background: transparent;
        font: inherit;
        color: inherit;
        text-shadow: inherit;
        cursor: pointer;
        text-align: right;
    }
    .working {
        pointer-events: none;
        font-size: ${base.font.size.md}px;
    }
    &:not([data-receipt]) button:hover .copy {
        color: ${base.color.selectionEnd};
    }
    button:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 5px;
        border-radius: var(--oc-radius-control);
    }
    .copy {
        display: grid;
        justify-items: end;
        line-height: 1.2;
        font-size: ${base.font.size.md}px;
        font-weight: ${base.font.weight.medium};
        gap: 2px;
    }
    /* Keep the price and artwork on the balance and avatar columns. */
    &[data-receipt] {
        top: calc(100% + ${base.radius.inset}px);
        width: max-content;
        min-width: 0;
        border-radius: ${action.radius.pill}px;
        -webkit-backdrop-filter: blur(${lobby.glass.blur}px);
        backdrop-filter: blur(${lobby.glass.blur}px);
        text-shadow: ${lobby.glass.textShadow};
        > button {
            padding-left: ${base.radius.card}px;
            border-radius: inherit;
            white-space: nowrap;
            background: ${lobby.glass.sheen}, ${game.glass.tint};
            box-shadow: inset 0 0 0 1px ${base.color.line.default},
                ${lobby.glass.shadow};
        }
        > button:hover {
            background-color: ${lobby.glass.profileWash};
        }
        .copy {
            min-width: 0;
            max-width: 20ch;
            margin-right: ${base.radius.inset}px;
        }
        .copy > span {
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .copy > small {
            font: ${base.font.size.xs}px / 1.1 var(--oc-mono);
            color: ${base.color.selectionEnd};
        }
        .charge {
            font: ${base.font.size.sm}px / 1.35 var(--oc-mono);
        }
    }
    .product,
    .wallet-icon {
        width: var(--portrait);
        height: var(--portrait);
        flex: none;
        display: grid;
        place-items: center;
        filter: drop-shadow(${lobby.glass.textShadow});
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
    }
`;
