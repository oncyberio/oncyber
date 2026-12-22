import styled, { keyframes } from "styled-components";
import { ActionButton } from "@styles/brand";
import { sidebarScroll, sidebarSurface } from "@styles/brand/sidebar";
import {
    actionTokens as action,
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { commerceTokens as commerce } from "@styles/tokens/commerce";

export const paidHold = base.motion.enter * 3;

const reveal = keyframes`
    from { opacity: 0; transform: translateY(6px); }
`;
const fade = keyframes`
    from { opacity: 0; }
`;
const spin = keyframes`
    to { transform: rotate(1turn); }
`;
const draw = keyframes`
    from { stroke-dashoffset: 24; }
`;

export const Sheet = styled.dialog`
    ${sidebarSurface("right")}
    /* The frontend registers Aeonik as both Oncyber Sans and Aeonik. */
    --oc-font: ${action.type.family};
    --gap: 20px;
    --pad: ${base.radius.card}px;
    font-variant-numeric: tabular-nums;
    color-scheme: dark;

    /* showModal still owns focus and outside clicks. Keep the world at
       its original brightness throughout entry, confirmation and exit. */
    &[open]::backdrop {
        background: transparent;
        animation: none;
    }

    /* Keep the full-width phone layout when both insets won't fit. */
    @media (min-width: ${commerce.checkoutWidth +
        2 * landing.sidebar.inset}px) {
        padding: ${landing.sidebar.inset}px;
        > aside {
            width: ${commerce.checkoutWidth}px;
            border: 1px solid var(--oc-line-strong);
            border-radius: ${base.radius.panel}px;
        }
    }
    > aside {
        grid-template-rows: auto minmax(0, 1fr) auto;
        grid-template-columns: minmax(0, 1fr);
    }
    &[data-closing] > aside {
        pointer-events: none;
    }
    > aside > header {
        padding-inline: var(--gap) var(--pad);
        padding-top: max(var(--pad), env(safe-area-inset-top));
        padding-bottom: 0;
    }
    > aside > header > button {
        border: none;
    }
    .scroll {
        ${sidebarScroll}
        display: flex;
        flex-direction: column;
        padding: var(--gap) var(--gap) 0;
    }
    .content {
        margin: auto;
        width: 100%;
        max-width: 360px;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--gap);
        padding-bottom: var(--gap);
    }
    h2,
    p,
    small {
        font: inherit;
        margin: 0;
        text-wrap: pretty;
    }
    h2 {
        font-size: 28px;
        line-height: 1.15;
        letter-spacing: -0.02em;
        outline: none;
    }
    p,
    small,
    .suffix,
    .links a {
        font-size: ${base.font.size.md}px;
        color: var(--oc-secondary);
    }
    .hero {
        display: grid;
        justify-items: center;
        gap: 6px;
        text-align: center;
        padding-bottom: 4px;
    }
    .hero p {
        font-size: 16px;
        line-height: 1.3;
        max-width: 280px;
    }
    .hero img {
        width: clamp(84px, 15dvh, 136px);
        height: auto;
        margin-bottom: var(--pad);
        filter: drop-shadow(0 8px 12px ${base.color.black});
    }
    button:not(${ActionButton}),
    .links a,
    summary {
        font-family: inherit;
        cursor: pointer;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
    }
    button:disabled,
    input:disabled {
        opacity: ${action.state.disabledOpacity};
        cursor: default;
    }
    :is(a, button, input, summary):focus-visible {
        outline: ${base.focus.width}px solid currentColor;
        outline-offset: ${base.focus.offsetLoose}px;
    }
    .line,
    .link,
    .links a,
    .line span {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    .line,
    .link,
    .links a {
        color: inherit;
        background: none;
        font-size: inherit;
        font-weight: ${base.font.weight.regular};
        border: 0;
        padding: 0;
        text-decoration: none;
    }
    .group {
        border-radius: var(--oc-radius-control);
        border: 1px solid var(--oc-line-strong);
    }
    .group > * + * {
        border-top: 1px solid var(--oc-line);
    }
    .group > button.line:not(:first-child) {
        border-top-left-radius: 0;
        border-top-right-radius: 0;
    }
    .group > button.line:not(:last-child) {
        border-bottom-left-radius: 0;
        border-bottom-right-radius: 0;
    }
    .line {
        width: 100%;
        min-height: 54px;
        justify-content: space-between;
        padding: 8px var(--pad);
        text-align: start;
        flex-wrap: wrap;
    }
    .line span {
        min-width: 0;
        overflow-wrap: anywhere;
    }
    .line svg {
        flex-shrink: 0;
    }
    .line .add {
        font-size: ${base.font.size.md}px;
        font-weight: ${base.font.weight.medium};
        background: var(--oc-hover);
        gap: 4px;
        padding: 6px 10px;
        border-radius: ${action.radius.pill}px;
    }
    button.line,
    summary.line {
        border-radius: var(--oc-radius-control);
        transition: background-color var(--oc-fast) var(--oc-ease);
    }
    button.line:hover:enabled,
    summary.line:hover {
        background: var(--oc-surface);
    }
    summary {
        list-style: none;
    }
    summary::-webkit-details-marker {
        display: none;
    }
    details[open] .suffix svg {
        transform: rotate(180deg);
    }
    .expanded {
        display: grid;
        justify-items: start;
        gap: 8px;
        padding: 0 var(--pad) var(--pad);
    }
    code {
        font: ${base.font.size.sm}px / 1.6 var(--oc-mono);
        user-select: all;
        overflow-wrap: anywhere;
    }
    .auto {
        display: grid;
        grid-template-columns: 1fr auto;
        align-items: center;
        column-gap: var(--pad);
        cursor: pointer;
    }
    .auto input {
        appearance: none;
        width: 38px;
        height: 22px;
        margin: 0;
        padding: 3px;
        border: none;
        border-radius: ${action.radius.pill}px;
        background: ${base.color.line.strong};
        cursor: pointer;
        transition: background-color var(--oc-fast) var(--oc-ease);
    }
    .auto input:before {
        content: "";
        display: block;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--oc-ink);
        transition: transform var(--oc-standard) var(--oc-ease);
    }
    .auto input:checked {
        background: var(--oc-ink);
    }
    .auto input:checked:before {
        background: var(--oc-panel);
        transform: translateX(16px);
    }
    .auto small {
        grid-column: 1 / -1;
        margin-top: 2px;
    }
    .auto span,
    .limit .line {
        font-size: 16px;
    }
    .limit {
        display: grid;
        gap: 6px;
        justify-items: start;
    }
    .limit .line {
        min-height: 0;
        padding: 0;
    }
    .limit button,
    .expanded button {
        text-decoration: underline;
        text-underline-offset: 3px;
    }
    .destination,
    .breakdown {
        display: grid;
        gap: 8px;
    }
    .destination {
        padding: var(--pad);
        border-radius: var(--oc-radius-control);
        background: var(--oc-surface);
    }
    .destination code {
        font-size: ${base.font.size.md}px;
        word-break: break-all;
    }
    .breakdown p {
        display: flex;
        gap: 8px;
        justify-content: space-between;
        flex-wrap: wrap;
    }
    .breakdown bdi {
        color: var(--oc-ink);
    }
    .entry {
        display: flex;
        align-items: center;
        gap: 8px;
        border-bottom: 1px solid var(--oc-line-strong);
        padding: 4px 0;
        color: var(--oc-secondary);
    }
    .transfer-amount,
    .entry input {
        font: ${base.font.weight.medium} 32px/1.25 var(--oc-font);
        letter-spacing: -0.03em;
        color: var(--oc-ink);
    }
    .transfer-amount {
        overflow-wrap: anywhere;
        text-align: center;
    }
    .entry input {
        width: 100%;
        min-width: 0;
        border: 0;
        background: transparent;
        padding: 8px 0;
    }
    .entry input:focus-visible {
        outline: none;
    }
    .entry:focus-within {
        border-color: var(--oc-ink);
    }
    .confirm-address {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        font-size: ${base.font.size.md}px;
        cursor: pointer;
    }
    .confirm-address input {
        accent-color: var(--oc-ink);
        flex: none;
        width: 18px;
        height: 18px;
        margin: 0;
    }
    .links .link {
        color: var(--oc-secondary);
    }
    .links .link:hover:enabled {
        color: var(--oc-ink);
    }
    .max,
    .links .link {
        min-height: 44px;
        padding: 0 4px;
        font-size: ${base.font.size.md}px;
    }
    .max {
        color: var(--oc-ink);
        font-weight: ${base.font.weight.medium};
    }
    .refresh {
        padding: 8px;
    }
    .back {
        justify-self: start;
        min-height: 36px;
    }
    .link:hover:enabled {
        color: var(--oc-secondary);
    }
    footer {
        display: grid;
        grid-template-columns: minmax(0, 360px);
        justify-content: center;
        padding: 0 var(--gap)
            max(env(safe-area-inset-bottom), clamp(12px, 36svh - 212px, 104px));
        text-align: center;
    }
    footer > ${ActionButton} {
        width: 100%;
        min-height: 52px;
        font-size: 16px;
        letter-spacing: -0.01em;
        white-space: normal;
        touch-action: manipulation;
    }
    footer > ${ActionButton}:disabled:not([data-pending]) {
        opacity: ${action.state.disabledOpacity};
    }
    footer > ${ActionButton}:disabled {
        cursor: default;
        opacity: 1;
    }
    .action-label,
    .support {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
    }
    .support {
        min-height: 48px;
    }
    .support button,
    .support a {
        min-height: 44px;
        padding: 0 var(--pad);
        font-size: ${base.font.size.md}px;
    }
    .spinner {
        width: 16px;
        height: 16px;
        border: 2px solid currentColor;
        border-left-color: transparent;
        border-radius: 50%;
    }
    .tick path {
        stroke-dasharray: 24;
    }
    footer small,
    .links a {
        font-size: ${base.font.size.md}px;
        color: var(--oc-muted);
    }
    footer p {
        color: var(--oc-ink);
        margin-bottom: var(--pad);
    }
    .links {
        display: flex;
        gap: var(--pad);
        flex-wrap: wrap;
        justify-content: center;
    }
    .links a {
        min-height: 32px;
        gap: 4px;
    }
    .links a:hover {
        color: var(--oc-ink);
    }
    @media (max-width: ${base.breakpoint.phone}px), (max-height: 700px) {
        h2 {
            font-size: 26px;
        }
    }
    @media (max-width: 350px), (max-height: 560px) {
        --gap: 16px;
        --pad: 12px;
        .hero img {
            display: none;
        }
        footer > ${ActionButton} {
            font-size: ${base.font.size.body}px;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        &[data-closing][data-paid] > aside {
            animation-delay: ${paidHold}ms;
        }
        .content,
        footer p {
            animation: ${reveal} var(--oc-enter) var(--oc-ease);
        }
        .action-label,
        .spinner + span,
        .support > * {
            animation: ${fade} var(--oc-fast) var(--oc-ease);
        }
        .spinner {
            animation: ${spin} calc(4 * var(--oc-standard)) linear infinite;
        }
        .tick path {
            animation: ${draw} var(--oc-enter) var(--oc-ease);
        }
        .group button,
        .auto input,
        > aside > header > button {
            transition: opacity var(--oc-standard) var(--oc-ease),
                background-color var(--oc-fast) var(--oc-ease);
        }
        .suffix svg {
            transition: transform var(--oc-standard) var(--oc-ease);
        }
        @supports (interpolate-size: allow-keywords) {
            details::details-content {
                interpolate-size: allow-keywords;
                height: 0;
                overflow: clip;
                transition: height var(--oc-standard) var(--oc-ease),
                    content-visibility var(--oc-standard) allow-discrete;
            }
            details[open]::details-content {
                height: auto;
            }
        }
    }
    @media (prefers-reduced-motion: reduce) {
        .auto input,
        .auto input::before,
        .line {
            transition: none;
        }
    }
    @media (forced-colors: active) {
        .auto input {
            appearance: auto;
        }
        .auto input:before {
            display: none;
        }
    }
`;
export const Toast = styled.div`
    position: fixed;
    top: max(16px, env(safe-area-inset-top));
    left: 50%;
    transform: translateX(-50%);
    text-align: center;
    width: max-content;
    max-width: calc(100vw - 32px);
    padding: 12px 18px;
    background: ${lobby.vr.panel};
    color: ${lobby.color.ink};
    box-shadow: ${lobby.glass.shadow};
    border-radius: 24px;
    z-index: 15;
    font: ${base.font.weight.medium} ${base.font.size.body}px / 1.4
        ${action.type.family};
    pointer-events: none;
    @media (prefers-reduced-motion: no-preference) {
        animation: ${fade} var(--oc-standard) var(--oc-ease);
    }
    button {
        pointer-events: auto;
        border: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        cursor: pointer;
        text-underline-offset: 3px;
    }
    button:hover {
        text-decoration: underline;
    }
`;
