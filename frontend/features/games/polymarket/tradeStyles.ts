import styled from "styled-components";
import { actionTokens as action, baseTokens as base } from "@styles/tokens";
import { Sheet } from "../commerce/mainnet/checkoutStyle";

/** The checkout's sheet, with what an order needs that a purchase doesn't. */
export const TradeSheet = styled(Sheet)`
    .content {
        margin-block: 8px auto;
        gap: 18px;
    }
    .question {
        display: grid;
        gap: 6px;
    }
    .question a {
        justify-self: start;
        color: var(--oc-secondary);
        font-size: ${base.font.size.md}px;
        text-underline-offset: 3px;
    }
    .question a:hover {
        color: var(--oc-ink);
    }
    .question small {
        color: var(--oc-muted);
    }
    h2 {
        font-size: 21px;
        line-height: 1.25;
        letter-spacing: -0.01em;
        overflow-wrap: anywhere;
    }
    .answers {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
    }
    .answers button {
        display: grid;
        gap: 2px;
        justify-items: start;
        align-content: space-between;
        min-height: 72px;
        padding: 12px 14px;
        text-align: start;
        color: var(--oc-secondary);
        background: transparent;
        border: 1px solid var(--oc-line-strong);
        border-radius: var(--oc-radius-control);
        transition: background-color var(--oc-fast) var(--oc-ease);
    }
    .answers span {
        max-width: 100%;
        font-size: ${base.font.size.md}px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .answers strong {
        font-size: 24px;
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.02em;
    }
    .answers button:hover {
        background: var(--oc-surface);
        color: var(--oc-ink);
    }
    .answers button[aria-pressed="true"] {
        color: ${base.color.white};
        background: ${base.color.accent};
        border-color: ${base.color.accent};
    }
    .sides {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        padding: 3px;
        border-radius: ${action.radius.pill}px;
        background: var(--oc-surface);
    }
    .sides button {
        min-height: 38px;
        border: 0;
        border-radius: inherit;
        color: var(--oc-secondary);
        background: transparent;
        font-size: ${base.font.size.body}px;
    }
    .sides button:hover {
        color: var(--oc-ink);
    }
    .sides button[aria-pressed="true"] {
        color: var(--oc-ink);
        background: var(--oc-hover);
    }
    .entry {
        cursor: text;
    }
    .entry input {
        max-width: 10ch;
        /* As wide as what is typed, so the sign stands beside it. */
        field-sizing: content;
    }
    .breakdown p,
    .balance-line {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: nowrap;
        gap: 16px;
    }
    .breakdown span {
        min-width: 0;
        overflow-wrap: anywhere;
    }
    .breakdown [data-main] {
        padding-top: 8px;
        border-top: 1px solid var(--oc-line);
        color: var(--oc-ink);
        font-size: 16px;
    }
    .balance-line {
        align-items: center;
        min-height: 44px;
        color: var(--oc-secondary);
        font-size: ${base.font.size.md}px;
    }
    .balance-line bdi {
        margin-inline-start: auto;
        color: var(--oc-ink);
    }
    .balance-line .suffix {
        display: flex;
    }
    ul {
        display: grid;
        gap: 12px;
        margin: 0;
        padding: 4px 0 8px;
        list-style: none;
    }
    li {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        font-size: ${base.font.size.body}px;
    }
    li > * {
        display: grid;
        min-width: 0;
    }
    li > bdi {
        flex: none;
        text-align: end;
    }
    li strong {
        font-weight: ${base.font.weight.medium};
    }
    li span small {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .placed {
        margin-block: auto;
        justify-items: center;
        text-align: center;
    }
    .placed h2 {
        font-size: 28px;
    }
    .placed .balance-line {
        width: 100%;
        border-top: 1px solid var(--oc-line);
    }
    .placed .tick {
        width: 56px;
        height: 56px;
        padding: 14px;
        border-radius: 50%;
        background: ${base.color.accent};
        fill: none;
        stroke: ${base.color.white};
        stroke-width: 2.4;
        stroke-linecap: round;
        stroke-linejoin: round;
    }
    footer {
        padding-block: 12px max(env(safe-area-inset-bottom), 20px);
    }
    footer p:empty {
        display: none;
    }
    .where {
        margin-top: 10px;
        font-size: ${base.font.size.sm}px;
        line-height: 1.45;
        text-wrap: balance;
    }
`;
