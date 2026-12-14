import styled from "styled-components";
import {
    darkDialogSurface,
    dialogTitle,
    dialogCopy,
} from "@components/Dialogs/styles";
import { lobbyPanelIconButton } from "@features/lobby/lobbyPanelStyles";
import {
    baseTokens as base,
    lobbyTokens as lobby,
    actionTokens as action,
} from "@styles/tokens";

export const Panel = styled.dialog`
    ${darkDialogSurface}
    --gutter: 24px;
    --oc-accent: var(--oc-ink);
    position: fixed;
    inset: 0 max(24px, env(safe-area-inset-right)) 0 auto;
    margin: auto 0;
    width: ${lobby.panel.compactWidth}px;
    max-width: calc(100vw - 24px);
    height: fit-content;
    max-height: calc(
        100dvh - 32px - env(safe-area-inset-top) - env(safe-area-inset-bottom)
    );
    padding: 0;
    overflow: hidden;
    font: ${base.font.weight.regular} ${base.font.size.body}px / 1.5
        var(--oc-font);
    font-synthesis: none;
    word-spacing: 0.04em;
    font-variant-numeric: tabular-nums;
    color: var(--oc-ink);
    filter: grayscale(1);
    overscroll-behavior: contain;
    &[open] {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr) auto;
    }
    &:focus-visible {
        outline: 1px solid ${base.color.line.hover};
        outline-offset: -1px;
    }
    &::backdrop {
        background: color-mix(in srgb, ${base.color.black} 48%, transparent);
    }
    * {
        box-sizing: border-box;
    }
    ::selection {
        color: var(--oc-canvas);
        background: var(--oc-ink);
    }
    h2 {
        ${dialogTitle}
        text-align: left;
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
    header,
    .brand,
    .row,
    .purchase,
    .network,
    .network button {
        display: flex;
        align-items: center;
    }
    header,
    .row,
    .purchase,
    .network {
        justify-content: space-between;
    }
    header {
        padding: 12px calc(var(--gutter) - 12px) 0 var(--gutter);
    }
    .brand {
        gap: 8px;
    }
    .body {
        padding: 0 var(--gutter);
        display: flex;
        flex-direction: column;
        gap: 20px;
        overflow: auto;
        scrollbar-width: thin;
        scrollbar-color: var(--oc-line-strong) transparent;
        overscroll-behavior: contain;
    }
    .body > * {
        flex: none;
    }
    .purchase {
        gap: 12px;
        padding-top: 12px;
        overflow-wrap: anywhere;
    }
    .purchase > div {
        min-width: 0;
    }
    .purchase img {
        width: 38%;
        flex-shrink: 0;
        aspect-ratio: 1;
        filter: drop-shadow(
            0 8px 8px color-mix(in srgb, ${base.color.black} 32%, transparent)
        );
        object-fit: cover;
        border-radius: ${base.radius.card}px;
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
    .limit small {
        font: ${base.font.size.xs}px var(--oc-mono);
    }
    .scale {
        display: flex;
        background: var(--oc-canvas);
        border-radius: var(--oc-radius-control);
        margin: 12px 0;
        position: relative;
    }
    .scale label {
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
        inset: 0;
        margin: 0;
        width: 100%;
        height: 100%;
        appearance: none;
        background: transparent;
        border: none;
        border-radius: var(--oc-radius-control);
        cursor: pointer;
    }
    .scale input:focus-visible {
        outline: ${base.focus.width}px solid var(--oc-ink);
        outline-offset: -2px;
    }
    .scale input:disabled {
        cursor: default;
    }
    .scale span {
        display: block;
        pointer-events: none;
    }
    /* Each preset owns one major tick and four minor ticks to either side. */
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
            transparent 0 calc(50% / 9 - 0.5px),
            var(--oc-line-strong) 0 calc(50% / 9 + 0.5px),
            transparent 0 calc(100% / 9)
        );
    }
    .scale span::after {
        width: 1px;
        height: 12px;
        border-radius: 2px;
        background: currentColor;
    }
    .scale input:hover:enabled + span {
        color: var(--oc-secondary);
    }
    .scale input:checked + span,
    .scale input:checked:hover + span {
        color: ${base.color.white};
    }
    .scale i {
        position: absolute;
        inset: 10px auto auto 0;
        pointer-events: none;
        transition: transform var(--oc-standard) var(--oc-ease);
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
    }
    .wallet small {
        display: block;
    }
    .wallet .icon {
        position: relative;
    }
    .wallet .icon + .icon {
        margin-left: -8px;
        margin-right: -8px;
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
        padding: 20px var(--gutter) 8px;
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
            --gutter: 20px;
            inset: auto 0 max(8px, env(safe-area-inset-bottom));
            margin: 0 auto;
            max-width: calc(100% - 16px);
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
        header {
            padding-top: 4px;
        }
        .body {
            gap: 12px;
        }
        .purchase {
            padding-top: 4px;
        }
        .purchase img {
            width: 28%;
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
    @media (max-height: 440px) {
        &[open] {
            display: block;
            overflow-y: auto;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        &[open] {
            animation: checkout-in var(--oc-enter) var(--oc-ease);
        }
        @keyframes checkout-in {
            from {
                opacity: 0;
                transform: translateY(4px);
            }
        }
    }
    @media (forced-colors: active) {
        & {
            filter: none;
            border-color: CanvasText;
        }
        .scale input:checked {
            border: 2px solid Highlight;
        }
    }
`;
