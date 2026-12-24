import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";

export const Panel = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gap);
    .money {
        display: grid;
        text-align: center;
        gap: 20px;
        margin: 0 0 8px;
    }
    .value {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: clamp(46px, 7svh, 60px);
        font-weight: ${base.font.weight.medium};
        line-height: 1.2;
        letter-spacing: -0.045em;
        cursor: text;
    }
    .value > span {
        color: var(--oc-muted);
        margin-right: 3px;
    }
    .value input {
        font: inherit;
        letter-spacing: inherit;
        font-variant-numeric: tabular-nums;
        min-width: 1ch;
        max-width: calc(100% - 1ch);
        border: none;
        padding: 0;
        background: transparent;
        caret-color: ${base.color.selectionEnd};
        color: var(--oc-ink);
        border-radius: var(--oc-radius-inset);
        text-align: center;
    }
    .value input:focus-visible {
        outline: none;
    }
    .value:focus-within > span {
        color: ${base.color.selectionEnd};
    }
    .choices {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
    }
    && .choices button {
        justify-content: center;
        border-radius: 999px;
        background: var(--oc-surface);
        height: 42px;
        font-weight: ${base.font.weight.medium};
        border: 1px solid transparent;
        transition: background-color var(--oc-fast) var(--oc-ease);
    }
    && .choices button[aria-pressed="true"] {
        background: var(--oc-ink);
        color: var(--oc-panel);
    }
    && .route-row {
        display: flex;
        align-items: center;
        min-height: 70px;
        padding: 10px 16px;
        text-align: left;
        gap: 12px;
        width: 100%;
        color: var(--oc-ink);
        border-radius: var(--pad);
        transition: background-color var(--oc-fast) var(--oc-ease);
    }
    .side {
        color: var(--oc-secondary);
        font-size: ${base.font.size.md}px;
    }
    .route-text {
        display: grid;
        flex: 1;
        min-width: 0;
        font-size: 16px;
        gap: 3px;
        overflow-wrap: anywhere;
    }
    .route-text small {
        line-height: 1.25;
    }
    .route-row > svg {
        flex-shrink: 0;
    }
    && .funding-source {
        gap: 9px;
        padding-inline: 12px;
        border-radius: var(--oc-radius-card, var(--pad));
        background: var(--oc-surface);
    }
    @media (max-width: 374px), (min-width: 540px) and (max-height: 540px) {
        .funding-source .availability-label {
            display: none;
        }
    }
    @media (min-width: 540px) and (max-height: 540px) {
        .funding-source .side {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
        }
    }
    .funding-details {
        margin: -4px 4px;
        scroll-margin-block: 12px;
    }
    /* Make the full height measurable when the options open. */
    && .funding-details::details-content {
        transition: none;
    }
    .funding-details summary,
    .route-info p {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: ${base.font.size.body}px;
        color: var(--oc-secondary);
        gap: 8px;
    }
    .funding-details summary {
        min-height: 44px;
        cursor: pointer;
    }
    .funding-details[open] summary svg {
        transform: rotate(180deg);
    }
    .route-info {
        display: grid;
        gap: 4px;
    }
    .route-info p {
        padding-block: 2px;
    }
    .route-info p > * {
        color: var(--oc-ink);
        text-align: right;
    }
    .route-info bdi {
        font-family: ${base.font.mono};
    }
    && .route-info button {
        padding-inline: 4px;
        min-height: 44px;
        font-size: ${base.font.size.body}px;
        border-radius: var(--oc-radius-control);
    }
    .route-info button svg:last-child {
        margin-left: auto;
    }
    && .method {
        min-height: 44px;
        font-size: ${base.font.size.md}px;
        color: var(--oc-secondary);
        border-radius: var(--oc-radius-control);
        padding-inline: 6px;
        margin-right: -6px;
    }
    .sent {
        display: grid;
        justify-items: center;
        gap: 10px;
    }
    .networks .section {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 12px;
    }
    .networks button + .section {
        border-top: 1px solid var(--oc-line);
        margin-top: 6px;
    }
    && .networks .route-row {
        min-height: 50px;
        padding: 8px 12px;
    }
    && .networks button[aria-checked="true"] {
        background: var(--oc-surface);
    }
    && .networks button[aria-checked="true"] svg:last-child {
        color: ${base.color.selectionEnd};
    }
    @media (hover: hover) {
        .funding-details summary:hover {
            color: var(--oc-ink);
        }
        && .link:enabled:not([aria-pressed="true"]):hover {
            background: var(--oc-hover);
        }
    }
    @media (max-height: 690px) {
        .money {
            gap: 8px;
            margin-bottom: 0;
        }
        .value {
            font-size: 42px;
        }
        && .route-row {
            min-height: 60px;
            padding-block: 6px;
        }
        gap: 6px;
        && .networks .route-row {
            min-height: 44px;
        }
        && .choices button {
            height: 38px;
        }
    }
    @media (min-width: 540px) and (max-height: 540px) {
        display: contents;
        .funding-source {
            grid-column: 2;
            grid-row: 1;
            align-self: center;
        }
        .money,
        .sent {
            grid-column: 1;
            align-self: start;
        }
        .funding-details {
            grid-column: 2;
            grid-row: 2;
            align-self: start;
        }
        .networks {
            grid-column: 1/-1;
            display: grid;
            grid-template-columns: 1fr 1fr;
            column-gap: 12px;
        }
        .networks .section {
            grid-column: 1/-1;
        }
        .networks button:first-child {
            grid-column: 1/-1;
        }
        && .route-row {
            gap: 7px;
            padding-left: 10px;
        }
        .route-text {
            font-size: ${base.font.size.body}px;
        }
        .route-text small {
            font-size: ${base.font.size.sm}px;
        }
    }
    @media (max-width: 350px) {
        && .route-row {
            gap: 8px;
            padding-left: 12px;
        }
        .route-text {
            font-size: ${base.font.size.body}px;
        }
    }
`;
