import { css, keyframes } from "styled-components";
import {
    actionTokens,
    baseTokens as base,
    landingTokens,
} from "@styles/tokens";
import { brandFoundation } from "./index";

const { sidebar } = landingTokens;
export const slide = keyframes`
    from { opacity: 0; transform: translateX(var(--sidebar-offset)); }
    to { opacity: 1; transform: translateX(0); }
`;
export const slideOut = keyframes`
    to { opacity: 0; transform: translateX(var(--sidebar-offset)); }
`;
const shade = keyframes`
    from { background: transparent; }
    to { background: ${sidebar.shade}; }
`;

const shadeOut = keyframes`
    to { background: transparent; }
`;

/** A full-screen modal with one inset sidebar. Only the middle row scrolls. */
export const sidebarSurface = (side: "left" | "right") => css`
    ${brandFoundation}
    position: fixed;
    inset: 0;
    width: 100%;
    max-width: none;
    height: 100%;
    height: 100dvh;
    max-height: none;
    margin: 0;
    padding: ${sidebar.inset}px;
    border: 0;
    background: transparent;
    color: var(--oc-ink);
    overflow: hidden;
    overscroll-behavior: none;
    &,
    * {
        box-sizing: border-box;
    }
    &[open] {
        display: flex;
        justify-content: ${side === "left" ? "flex-start" : "flex-end"};
    }
    &::backdrop {
        background: ${sidebar.shade};
    }
    > aside {
        --sidebar-offset: ${side === "left" ? -32 : 32}px;
        width: ${sidebar.width}px;
        max-width: 100%;
        min-height: 0;
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        border: 1px solid var(--oc-line-strong);
        border-radius: ${base.radius.panel}px;
        background: var(--oc-panel);
        box-shadow: ${side === "left" ? 8 : -8}px 12px 40px ${sidebar.shadow};
        overflow: hidden;
    }
    > aside > header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 20px 20px 12px 24px;
    }
    > aside > header > button {
        width: 40px;
        height: 40px;
        display: grid;
        place-items: center;
        flex: 0 0 auto;
        border: 1px solid var(--oc-line);
        border-radius: var(--oc-radius-control);
        background: transparent;
        color: var(--oc-secondary);
        cursor: pointer;
        &:hover:enabled {
            background: var(--oc-hover);
            color: var(--oc-ink);
        }
        &:disabled {
            opacity: ${actionTokens.state.disabledOpacity};
            cursor: default;
        }
    }
    @media (max-width: ${base.breakpoint.phone}px) {
        padding: 0;
        > aside {
            width: 100%;
            border: 0;
            border-radius: 0;
        }
        > aside > header {
            padding: calc(16px + env(safe-area-inset-top, 0px)) 16px 12px 20px;
        }
        > aside > header > button {
            width: 44px;
            height: 44px;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        &::backdrop {
            animation: ${shade} var(--oc-enter) var(--oc-ease) both;
        }
        > aside {
            animation: ${slide} var(--oc-enter) var(--oc-ease) both;
        }
        &[data-closing] > aside {
            animation: ${slideOut} var(--oc-standard) var(--oc-ease) both;
        }
        &[data-closing]::backdrop {
            animation: ${shadeOut} var(--oc-standard) linear both;
        }
    }
`;

/**
 * For a sidebar outside the browser's top layer, which has no backdrop:
 * the shade sits on the surface itself. Add after `sidebarSurface`.
 */
export const sidebarShade = css`
    background: ${sidebar.shade};
    @media (prefers-reduced-motion: no-preference) {
        animation: ${shade} var(--oc-enter) var(--oc-ease) both;
        &[data-closing] {
            animation: ${shadeOut} var(--oc-standard) linear both;
        }
    }
`;

export const sidebarScroll = css`
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--oc-line-strong) transparent;
`;

/**
 * What a sidebar holds: an introduction with a portrait, then labelled
 * sections of rows to choose from. For its content's own root.
 */
export const sidebarRows = css`
    p {
        margin: 0;
        color: var(--oc-secondary);
        overflow-wrap: anywhere;
    }
    .intro {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 12px 8px 20px;
        border-bottom: 1px solid var(--oc-line);
    }
    .portrait {
        width: 56px;
        height: 56px;
        flex: 0 0 56px;
    }
    section {
        margin-top: 24px;
    }
    h3 {
        margin: 0 8px 10px;
        color: var(--oc-muted);
        font: ${base.font.weight.regular} ${base.font.size.micro}px / 1.5
            var(--oc-mono);
        letter-spacing: 0.02em;
        text-transform: uppercase;
    }
    .option {
        display: flex;
        align-items: center;
        gap: 14px;
        width: 100%;
        min-height: 52px;
        margin: 2px 0;
        padding: 12px;
        border: 0;
        border-radius: var(--oc-radius-control);
        background: transparent;
        color: var(--oc-ink);
        font: inherit;
        text-align: left;
        text-decoration: none;
        cursor: pointer;
        transition: background var(--oc-fast);
        -webkit-tap-highlight-color: transparent;
    }
    .option > span {
        flex: 1;
        min-width: 0;
        font-weight: ${base.font.weight.medium};
    }
    .option > :first-child {
        width: 22px;
        height: 22px;
        flex: none;
        object-fit: contain;
    }
    .option > :last-child {
        flex: none;
        color: var(--oc-muted);
        font-size: ${base.font.size.sm}px;
    }
    /* A row that has nothing after its words. */
    .option > span:last-child:not([class]) {
        flex: 1;
        color: inherit;
        font-size: inherit;
    }
    .option.more {
        color: var(--oc-secondary);
    }
    .option:is(:hover, :focus-visible):not([aria-disabled]) {
        background: var(--oc-surface);
        color: var(--oc-ink);
    }
    .option[aria-current="page"] {
        background: var(--oc-surface);
    }
    .option[aria-disabled] {
        cursor: not-allowed;
        > :not(small) {
            opacity: 0.45;
        }
    }
    label {
        display: block;
        margin: 24px 0 8px;
        font-weight: ${base.font.weight.medium};
    }
    input {
        width: 100%;
        height: 48px;
        padding: 0 14px;
        border: 1px solid ${base.color.line.hover};
        border-radius: var(--oc-radius-control);
        background: ${landingTokens.color.canvas};
        color: var(--oc-ink);
        /* 16 px: iOS zooms into smaller fields. */
        font: ${base.font.weight.regular} 16px/1.5 var(--oc-font);
    }
    input::placeholder {
        color: var(--oc-muted);
        opacity: 1;
    }
`;
