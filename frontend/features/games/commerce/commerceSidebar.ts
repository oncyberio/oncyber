import { baseTokens as base } from "../../../styles/tokens/base";
import { landingTokens as landing } from "../../../styles/tokens/landing";
import { lobbyTokens as lobby } from "../../../styles/tokens/lobby";

// Match SpaceInfoSidebar, including the cover, close control and section
// headings. The same rules run in styled-components and the DOM-only host.
export function commerceSidebar(s: string) {
    const { color, radius } = landing;
    return `
    ${s} {
        --edge: 16px;
        --gutter: 24px;
        --top-gap: max(var(--edge), env(safe-area-inset-top, 0px));
        --bottom-gap: max(var(--edge), env(safe-area-inset-bottom, 0px));
        --left-gap: max(var(--edge), env(safe-area-inset-left, 0px));
        --right-gap: max(var(--edge), env(safe-area-inset-right, 0px));
        --oc-font: ${base.font.sans};
        --oc-mono: ${base.font.mono};
        --oc-ink: ${color.ink};
        --oc-secondary: ${color.secondary};
        --oc-muted: ${color.muted};
        --oc-panel: ${color.panel};
        --oc-line: ${color.line};
        --oc-line-strong: ${color.lineStrong};
        --oc-surface: ${color.surface};
        --oc-hover: ${color.hover};
        --oc-radius-control: ${radius.control}px;
        --oc-radius-inset: ${radius.inset}px;
        position: fixed;
        inset: var(--top-gap) auto auto var(--left-gap);
        width: 380px;
        max-width: calc(100vw - var(--left-gap) - var(--right-gap));
        height: calc(100vh - var(--top-gap) - var(--bottom-gap));
        height: calc(100dvh - var(--top-gap) - var(--bottom-gap));
        max-height: none;
        margin: 0;
        padding: 0;
        color-scheme: dark;
        color: var(--oc-ink);
        background: var(--oc-panel);
        border: 1px solid var(--oc-line-strong);
        border-radius: ${base.radius.panel}px;
        box-shadow: 8px 12px 40px ${landing.sidebar.shadow};
        overflow: hidden;
        overscroll-behavior: contain;
        text-align: left;
        font: 400 14px/1.5 var(--oc-font);
        font-synthesis: none;
        font-variant-numeric: tabular-nums;
        -webkit-font-smoothing: antialiased;
    }
    /* The postcard uses a stand-alone dialog, without a wrapping aside. */
    body:has([data-experience-chrome]) ${s} {
        --top-gap: ${lobby.header.experienceHeight}px;
        --right-gap: ${lobby.header.experienceGutter}px;
        --sidebar-offset: 32px;
        inset: var(--top-gap) var(--right-gap) auto auto;
    }
    @media (max-width: 680px) {
        body:has([data-experience-chrome]) ${s} {
            --right-gap: max(${lobby.header.phoneGutter}px, env(safe-area-inset-right, 0px));
        }
    }
    ${s}[open] {
        display: grid;
        grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr);
    }
    ${s}::backdrop { background: ${landing.sidebar.shade}; }
    ${s}, ${s} * { box-sizing: border-box; }
    ${s} [hidden] { display: none !important; }
    ${s} header, ${s} .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
    }
    ${s} header { padding: 20px 20px 12px var(--gutter); }
    ${s} h2 {
        margin: 0;
        min-width: 0;
        font: 500 18px/1.4 var(--oc-font);
        overflow-wrap: anywhere;
        color: var(--oc-ink);
    }
    ${s} .icon {
        padding: 0;
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        flex-shrink: 0;
        border: 1px solid var(--oc-line);
        border-radius: var(--oc-radius-control);
        color: var(--oc-secondary);
        background: transparent;
        cursor: pointer;
    }
    ${s} .icon:hover:enabled { color: var(--oc-ink); background: var(--oc-hover); }
    ${s} .body {
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 4px var(--gutter) 24px;
        scrollbar-width: thin;
        scrollbar-color: var(--oc-line-strong) transparent;
    }
    ${s} .cover {
        display: block;
        width: 100%;
        aspect-ratio: 16 / 9;
        border-radius: var(--oc-radius-inset);
        object-fit: cover;
        background: var(--oc-surface);
    }
    ${s} section + section, ${s} .cover:not([hidden]) + section { margin-top: 24px; }
    ${s} h3, ${s} dt {
        margin: 0 0 10px;
        color: var(--oc-muted);
        font: 400 10px/1.5 var(--oc-mono);
        letter-spacing: .04em;
        text-transform: uppercase;
    }
    ${s} p, ${s} small {
        margin: 0;
        color: var(--oc-secondary);
        font: 400 13px/1.55 var(--oc-font);
        overflow-wrap: anywhere;
    }
    ${s} strong, ${s} b { font-weight: 500; color: var(--oc-ink); }
    ${s} code { font: 400 12px/1.55 var(--oc-mono); overflow-wrap: anywhere; }
    ${s} button { font-family: var(--oc-font); cursor: pointer; }
    ${s} button:disabled { cursor: default; opacity: .5; }
    ${s} button:focus-visible, ${s} input:focus-visible + span {
        outline: 2px solid var(--oc-ink);
        outline-offset: 2px;
    }
    ${s} .choices { display: flex; gap: 8px; flex-wrap: wrap; }
    ${s} .choices label { position: relative; min-width: 0; }
    ${s} .choices input {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        cursor: pointer;
        opacity: 0;
    }
    ${s} .choices span {
        display: grid;
        place-items: center;
        min-height: 36px;
        padding: 6px 14px;
        border: 1px solid var(--oc-line);
        border-radius: 999px;
        font: 400 13px/1.4 var(--oc-font);
        color: var(--oc-ink);
    }
    ${s} .choices input:enabled:hover + span { background: var(--oc-surface); }
    ${s} .choices input:checked + span, ${s} .choices input:checked:hover + span {
        color: var(--oc-panel);
        background: var(--oc-ink);
    }
    ${s} .choices input:disabled { cursor: default; }
    ${s} footer {
        display: grid;
        gap: 10px;
        padding: 16px var(--gutter) 20px;
        border-top: 1px solid var(--oc-line);
    }
    ${s} footer button:not(.link), ${s} .allowance button {
        font: 500 14px/1.35 var(--oc-font);
        min-height: 44px;
        height: auto;
        padding: 10px 14px;
        min-width: 0;
        white-space: normal;
        border-radius: 999px;
        gap: 8px;
    }
    ${s} footer small { font-size: 12px; color: var(--oc-muted); }
    @media(max-width: ${base.breakpoint.phone}px), (max-height: 480px) {
        ${s} { --edge: 10px; --gutter: clamp(14px, 5vw, 20px); width: 100%; }
        ${s} header { padding: 14px 14px 10px var(--gutter); }
        ${s} .icon { width: 44px; height: 44px; }
        ${s} .choices span { min-height: 44px; }
        ${s} footer { padding-block: 12px 16px; }
    }
    @media(min-width: 551px) and (max-height: 480px) { ${s} { width: 380px; } }
    @media(max-height: 540px) {
        ${s}[open] { display: block; overflow-y: auto; }
        ${s} .body { overflow: visible; }
    }
    @media(prefers-reduced-motion: no-preference) {
        ${s}[open] { animation: oc-sidebar-enter ${base.motion.enter}ms ${base.motion.ease}; }
        @keyframes oc-sidebar-enter {
            from { opacity: 0; transform: translateX(var(--sidebar-offset, -32px)); }
        }
    }
    @media(forced-colors: active) {
        ${s}, ${s} .icon, ${s} .choices span { border-color: CanvasText; }
        ${s} .choices input:checked + span { outline: 2px solid Highlight; outline-offset: -3px; }
    }
    `;
}
