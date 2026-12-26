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
