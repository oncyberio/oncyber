import styled, { keyframes } from "styled-components";
import { ActionButton } from "@styles/brand";
import { sidebarScroll, sidebarSurface } from "@styles/brand/sidebar";
import {
    actionTokens as action,
    baseTokens as base,
    landingTokens as landing,
} from "@styles/tokens";
import { commerceTokens as commerce } from "@styles/tokens/commerce";
import { checkoutPlacement } from "../checkoutPlacement";

export const paidHold = commerce.paidHold;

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
    /* Above ExperienceShell (10010) and visitor panels (10020) while
       Privy (999999) owns focus outside the browser's top layer. */
    z-index: 10030;
    /* Switching dialog modes requires close() then show()/showModal().
       Avoid display:none between them, which restarts the sidebar slide. */
    &:not([open]) {
        display: flex;
        justify-content: flex-end;
        visibility: hidden;
    }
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
        padding-top: max(
            var(--pad),
            var(--checkout-safe-top, env(safe-area-inset-top, 0px))
        );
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
    /* Grow the limit controls downwards without recentering the sighting. */
    &[data-birdwatch] .content {
        --scene: clamp(100px, 90svh - 594px, 168px);
        flex: none;
        margin-block-start: max(0px, 40svh - 236px - var(--scene));
    }
    .hero .bird-art {
        display: block;
        position: relative;
        overflow: hidden;
        aspect-ratio: 16 / 9;
        width: min(100%, var(--scene) * 16 / 9);
        margin-bottom: 10px;
        border-radius: var(--pad);
        background: radial-gradient(
            circle at 45% 30%,
            var(--oc-line-strong),
            var(--oc-surface)
        );
    }
    .hero .bird-art :is(img, video) {
        position: absolute;
        inset: 0;
        display: block;
        width: 100%;
        height: 100%;
        margin: 0;
        object-fit: contain;
        filter: none;
    }
    .bird-art video:not([data-playing]) {
        opacity: 0;
    }
    .bird-art button {
        position: absolute;
        right: 6px;
        bottom: 6px;
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border: none;
        border-radius: 50%;
        color: var(--oc-ink);
        background: color-mix(in srgb, var(--oc-panel) 72%, transparent);
    }
    @media (hover: hover) {
        .bird-art:not(:hover, :focus-within) button {
            opacity: 0;
        }
    }
    &[data-birdwatch] {
        .content {
            row-gap: 12px;
            padding-bottom: 8px;
        }
        .hero h2,
        .hero p {
            overflow-wrap: anywhere;
        }
        .bird-details {
            color: var(--oc-secondary);
            font-size: ${base.font.size.md}px;
            border-top: 1px solid var(--oc-line);
        }
        .bird-details summary {
            padding-inline: 0;
            min-height: 44px;
            justify-content: space-between;
        }
        .bird-details .breakdown {
            gap: 10px;
            padding-bottom: 8px;
        }
        .bird-details bdi {
            overflow-wrap: anywhere;
        }
        .swap-note {
            padding: 8px 4px 12px;
            line-height: 1.35;
            text-wrap: balance;
        }
        footer {
            padding-bottom: max(env(safe-area-inset-bottom), 12px);
        }
        .support {
            min-height: 36px;
        }
        @media (min-height: 761px) and (max-height: 860px) {
            --gap: 14px;
            .scroll {
                padding-top: 10px;
            }
            .content {
                row-gap: 10px;
            }
        }
        @media (max-height: 640px) {
            .content {
                row-gap: 6px;
            }
            .swap-note {
                padding: 4px 0 8px;
            }
            > aside > header {
                padding-top: 4px;
            }
            .scroll {
                padding-top: 4px;
            }
            .support {
                min-height: 28px;
            }
            footer {
                padding-bottom: max(4px, env(safe-area-inset-bottom));
            }
        }
    }
    @media (max-height: 760px) {
        &[data-birdwatch] .hero {
            grid-template-columns: auto minmax(0, 1fr);
            justify-items: start;
            text-align: start;
            gap: 3px 12px;
            padding-bottom: 0;
        }
        &[data-birdwatch] .hero .bird-art {
            grid-row: span 2;
            width: 96px;
            margin: 0;
            align-self: center;
            border-radius: 9px;
        }
        &[data-birdwatch] .hero h2 {
            font-size: clamp(20px, 6vw, 22px);
        }
        &[data-birdwatch] .hero p {
            font-size: 14px;
        }
    }
    @media (min-width: 640px) and (max-height: 540px) {
        &[data-birdwatch]:has(.bird-limit) {
            --gap: 12px;
            padding: 8px;
            > aside {
                width: 624px;
            }
            .content {
                max-width: none;
                grid-template-columns: 1fr 1fr;
                grid-template-rows: auto auto 1fr;
                column-gap: 24px;
            }
            .bird-limit {
                grid-area: 1 / 2 / 4;
            }
            footer {
                grid-template-columns: 1fr 1fr;
                column-gap: 24px;
                align-items: center;
                padding-bottom: max(10px, env(safe-area-inset-bottom));
            }
            .swap-note {
                padding: 0;
            }
            .support {
                grid-column: 1;
                min-height: 20px;
            }
            .actions {
                grid-column: 2;
                grid-row: 1 / 3;
            }
        }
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
    .hero .balance {
        font-size: clamp(32px, 10vw, 42px);
        font-weight: ${base.font.weight.medium};
        overflow-wrap: anywhere;
        letter-spacing: -0.04em;
    }
    .balance span {
        font-size: 0.52em;
        font-weight: ${base.font.weight.regular};
        letter-spacing: -0.02em;
        color: var(--oc-secondary);
    }
    .hero .network {
        justify-content: center;
        min-height: 44px;
        color: var(--oc-secondary);
    }
    .hero .network:hover:enabled {
        color: var(--oc-ink);
    }
    .transfer-symbol {
        display: grid;
        place-items: center;
        width: 48px;
        height: 48px;
        margin-bottom: var(--pad);
        border-radius: 50%;
        color: var(--oc-panel);
        background: var(--oc-ink);
    }
    .transfer-symbol[data-progress] {
        background: var(--oc-surface);
        color: var(--oc-ink);
    }
    .transfer-hint {
        display: grid;
        place-items: center;
        min-height: 32px;
        text-align: center;
    }
    .hero > img {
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
    .group > details:not(:first-child) summary.line,
    .group > button.line:not(:first-child) {
        border-top-left-radius: 0;
        border-top-right-radius: 0;
    }
    .group > details:not(:last-child) summary.line,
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
    .pay-source {
        display: flex;
        align-items: center;
    }
    .pay-source .line {
        min-width: 0;
    }
    .group .pay-source > .line {
        border-radius: var(--oc-radius-control) var(--oc-radius-control) 0 0;
    }
    .pay-source .retry-balance {
        min-width: 44px;
        height: 44px;
        justify-content: center;
    }
    .pay-source .line .add {
        font-size: 16px;
    }
    &[data-funding] .hero:has(.funding-back) {
        position: relative;
        min-height: 44px;
        align-items: center;
        padding: 0 44px;
    }
    .hero .funding-back {
        position: absolute;
        left: 0;
        top: 0;
        height: 44px;
        width: 44px;
        justify-content: center;
        border-radius: var(--oc-radius-control);
        background: var(--oc-surface);
    }
    &[data-funding] .hero h2 {
        font-size: 24px;
    }
    &[data-bridge] .content {
        flex: none;
        margin-block-start: max(0px, min(11svh, 42svh - 285px));
    }
    &[data-bridge] footer {
        padding-bottom: max(
            env(safe-area-inset-bottom),
            clamp(8px, 16svh - 100px, 48px)
        );
    }
    &[data-bridge] .support {
        min-height: 40px;
    }
    @media (min-width: 540px) and (max-height: 540px) {
        &[data-bridge] .content {
            max-width: none;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            column-gap: 20px;
            margin-block: auto;
        }
        &[data-bridge] .content:has(.networks) .hero {
            grid-column: 1/-1;
        }
        &[data-bridge] footer {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            column-gap: 20px;
            align-items: center;
            padding-bottom: max(env(safe-area-inset-bottom), 8px);
        }
        &[data-bridge] footer > p {
            grid-column: 1/-1;
        }
        &[data-bridge] footer .support {
            grid-column: 1;
            grid-row: 2;
        }
        &[data-bridge] footer .actions {
            grid-column: 2;
            grid-row: 2;
        }
        &[data-bridge] footer .actions button {
            min-height: 44px;
        }
        &[data-bridge] > aside {
            width: min(624px, 100%);
        }
    }
    .line .add {
        margin-inline-start: auto;
        font-weight: ${base.font.weight.medium};
        font-variant-numeric: tabular-nums;
    }
    .line .add svg {
        padding: 5px;
        background: var(--oc-hover);
        border-radius: 50%;
    }
    .line:enabled:is(:hover, :focus-visible) .add svg {
        background: var(--oc-ink);
        color: var(--oc-panel);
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
    .limit {
        display: grid;
        gap: 6px;
        justify-items: start;
    }
    .meter {
        width: 100%;
    }
    .meter {
        height: 4px;
        margin: 6px 0;
        background: ${base.color.line.strong};
        border-radius: ${action.radius.pill}px;
    }
    .meter span {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: linear-gradient(
            90deg,
            ${base.color.selectionStart},
            ${base.color.selectionEnd}
        );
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
    .destination p {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    .destination code,
    .expanded code {
        max-width: 22ch;
        font-size: ${base.font.size.md}px;
        word-break: break-all;
        line-height: 1.5;
    }
    .deposit-status,
    #amount-hint {
        text-align: center;
    }
    #amount-hint {
        min-height: 3em;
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
        justify-content: center;
        align-items: baseline;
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
        font-size: clamp(32px, 10vw, 42px);
        text-align: center;
        min-width: 0;
        border: 0;
        background: transparent;
        padding: 8px 0;
    }
    .entry > span {
        font-size: 20px;
    }
    .entry input:focus-visible {
        outline: none;
    }
    .entry:focus-within {
        border-color: var(--oc-ink);
    }
    .shortcuts {
        display: flex;
        justify-content: center;
        gap: 8px;
    }
    .shortcuts .link {
        justify-content: center;
        flex: 1;
        min-height: 44px;
        border-radius: ${action.radius.pill}px;
        background: var(--oc-surface);
        border: 1px solid transparent;
        font-size: ${base.font.size.body}px;
        font-weight: ${base.font.weight.medium};
    }
    .shortcuts .link[aria-pressed="true"],
    .shortcuts .link:hover:enabled {
        background: var(--oc-hover);
        color: var(--oc-ink);
        border-color: var(--oc-line-strong);
    }
    .confirm-address {
        position: relative;
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        font-size: ${base.font.size.md}px;
        cursor: pointer;
    }
    .confirm-address input {
        appearance: none;
        flex: none;
        width: 20px;
        height: 20px;
        margin: 0;
        border-radius: 6px;
        border: 1px solid var(--oc-muted);
        cursor: pointer;
        background: var(--oc-surface);
    }
    .confirm-address svg {
        position: absolute;
        left: 3px;
        color: var(--oc-panel);
        stroke-width: 2.5;
        pointer-events: none;
        opacity: 0;
    }
    .confirm-address input:checked {
        background: var(--oc-ink);
        border-color: var(--oc-ink);
    }
    .confirm-address input:checked + svg {
        opacity: 1;
    }
    .links .link {
        color: var(--oc-secondary);
    }
    .links .link:hover:enabled {
        color: var(--oc-ink);
    }
    .links .link {
        min-height: 44px;
        padding: 0 4px;
        font-size: ${base.font.size.md}px;
    }
    .refresh {
        padding: 8px;
    }
    .back {
        align-self: flex-start;
        min-height: 44px;
        flex-shrink: 0;
        margin-bottom: 8px;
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
    .actions {
        display: grid;
        grid-auto-columns: minmax(0, 1fr);
        grid-auto-flow: column;
        gap: 10px;
    }
    .actions > ${ActionButton} {
        width: 100%;
        min-width: 0;
        overflow-wrap: anywhere;
        padding-inline: 8px;
        min-height: 52px;
        font-size: 16px;
        letter-spacing: -0.01em;
        white-space: normal;
        touch-action: manipulation;
    }
    .actions > ${ActionButton}:disabled:not([data-pending]) {
        opacity: ${action.state.disabledOpacity};
    }
    .actions > ${ActionButton}:disabled {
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
        .hero > img {
            display: none;
        }
        .actions > ${ActionButton} {
            font-size: ${base.font.size.body}px;
        }
    }
    /* Keep the action stationary as the limit opens. Spend the bottom
       whitespace first, then move the bottle beside the title. */
    &[data-drink] footer,
    &[data-bridge] footer {
        padding-bottom: max(
            env(safe-area-inset-bottom),
            clamp(12px, 40svh - 336px, 96px)
        );
    }
    &[data-bridge] {
        --gap: 16px;
    }
    @media (max-height: 900px) {
        &[data-drink] {
            --gap: 16px;
        }
        &[data-drink] .hero img {
            width: clamp(56px, 80svh - 580px, 120px);
            margin-bottom: 6px;
        }
    }
    @media (max-height: 785px) {
        &[data-drink] .hero {
            grid-template-columns: auto 1fr;
            justify-items: start;
            text-align: start;
            gap: 2px 10px;
            padding-bottom: 0;
        }
        &[data-drink] .hero img {
            display: block;
            grid-row: span 2;
            width: 54px;
            margin: 0;
        }
        &[data-drink] h2 {
            font-size: 22px;
        }
        &[data-drink] .hero p {
            font-size: ${base.font.size.body}px;
        }
        &[data-drink] .content {
            row-gap: 12px;
            padding-bottom: 12px;
        }
        &[data-drink] .scroll {
            padding-top: 8px;
        }
        &[data-drink] .line {
            min-height: 48px;
        }
        &[data-drink] .support {
            min-height: 36px;
        }
        &[data-bridge] {
            --gap: 12px;
        }
        &[data-bridge] .support {
            min-height: 36px;
        }
    }
    @media (max-height: 620px) {
        &[data-drink] .line {
            min-height: 44px;
        }
        &[data-drink] .content,
        &[data-bridge] .content {
            row-gap: 8px;
            padding-bottom: 6px;
        }
        &[data-bridge] .hero p {
            display: none;
        }
        &[data-bridge] .scroll {
            padding-top: 2px;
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
        .line {
            transition: none;
        }
    }
    @media (forced-colors: active) {
        .confirm-address input {
            appearance: auto;
        }
        .confirm-address svg {
            display: none;
        }
    }
    ${checkoutPlacement}
`;
