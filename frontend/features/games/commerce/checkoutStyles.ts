import { commerceTokens as commerce } from "../../../styles/tokens/commerce";
import styled from "styled-components";
import {
    darkDialogColors,
    dialogTitle,
    dialogCopy,
} from "@components/Dialogs/styles";
import { sidebarScroll, sidebarSurface } from "@styles/brand/sidebar";
import { lobbyPanelIconButton } from "@features/lobby/lobbyPanelStyles";
import { baseTokens as base, actionTokens as action } from "@styles/tokens";
import { checkoutPlacement } from "./checkoutPlacement";

export const Panel = styled.dialog`
    ${sidebarSurface("right")}
    ${darkDialogColors}
    --gutter: 24px;
    --oc-accent: var(--oc-ink);
    word-spacing: 0.04em;
    font-variant-numeric: tabular-nums;
    /* Keep outside clicks on the dialog, with shade only at its edge. */
    &[open],
    &[open]::backdrop {
        background: transparent;
        backdrop-filter: none;
    }
    &[open]::backdrop {
        animation: none;
    }
    > aside {
        box-shadow: -6px 8px 30px ${commerce.panelShadow};
        grid-template-rows: auto minmax(0, 1fr) auto;
    }
    &[data-guest] {
        z-index: 1000;
    }
    .signin {
        --provider-buttons-border-color: var(--oc-line-strong);
        --provider-buttons-font-color: var(--oc-ink);
        --provider-buttons-font-hover-color: var(--oc-panel);
    }
    .signin button > span {
        font-family: inherit;
        text-transform: none;
    }
    .signin h3 {
        margin-bottom: 14px;
    }
    .signin button {
        width: 100%;
    }
    .signin button:disabled {
        opacity: 0.6;
    }
    .signin .primary {
        display: block;
        min-height: 46px;
        border-radius: 999px;
        background: var(--oc-ink);
        color: var(--oc-panel);
        font: inherit;
        font-weight: 500;
        cursor: pointer;
        border: none;
        margin-bottom: 10px;
    }
    .signin p:not(:empty) {
        margin-top: 12px;
    }
    .preview {
        display: grid;
        place-items: center;
        width: 100%;
        aspect-ratio: 16/9;
        max-height: clamp(82px, 24dvh, 192px);
        background: radial-gradient(
            ellipse at 42% 30%,
            ${commerce.paperHighlight} 0%,
            ${commerce.paper} 42%,
            ${commerce.paperEdge} 110%
        );
        overflow: hidden;
        border-radius: var(--oc-radius-inset);
    }
    .preview img {
        width: 100%;
        min-height: 0;
        height: 100%;
        object-fit: contain;
        filter: drop-shadow(0 8px 7px ${commerce.printShadow});
    }
    &:focus-visible {
        outline: none;
    }
    ::selection {
        color: var(--oc-canvas);
        background: var(--oc-ink);
    }
    h2 {
        ${dialogTitle}
        text-align: left;
    }
    /* The host page may position or hide labels in its own navigation. */
    b,
    strong,
    small {
        position: static;
        display: inline;
    }
    b,
    strong,
    h3 {
        margin: 0;
        font-size: inherit;
        color: var(--title-color);
        font-weight: ${base.font.weight.medium};
    }
    p {
        ${dialogCopy}
        text-align: left;
        font-size: ${base.font.size.md}px;
    }
    small {
        font-size: ${base.font.size.sm}px;
        color: var(--oc-muted);
    }
    code {
        font: ${base.font.size.xs}px / 1.6 var(--oc-mono);
    }
    button:focus-visible {
        outline: ${base.focus.width}px solid var(--oc-ink);
        outline-offset: ${base.focus.offset}px;
    }
    .icon {
        ${lobbyPanelIconButton}
        width: ${action.size.minHeight}px;
        height: 40px;
        color: var(--oc-secondary);
    }
    .brand,
    .row,
    .purchase,
    .network,
    .network button {
        display: flex;
        align-items: center;
    }
    .row,
    .purchase,
    .network {
        justify-content: space-between;
    }
    .brand {
        gap: 8px;
    }
    .body {
        ${sidebarScroll}
        padding: 4px var(--gutter) 0;
        display: flex;
        flex-direction: column;
        gap: 24px;
    }
    .body > * {
        flex: none;
    }
    .purchase {
        gap: 12px;
        overflow-wrap: anywhere;
    }
    .purchase .preview {
        flex: none;
        width: 52px;
        height: 60px;
    }
    .body[data-grant] {
        gap: 14px;
    }
    .body[data-grant] .amount {
        margin-left: auto;
    }
    .purchase > div {
        min-width: 0;
    }
    .amount {
        font-size: 44px;
        font-weight: ${base.font.weight.medium};
        line-height: 1.08;
        letter-spacing: -0.03em;
        margin-bottom: 8px;
        color: ${base.color.white};
    }
    .purchase h2 {
        font-size: 18px;
        line-height: 1.35;
        margin-bottom: 2px;
    }
    .purchase p {
        color: var(--oc-secondary);
    }
    .funding-help {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        justify-content: space-between;
    }
    .funding-help button,
    .funding-help a {
        display: flex;
        gap: 5px;
        align-items: center;
        padding: 0;
        min-height: 36px;
        background: none;
        border: 0;
        color: var(--oc-secondary);
        font: inherit;
        font-size: 13px;
        text-decoration: none;
        cursor: pointer;
    }
    .funding-help a:hover,
    .funding-help button:hover {
        color: var(--oc-ink);
    }
    footer .funding-help code {
        white-space: normal;
        overflow-wrap: anywhere;
        user-select: all;
    }
    .privacy-note {
        text-align: center;
        text-wrap: balance;
    }
    > aside > header h2 {
        margin: 0;
        font: 500 18px/1.4 var(--oc-font);
    }
    .wallet-overview {
        padding-bottom: 20px;
    }
    .wallet-overview h3 {
        font: 400 10px/1.5 var(--oc-mono);
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--oc-muted);
        margin-bottom: 10px;
    }
    .balance-cover {
        position: relative;
        isolation: isolate;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        min-height: clamp(114px, 20dvh, 174px);
        padding: 16px 18px;
        border-radius: var(--oc-radius-inset);
        overflow: hidden;
        background: var(--oc-surface);
    }
    .balance-cover img,
    .balance-cover::before {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        z-index: -2;
    }
    .balance-cover::before {
        content: "";
        z-index: -1;
        background: linear-gradient(
            transparent,
            color-mix(in srgb, ${base.color.black} 68%, transparent) 58%,
            ${base.color.frame}
        );
    }
    .balance-cover h3 {
        margin: 0 0 4px;
        color: var(--oc-ink);
    }
    .balance-cover strong {
        font-size: 34px;
        line-height: 1.12;
        letter-spacing: -0.03em;
        overflow-wrap: anywhere;
        color: ${base.color.white};
    }
    .balance-cover .balance-status {
        font-size: 18px;
        letter-spacing: normal;
    }
    .payer,
    .wallet-overview .copy-value,
    .remove-limit {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    .payer > div {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
    }
    .wallet-icon {
        display: grid;
        place-items: center;
        background: var(--oc-surface);
        border-radius: 50%;
        width: 40px;
        height: 40px;
        margin-right: 4px;
    }
    .payer .icon {
        flex: 0 0 38px;
        padding: 0;
        border: 1px solid var(--oc-line);
        border-radius: var(--oc-radius-control);
        background: transparent;
        cursor: pointer;
        display: grid;
        place-items: center;
    }
    .wallet-overview .copy-value,
    .remove-limit {
        padding: 0;
        background: transparent;
        border: 0;
        color: var(--oc-secondary);
        font: inherit;
        cursor: pointer;
    }
    .wallet-overview .copy-value {
        min-height: 26px;
        color: var(--oc-muted);
    }
    .world-limit .row {
        gap: 8px;
        flex-wrap: wrap;
    }
    .world-limit .row span {
        font-size: 13px;
        color: var(--oc-secondary);
    }
    .world-limit p,
    .history-note {
        margin: 6px 0 0;
        color: var(--oc-muted);
        font-size: 12px;
    }
    .remove-limit {
        margin-top: 12px;
        border: 1px solid var(--oc-line-strong);
        border-radius: 999px;
        font-size: 13px;
        padding: 8px 14px;
        min-height: 36px;
    }
    .wallet-overview button:hover:enabled {
        color: var(--oc-ink);
    }
    .wallet-overview button:disabled {
        opacity: 0.5;
        cursor: default;
    }
    .transactions ul {
        list-style: none;
        padding: 0;
        margin: 0;
    }
    .transactions li + li {
        border-top: 1px solid var(--oc-line);
    }
    .transactions summary {
        list-style: none;
        display: flex;
        align-items: center;
        cursor: pointer;
        gap: 12px;
        padding: 10px 6px;
        margin: 0 -6px;
        border-radius: var(--oc-radius-control);
    }
    .transactions summary > svg {
        flex: none;
        color: var(--oc-muted);
    }
    .transactions details[open] summary > svg {
        transform: rotate(180deg);
    }
    .transactions summary::-webkit-details-marker {
        display: none;
    }
    .transactions summary:focus-visible {
        outline: 2px solid var(--oc-ink);
    }
    .transactions summary:hover,
    .remove-limit:hover:enabled,
    .payer .icon:hover:enabled {
        background: var(--oc-surface);
    }
    .receipt-info {
        display: grid;
        flex: 1;
        min-width: 0;
        gap: 3px;
        overflow-wrap: anywhere;
    }
    .receipt-info time {
        color: var(--oc-muted);
        font-size: 12px;
    }
    .receipt-thumb {
        display: grid;
        place-items: center;
        color: var(--oc-secondary);
        flex: none;
        width: 64px;
        height: 46px;
        border-radius: var(--oc-radius-inset);
        overflow: hidden;
        background: var(--oc-surface);
    }
    .receipt-thumb img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
    .receipt-value {
        font-size: 13px;
        white-space: nowrap;
    }
    .receipt-photo {
        width: 100%;
        display: block;
        border-radius: var(--oc-radius-inset);
        aspect-ratio: 16/9;
        margin-block: 6px;
    }
    .receipt-detail {
        padding: 4px 0 10px;
    }
    .empty-receipts {
        padding: 22px 16px;
        border: 1px solid var(--oc-line);
        border-radius: var(--oc-radius-control);
        display: grid;
        justify-items: center;
        gap: 6px;
    }
    .empty-receipts svg {
        margin-bottom: 6px;
        color: var(--oc-secondary);
    }
    .empty-receipts p {
        text-align: center;
        text-wrap: balance;
        max-width: 235px;
    }
    @media (max-width: 370px) {
        .wallet-icon {
            display: none;
        }
        .receipt-thumb {
            width: 48px;
            height: 38px;
        }
        .transactions summary {
            gap: 8px;
        }
        .wallet-overview .receipt-value {
            font-size: 12px;
        }
        &[data-manage] .network {
            gap: 0;
        }
    }
    .limit small {
        font: ${base.font.size.xs}px var(--oc-mono);
    }
    .consent,
    .consent label {
        display: flex;
        gap: 10px;
    }
    .consent {
        flex-direction: column;
    }
    .consent label {
        align-items: center;
        min-height: 36px;
        color: var(--oc-ink);
        cursor: pointer;
    }
    .consent input[type="checkbox"] {
        flex: none;
        width: 18px;
        height: 18px;
        margin: 0;
        accent-color: var(--oc-ink);
        cursor: inherit;
    }
    .consent input:focus-visible {
        outline: ${base.focus.width}px solid var(--oc-ink);
        outline-offset: ${base.focus.offset}px;
    }
    .scale {
        display: flex;
        background: var(--oc-canvas);
        border-radius: var(--oc-radius-control);
        margin: 12px 0;
        position: relative;
    }
    .scale span {
        pointer-events: none;
        font-size: clamp(11px, 3.2vw, 13px);
        position: relative;
        flex: 1;
        text-align: center;
        color: var(--oc-muted);
        font-weight: ${base.font.weight.medium};
        padding: 36px 0 12px;
        transition: color var(--oc-fast);
    }
    .scale input {
        position: absolute;
        z-index: 1;
        inset: 0;
        width: 100%;
        height: 100%;
        padding: 0;
        margin: 0;
        border: 0;
        border-radius: inherit;
        appearance: none;
        background: transparent;
        cursor: ew-resize;
        touch-action: pan-y;
    }
    /* The native thumb spans one label, aligning the two end positions
       with their ticks as the sidebar resizes. */
    .scale input::-webkit-slider-thumb {
        appearance: none;
        width: var(--slot);
        height: 54px;
        background: transparent;
    }
    .scale input::-moz-range-thumb {
        width: var(--slot);
        height: 54px;
        background: transparent;
        border: none;
    }
    .scale input:focus-visible {
        outline: ${base.focus.width}px solid var(--oc-ink);
        outline-offset: -2px;
    }
    .scale input:disabled {
        cursor: default;
    }
    /* Each preset owns a major tick and a small tick on each side. */
    .scale span::before,
    .scale span::after {
        content: "";
        position: absolute;
        top: 20px;
        left: 50%;
        transform: translate(-50%, -50%);
    }
    .scale span::before {
        width: 100%;
        height: 6px;
        background: repeating-linear-gradient(
            90deg,
            transparent 0 calc(50% / 3 - 0.5px),
            var(--oc-line-strong) 0 calc(50% / 3 + 0.5px),
            transparent 0 calc(100% / 3)
        );
    }
    .scale span::after {
        width: 1px;
        height: 12px;
        border-radius: 2px;
        background: currentColor;
    }
    .scale input:hover:enabled ~ span:not([data-selected]) {
        color: var(--oc-secondary);
    }
    .scale span[data-selected] {
        color: ${base.color.white};
    }
    .scale i {
        position: absolute;
        inset: 10px auto auto 0;
        pointer-events: none;
    }
    .scale i::before {
        content: "";
        display: block;
        width: 3px;
        height: 20px;
        margin: auto;
        border-radius: 2px;
        background: ${base.color.white};
    }
    .remainder {
        min-height: 3em;
    }
    footer .wallet {
        margin-bottom: 12px;
        text-align: left;
    }
    .wallet {
        padding-top: 16px;
        border-top: 1px solid var(--oc-line-strong);
        gap: 8px;
    }
    .wallet div {
        margin-left: 4px;
    }
    .wallet strong {
        margin-left: auto;
        overflow-wrap: anywhere;
    }
    .wallet small {
        display: block;
    }
    .wallet .icon {
        position: relative;
    }
    .wallet .icon + .icon {
        margin-left: -8px;
    }
    .wallet .fund::before {
        content: "";
        width: 28px;
        height: 28px;
        position: absolute;
        border-radius: 50%;
        background: var(--oc-line);
    }
    .allowance {
        display: grid;
        gap: 12px;
    }
    .details {
        padding: 16px 0;
        overflow-wrap: anywhere;
    }
    dt {
        margin-top: 12px;
        color: var(--oc-muted);
        font-size: ${base.font.size.sm}px;
    }
    dd {
        margin: 2px 0 0;
    }
    footer {
        display: grid;
        gap: 8px;
        padding: 20px var(--gutter) 12px;
        text-align: center;
    }
    footer p {
        text-align: center;
        text-wrap: balance;
    }
    footer .verify {
        font-size: ${base.font.size.sm}px;
        margin-bottom: 4px;
    }
    footer code,
    footer b {
        white-space: nowrap;
        color: var(--oc-ink);
    }
    footer > button {
        min-height: 46px;
        font-size: ${base.font.size.body}px;
    }
    [role="alert"] {
        color: var(--oc-ink);
    }
    .network {
        min-height: 36px;
        gap: 4px;
        flex-wrap: wrap;
    }
    .network small:only-child {
        margin-inline: auto;
    }
    .network small,
    .network button {
        font-size: ${base.font.size.sm}px;
    }
    .network button {
        padding: 0;
        gap: 4px;
        min-height: 36px;
        background: transparent;
        border: 0;
        border-radius: var(--oc-radius-inset);
        color: var(--oc-secondary);
        font-family: inherit;
        cursor: pointer;
    }
    .network button:hover:enabled {
        color: var(--oc-ink);
    }
    .network button:disabled {
        opacity: ${action.state.disabledOpacity};
        cursor: default;
    }
    @media (max-width: ${base.breakpoint.phone}px) {
        & {
            --gutter: 18px;
            padding: max(10px, env(safe-area-inset-top))
                max(10px, env(safe-area-inset-right))
                max(10px, env(safe-area-inset-bottom))
                max(10px, env(safe-area-inset-left));
        }
        > aside {
            width: 380px;
            border: 1px solid var(--oc-line-strong);
            border-radius: ${base.radius.panel}px;
            align-self: flex-end;
            height: min(100%, max(560px, 88dvh));
        }
        > aside > header {
            padding: 12px 14px 8px var(--gutter);
        }
        footer {
            padding-bottom: 10px;
        }
        &[data-manage] > aside {
            height: 100%;
        }
        .network button,
        .icon,
        .allowance button {
            min-height: 44px;
        }
    }
    @media (max-width: 370px) {
        & {
            --gutter: 16px;
        }
        .details code {
            font-size: ${base.font.size.micro}px;
        }
        .network small,
        .network button {
            font-size: ${base.font.size.xs}px;
        }
        .wallet {
            gap: 4px;
            font-size: ${base.font.size.md}px;
        }
        .wallet .icon + .icon {
            margin-left: 0;
        }
    }
    @media (max-height: 680px) {
        > aside > header {
            padding-top: calc(
                8px + var(--checkout-safe-top, env(safe-area-inset-top, 0px))
            );
            padding-bottom: 4px;
        }
        .body {
            gap: 12px;
        }
        .preview {
            max-height: 16dvh;
        }
        .amount {
            font-size: 32px;
            margin-bottom: 4px;
        }
        .wallet {
            padding-top: 8px;
        }
        .scale {
            margin: 8px 0;
        }
        footer {
            padding-top: 12px;
            gap: 4px;
            padding-bottom: 4px;
        }
    }
    @media (max-height: 520px) {
        .scale span {
            padding: 30px 0 6px;
        }
        footer .wallet {
            margin-bottom: 4px;
        }
    }
    @media (max-height: 440px) {
        > aside {
            display: block;
            overflow-y: auto;
        }
    }
    @media (forced-colors: active) {
        > aside {
            border-color: CanvasText;
        }
        .scale span[data-selected] {
            border: 2px solid Highlight;
        }
    }
    ${checkoutPlacement}
`;
