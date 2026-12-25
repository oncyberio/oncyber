import styled, { keyframes } from "styled-components";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { consoleCreate as ui } from "@styles/tokens/consoleCreate";
import { plainButtons } from "./styles";
import { Modal } from "./PanelStyles";

const { space } = ui;
const chatIn = keyframes`
    from { opacity: 0; transform: translateY(12px) scale(0.97); }
    to { opacity: 1; transform: none; }
`;
const dim = keyframes`
    from { opacity: 0; }
    to { opacity: 1; }
`;

export const SocialDialog = styled(Modal)`
    ${plainButtons}
    font: 400 15px/1.35 var(--oc-font);
    letter-spacing: -0.018em;
    width: min(540px, 94vw);
    @media (max-width: ${ui.phone}px) {
        width: 100%;
    }
    /* Social is a sibling of the console, outside its footer variables. */
    &[data-console-dialog="chat"] {
        --gutter: ${landingTokens.console.space.pad};
        --control-top: calc(
            clamp(68px, 6.175dvh + 22px, 104px) +
                max(1.2dvh, env(safe-area-inset-bottom))
        );
        --dock: calc(var(--control-top) + 12px);
        --lift: calc(var(--keyboard-lift, 0px) + ${space.small}px);
        --edge: max(var(--gutter), env(safe-area-inset-left));
        --inset: ${space.large}px;
        --available: calc(
            100dvh - max(var(--dock), var(--lift)) -
                max(${space.row}px, env(safe-area-inset-top))
        );
        position: fixed;
        inset: auto auto max(var(--dock), var(--lift)) var(--edge);
        margin: 0;
        box-sizing: border-box;
        width: min(
            404px,
            100vw - var(--edge) - max(var(--gutter), env(safe-area-inset-right))
        );
        max-height: var(--available);
        border-radius: ${base.radius.panel}px;
        transform-origin: 32px bottom;
        &::backdrop {
            background: ${ui.backdrop};
            backdrop-filter: blur(5px);
        }
        .body {
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            max-height: calc(var(--available) - 2px);
            padding: var(--inset);
            overflow-y: auto;
        }
        form {
            position: sticky;
            bottom: 0;
            background: ${ui.panel};
            box-shadow: 0 var(--inset) ${ui.panel};
        }
        .social-heading {
            margin-right: 46px;
        }
        .panel-actions {
            margin-top: ${space.medium}px;
        }
        @media (max-width: ${ui.phone}px) {
            --gutter: ${landingTokens.console.space.mobilePad};
            --control-top: calc(62px + max(4px, env(safe-area-inset-bottom)));
            --inset: ${space.medium}px;
        }
        @media (max-height: 510px) and (min-width: 540px) {
            --gutter: 3.5vw;
            --control-top: calc(
                50px + max(1.2dvh, env(safe-area-inset-bottom))
            );
            --inset: ${space.medium}px;
            .body > :is(.panel-actions, p) {
                margin-block: ${space.small}px 0;
            }
        }
        @supports (bottom: anchor(top)) {
            bottom: max(
                calc(anchor(--console-chat top, var(--control-top)) + 12px),
                var(--lift)
            );
        }
        @media (prefers-reduced-motion: no-preference) {
            animation: ${chatIn} ${base.motion.enter}ms ${base.motion.ease};
            &::backdrop {
                animation: ${dim} ${base.motion.standard}ms ${base.motion.ease};
            }
        }
    }
    .plain:not(.dismiss) {
        color: ${ui.secondary};
        min-height: 36px;
    }
    .plain:is(:hover, :focus-visible) {
        color: ${base.color.white};
    }
    .social-heading,
    .row,
    .person,
    form {
        display: flex;
        align-items: center;
        gap: ${space.small}px;
    }
    .social-heading {
        flex-wrap: wrap;
        justify-content: space-between;
        margin-right: 36px;
    }
    h3 {
        font: inherit;
        font-weight: ${base.font.weight.medium};
        margin: ${space.row}px 0 ${space.small}px;
    }
    h3 + p {
        margin-top: 0;
    }
    .panel-actions button {
        max-width: 100%;
        white-space: normal;
    }
    bdi,
    .person > div {
        overflow-wrap: anywhere;
        min-width: 0;
    }
    .person > div,
    .person > bdi,
    form input {
        flex: 1;
        min-width: 0;
    }
    .person {
        padding-block: ${space.small}px;
        line-height: 1.35;
        gap: 12px;
    }
    .person img {
        border-radius: 50%;
        background: var(--oc-surface);
        object-fit: cover;
    }
    .person strong {
        font-weight: ${base.font.weight.medium};
    }
    .person small {
        white-space: normal;
    }
    .person > span,
    .person small {
        color: ${ui.secondary};
    }
    article,
    .roster,
    .chat-log {
        border-top: 1px solid var(--oc-line-strong);
        margin-top: ${space.small}px;
    }
    .roster,
    .chat-log {
        overflow-y: auto;
        scrollbar-width: thin;
        max-height: 24dvh;
    }
    .chat-log {
        min-height: min(12dvh, 100px);
        max-height: min(32dvh, 300px);
    }
    .chat-log .person {
        align-items: flex-start;
    }
    .row,
    form,
    .plain.leave {
        margin-top: ${space.medium}px;
    }
    .row {
        flex-wrap: wrap;
        gap: ${space.medium}px;
    }
    input {
        border: 1px solid var(--oc-line-strong);
        background: var(--oc-canvas);
        border-radius: var(--oc-radius-control);
        width: 100%;
        padding: 12px;
        font: inherit;
        font-size: max(1em, 16px);
        color: inherit;
        letter-spacing: inherit;
    }
    && :is(input, .chat-log):focus-visible {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: ${base.focus.offset}px;
    }
    input::placeholder {
        color: ${ui.secondary};
    }
    input::-webkit-search-cancel-button {
        display: none;
    }
    label {
        display: block;
        margin-top: ${space.medium}px;
    }
    .plain:disabled {
        opacity: 0.5;
    }
    [role="alert"],
    [role="status"] {
        margin-bottom: 0;
    }
`;
