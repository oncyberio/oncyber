import { baseTokens as base } from "../../../styles/tokens/base";
import { landingTokens as landing } from "../../../styles/tokens/landing";
import { lobbyTokens as lobby } from "../../../styles/tokens/lobby";

export const worldHeader = "[data-experience-chrome] > header[data-immersive]";
export const inWorld = `body:has(${worldHeader})`;

// showModal() paints above the entire navbar. Leave a window through the
// top of the dialog and paint that part of its surface behind the live
// account. The dialog still owns focus, clicks and the close button.
// The DOM-only postcard uses the same geometry as the React sheets.
export function worldCheckoutFrame(dialog: string, panel: string) {
    const open = `body:has(${dialog}[open])`;
    const account = `${open} ${worldHeader} .account-actions`;
    const surface = `${inWorld} ${panel}`;
    const height = lobby.header.experienceHeight;
    return `
        ${open} {
            --checkout-edge: ${base.radius.inset}px;
            --checkout-radius: ${base.radius.panel}px;
            --checkout-width: min(100vw, ${landing.sidebar.width}px);
            --checkout-row: calc(${height}px - 2 * (var(--checkout-edge) + 1px));
        }
        @media (max-width: 680px) {
            ${open} {
                --checkout-edge: 0px;
                --checkout-radius: ${base.radius.panel}px 0 0 ${base.radius.panel}px;
            }
        }
        @media (max-width: ${base.breakpoint.phone}px) {
            ${open} {
                --checkout-width: 100vw;
                --checkout-radius: 0px;
            }
        }
        /* A centred wordmark would be bisected by the edge of the sheet. */
        @media (max-width: 960px) {
            ${open} ${worldHeader} > .brand { visibility: hidden; }
        }
        /* Pointer lock normally translates the header. A transform would
           make the fixed background relative to its inset margins. */
        ${open} ${worldHeader} {
            visibility: visible;
            opacity: 1;
            transition: none;
            transform: none;
        }
        ${account} { isolation: isolate; }
        ${account}::before {
            content: "";
            pointer-events: none;
            position: fixed;
            z-index: -1;
            --sidebar-offset: 32px;
            top: var(--checkout-edge);
            right: var(--checkout-edge);
            width: var(--checkout-width);
            height: ${height}px;
            background: var(--oc-panel);
            border-radius: var(--checkout-radius);
            border-bottom-left-radius: 0;
            border-bottom-right-radius: 0;
        }
        ${account} .account-profile[data-wallet]::before { display: none; }
        /* A non-modal sign-in still needs to clear the game controls. */
        ${inWorld} ${dialog} { z-index: 10030; }
        ${surface} {
            width: var(--checkout-width);
            border: 1px solid var(--oc-line-strong);
            border-radius: var(--checkout-radius);
            background: linear-gradient(transparent var(--checkout-row), var(--oc-panel) 0);
            display: grid;
            overflow: hidden;
        }
        ${surface} > header {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
            grid-template-rows: var(--checkout-row);
            justify-items: start;
            align-items: center;
            gap: 0;
            padding: 0 var(--gutter, var(--gap));
        }
        ${surface} > header > button:last-child {
            grid-area: 1 / 1;
            margin-left: calc(14px - var(--gutter, var(--gap)));
            border: none;
        }
        ${surface} > header > button:last-child:focus-visible {
            outline: ${base.focus.width}px solid var(--oc-secondary);
            outline-offset: ${base.focus.offset}px;
        }
        ${surface} > header h2 { padding-bottom: 12px; }
        @media (max-height: 540px) {
            ${surface} > .body { overflow-y: auto; }
            ${surface} > footer { max-height: 42dvh; overflow-y: auto; }
        }
    `;
}
