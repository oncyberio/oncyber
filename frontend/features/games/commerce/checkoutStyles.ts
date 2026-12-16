import styled from "styled-components";
import {
    darkDialogColors,
    dialogTitle,
    dialogCopy,
} from "@components/Dialogs/styles";
import { sidebarScroll, sidebarSurface } from "@styles/brand/sidebar";
import { lobbyPanelIconButton } from "@features/lobby/lobbyPanelStyles";
import { baseTokens as base, actionTokens as action } from "@styles/tokens";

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
        box-shadow: -6px 8px 30px rgb(0 0 0 / 20%);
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
            #f8f3cf 0%,
            #e9e4ba 42%,
            #b5af82 110%
        );
        overflow: hidden;
        border-radius: var(--oc-radius-inset);
    }
    .preview img {
        width: 100%;
        min-height: 0;
        height: 100%;
        object-fit: contain;
        filter: drop-shadow(0 8px 7px #2a241b40);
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
            padding-top: calc(8px + env(safe-area-inset-top, 0px));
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
        .scale label {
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
        .scale input:checked {
            border: 2px solid Highlight;
        }
    }
`;
