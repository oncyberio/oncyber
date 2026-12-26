import styled, { keyframes } from "styled-components";
import {
    baseTokens as base,
    lobbyTokens as lobby,
    landingTokens,
} from "@styles/tokens";
import { consoleCreate } from "@styles/tokens/consoleCreate";
import { conversationStyles } from "@features/lobby/conversationStyles";
import { portraitStage } from "./display";

const { space } = consoleCreate;
const ui = landingTokens.console;
const appear = keyframes`
    from { opacity:0; transform:translateY(6px); }
`;

export const Conversation = styled.section`
    ${conversationStyles}
    position:absolute;
    inset: 5% var(--brief-inset) 5% auto;
    width: calc((100vw - 2 * var(--brief-inset)) * 0.38);
    letter-spacing: normal;
    display: flex;
    align-items: center;
    --room: clamp(14px, 2.4dvh, 32px);
    .dialogue {
        display: flex;
        width: 100%;
        max-height: 100%;
        flex-direction: column;
        gap: var(--room);
        pointer-events: auto;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 6px;
        scrollbar-width: thin;
    }
    @media (prefers-reduced-motion: no-preference) {
        .dialogue,
        .current h2 {
            animation: ${appear} var(--oc-enter) var(--oc-ease) both;
        }
    }
    .progress,
    .prompt-links,
    .actions {
        display: flex;
        align-items: center;
        gap: ${space.small}px;
        color: ${ui.secondary};
        font-size: max(${base.font.size.md}px, 0.9em);
    }
    .progress {
        border-bottom: 1px solid ${base.color.line.default};
        padding-bottom: ${space.medium}px;
    }
    .progress > :last-child {
        margin-left: auto;
    }
    .progress .label {
        font-weight: ${base.font.weight.medium};
        color: ${base.color.white};
    }
    .starting {
        display: flex;
        padding: 3px;
        border-radius: 99px;
        background: ${base.color.line.soft};
    }
    .starting button.plain {
        min-height: 34px;
        padding: 0 0.83em;
        border-radius: inherit;
    }
    .starting [aria-pressed="true"] {
        background: ${base.color.line.default};
        color: ${base.color.white};
    }
    .plain:is(:focus-visible, :hover) {
        color: ${base.color.white};
    }
    .previous {
        width: 32px;
        min-height: 32px;
        border-radius: 50%;
        background: ${base.color.line.soft};
    }
    .chat-log {
        max-height: 30dvh;
        min-height: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 1em;
        font-size: max(0.95em, ${base.font.size.body}px);
        mask-image: linear-gradient(transparent, ${base.color.white} 14px);
        scroll-padding-block: 1em;
    }
    .chat-log > :first-child {
        padding-top: 14px;
    }
    .chat-line {
        color: ${ui.secondary};
    }
    .chat-message {
        align-items: center;
        font-size: inherit;
        padding: 0.27em 0 0;
        overflow-wrap: anywhere;
    }
    .chat-avatar {
        width: 1.55em;
        height: 1.55em;
        flex-basis: 1.55em;
    }
    .chat-text {
        min-width: 0;
    }
    .current {
        display: grid;
        gap: var(--room);
    }
    .counter {
        font: ${base.font.size.sm}px / 1.4 var(--oc-mono);
        color: ${ui.secondary};
    }
    h2,
    h3,
    p {
        margin: 0;
    }
    h2,
    h3 {
        line-height: 1.07;
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.043em;
        font-size: clamp(28px, min(3.2vw, 5.6dvh), 72px);
        text-wrap: balance;
    }
    .current > p,
    dialog p {
        font-size: 1em;
        color: ${lobby.color.controlInk};
        line-height: 1.45;
        text-wrap: pretty;
    }
    .options {
        display: flex;
        flex-wrap: wrap;
        gap: ${space.small}px;
    }
    svg {
        width: 1.2em;
        height: 1.2em;
        flex: none;
    }
    .options button {
        font-size: max(0.92em, ${base.font.size.md}px);
        gap: 0.5em;
        padding: 0.66em 1em;
        min-height: 42px;
    }
    .chat-composer {
        height: clamp(52px, 6.3dvh, 74px);
        padding: ${space.small}px;
        border-color: ${base.color.line.strong};
        background: ${base.color.line.subtle};
        border-radius: ${base.radius.card}px;
    }
    .chat-input-bar input {
        font-size: max(16px, 1em);
    }
    .chat-composer > button {
        min-height: 0;
        height: 100%;
        aspect-ratio: 1;
        padding: 0;
        font-size: 1em;
    }
    .prompt-links,
    .actions {
        justify-content: space-between;
        flex-wrap: wrap;
    }
    .prompt-links :is(button, a),
    .actions a {
        min-height: 32px;
        text-decoration: none;
    }
    && :is(button, a, textarea, [role="log"]):focus-visible,
    .chat-composer:focus-within {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    dialog .body {
        display: flex;
        flex-direction: column;
        gap: ${space.medium}px;
    }
    dialog h3 {
        font-size: 2em;
        padding-right: ${space.panel}px;
    }
    textarea {
        min-height: 84px;
        width: 100%;
        padding: ${space.medium}px;
        border-radius: var(--oc-radius-control);
        border: 1px solid var(--oc-line-strong);
        background: var(--oc-canvas);
        color: inherit;
        font: inherit;
        font-size: max(16px, 1em);
        line-height: 1.5;
        resize: vertical;
        user-select: text;
    }
    @media ${portraitStage} {
        width: auto;
        inset: calc(var(--brief-top) + 1.5dvh) calc(var(--pad) - 6px) 0;
        --room: clamp(10px, 1.7dvh, 17px);
        h2 {
            font-size: clamp(24px, min(7.4vw, 3.8dvh), 42px);
        }
        .progress {
            padding-bottom: ${space.small}px;
        }
        .chat-log {
            max-height: 12dvh;
        }
        .options button {
            min-height: 36px;
            padding: 0.54em 0.83em;
        }
        .chat-composer {
            height: 48px;
            padding: 6px;
        }
    }
    @media (max-height: 690px), (max-width: 375px) {
        --room: ${space.small}px;
        .progress {
            padding-bottom: ${space.small}px;
        }
        .starting button.plain {
            min-height: 29px;
            padding: 0 0.55em;
        }
        .chat-log {
            max-height: 11dvh;
        }
        .options button {
            min-height: 34px;
            padding: 0.5em 0.7em;
        }
        h2 {
            font-size: clamp(21px, 3.8dvh, 32px);
        }
    }
    @media (max-width: 440px), (max-height: 510px) {
        .progress:has(.starting) .label {
            display: none;
        }
        .starting button.plain {
            padding-inline: 0.6em;
        }
    }
    @media (max-height: 640px) {
        --room: 6px;
        .progress {
            padding-bottom: 4px;
        }
        .progress,
        .prompt-links {
            font-size: ${base.font.size.sm}px;
        }
        .current > p {
            font-size: ${base.font.size.md}px;
            line-height: 1.3;
        }
        .options button {
            font-size: ${base.font.size.md}px;
        }
        .chat-log {
            mask-image: none;
            min-height: 24px;
            gap: 6px;
        }
        .chat-log > :first-child {
            padding-top: 0;
        }
        .chat-composer {
            height: 42px;
            padding: 4px;
        }
        &[data-command] .progress {
            display: none;
        }
        &[data-command] .options {
            flex-wrap: nowrap;
            overflow-x: auto;
            scrollbar-width: none;
            margin: -5px;
            padding: 5px;
        }
        .current {
            min-width: 0;
            grid-template-columns: minmax(0, 1fr);
        }
    }
    @media (max-height: 510px) {
        inset-block: 0;
        .starting button.plain {
            min-height: 26px;
        }
    }
    html[data-keyboard-open] & {
        align-items: flex-end;
        .progress,
        .chat-log,
        .options,
        .current > p:not([role="alert"]),
        .prompt-links {
            display: none;
        }
        h2 {
            font-size: clamp(18px, 3dvh, 26px);
        }
    }
`;

export const Picture = styled.div`
    position: absolute;
    inset: 0;
    > canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }
    @media (prefers-reduced-motion: no-preference) {
        > canvas,
        .cast > div,
        .caption,
        .bindings span {
            animation: ${appear} var(--oc-enter) var(--oc-ease) both;
        }
    }
    &::after {
        content: "";
        position: absolute;
        inset: 0;
        background: linear-gradient(
            ${ui.shade},
            transparent 22%,
            transparent 72%,
            ${ui.edge}
        );
    }
    .cast {
        display: flex;
        justify-content: center;
        align-items: flex-end;
        position: absolute;
        inset: 0 0 21%;
        gap: 4%;
    }
    .cast > div {
        position: relative;
        height: 50%;
        max-width: 15%;
        aspect-ratio: 0.58;
    }
    .cast > div:nth-child(1):nth-last-child(2),
    .cast > div:nth-child(2):nth-last-child(3) {
        margin-right: 22%;
    }
    .cast > div::before {
        content: "";
        position: absolute;
        inset: auto 6% 0;
        height: 10%;
        background: radial-gradient(ellipse, ${ui.edge}, transparent 70%);
    }
    .cast img {
        position: absolute;
        bottom: 0;
        width: 100%;
        max-height: 100%;
        object-fit: contain;
        object-position: bottom;
        filter: brightness(0.92);
    }
    .caption,
    .bindings,
    .fallback {
        position: absolute;
        z-index: 2;
        display: flex;
        gap: 0.5em;
        left: 5%;
        right: 5%;
        text-shadow: ${ui.textShadow};
    }
    .caption {
        top: 5%;
        flex-direction: column;
        align-items: flex-start;
    }
    .caption strong {
        font-size: clamp(25px, 2.7vw, 76px);
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.05em;
        max-width: 100%;
        text-shadow: 0 1px 12px ${ui.edge};
    }
    .bindings {
        bottom: 4%;
        justify-content: center;
    }
    .fallback {
        top: 5%;
        left: auto;
        max-width: 35%;
        white-space: normal;
        border-radius: ${base.radius.card}px;
    }
    .fallback ~ .caption {
        right: 42%;
    }
    span,
    strong {
        display: block;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    span {
        max-width: 70%;
        border-radius: 99px;
        background: ${ui.glass};
        padding: 0.5em 0.88em;
        font-size: clamp(12px, 1vw, 20px);
    }
    svg {
        vertical-align: middle;
        margin-right: 0.43em;
        width: 1.2em;
        height: 1.2em;
    }
    @media ${portraitStage} {
        .caption {
            top: 4%;
            gap: 2px;
        }
        .caption strong {
            font-size: clamp(18px, 4.5vw, 32px);
        }
        span {
            padding: 0.37em 0.62em;
        }
    }
`;
