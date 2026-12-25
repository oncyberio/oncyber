import styled, { keyframes } from "styled-components";
import {
    baseTokens as base,
    landingTokens,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { consoleCreate as ui } from "@styles/tokens/consoleCreate";
import { plainButtons } from "./styles";
import { Modal } from "./PanelStyles";

const { space } = ui;
const { size, weight } = base.font;
const type = landingTokens.console.type.panel;
const { line, white } = base.color;
const chatIn = keyframes`
    from { opacity: 0; transform: translateX(-20px); }
`;
const sheetIn = keyframes`
    from { transform: translateY(100%); }
`;
const dim = keyframes`
    from { opacity: 0; }
`;

export const SocialDialog = styled(Modal)`
    ${plainButtons}
    font: ${weight.regular} ${size.body}px/1.5 var(--oc-font);
    letter-spacing: normal;
    &[data-console-dialog="party"] {
        &,
        button,
        input {
            font-kerning: normal;
        }
        @media (min-width: 366px) {
            .chat-log .person {
                font-size: ${type.reading}px;
                gap: 10px;
            }
        }
    }
    &[data-console-dialog] {
        --gutter: 14px;
        --dock: max(var(--gutter), env(safe-area-inset-bottom));
        --inset: 20px;
        --available: calc(
            100dvh - var(--dock) - max(var(--gutter), env(safe-area-inset-top))
        );
        position: fixed;
        inset: auto auto var(--dock)
            max(var(--gutter), env(safe-area-inset-left));
        margin: 0;
        box-sizing: border-box;
        width: 354px;
        height: var(--available);
        max-height: var(--available);
        overflow: hidden;
        background: ${ui.panel};
        box-shadow: var(--oc-shadow);
        &::backdrop {
            background: transparent;
            backdrop-filter: none;
        }
        @media (prefers-reduced-motion: no-preference) {
            animation: ${chatIn} ${base.motion.enter}ms ${base.motion.ease};
        }
        .body {
            display: flex;
            flex-direction: column;
            box-sizing: border-box;
            height: 100%;
            padding: var(--inset);
            overflow-y: auto;
            overscroll-behavior: contain;
            scrollbar-width: thin;
        }
        .body > * {
            flex-shrink: 0;
        }
        .grip {
            display: none;
        }
        .plain.dismiss {
            top: var(--inset);
            right: var(--inset);
            background: ${line.subtle};
        }
        .social-heading {
            margin-right: 44px;
            min-height: 36px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 4px;
        }
        .float-chat {
            width: 36px;
            flex: none;
            border-radius: 50%;
        }
        .float-chat:hover,
        .people-toggle:hover {
            background: ${line.subtle};
        }
        .social-heading h2 {
            margin-right: auto;
            font-size: ${type.title};
            line-height: 1.22;
            letter-spacing: ${type.titleTracking};
        }
        .people-toggle {
            position: relative;
            gap: 5px;
            font-weight: ${weight.medium};
            padding: 0 8px;
            border-radius: var(--oc-radius-control);
            &[aria-pressed="true"] {
                color: ${white};
                background: ${line.subtle};
            }
        }
        .new-count {
            position: absolute;
            top: -6px;
            right: -4px;
            font-size: ${size.xs}px;
            line-height: 1.25;
            padding: 2px 6px;
            border-radius: 20px;
            color: ${base.color.frame};
            background: ${white};
        }
        .panel-actions {
            margin-top: 12px;
            border-bottom: 1px solid ${line.default};
            gap: 18px;
        }
        .panel-actions button {
            position: relative;
            display: inline-flex;
            height: 44px;
            min-height: 44px;
            padding: 0;
            color: ${ui.secondary};
            font: inherit;
            font-weight: ${weight.medium};
            background: transparent;
            border: none;
            border-radius: 0;
            white-space: nowrap;
            max-width: 100%;
            &:hover,
            &[aria-pressed="true"] {
                color: ${white};
            }
            &[aria-pressed="true"]::after {
                position: absolute;
                content: "";
                inset: auto 0 -1px;
                height: 2px;
                border-radius: 2px;
                background: currentColor;
            }
        }
        .panel-actions .party-chip {
            max-width: calc(100% - 130px);
            bdi {
                overflow: hidden;
                white-space: nowrap;
                text-overflow: ellipsis;
            }
            svg {
                flex: none;
            }
        }
        .panel-actions .compact-new {
            width: 40px;
            margin-left: auto;
        }
        .body > :is(.chat-log, .people-list) {
            flex: 1 1 auto;
            min-height: 96px;
            overflow-y: auto;
            scrollbar-width: thin;
            overscroll-behavior: contain;
        }
        .body > .people-list {
            min-height: 160px;
        }
        .composer {
            position: sticky;
            bottom: 0;
            margin-top: ${space.medium}px;
            display: flex;
            align-items: center;
            gap: ${space.small}px;
            background: ${ui.panel};
            box-shadow: 0 var(--inset) ${ui.panel};
        }
        .composer:not([data-creating]) {
            input {
                background: ${line.subtle};
                padding-inline: 16px 60px;
                border-radius: 28px;
                height: 50px;
            }
            button {
                position: absolute;
                right: 5px;
                width: 40px;
                height: 40px;
                padding: 0;
                min-width: 0;
                &:disabled {
                    background: ${line.default};
                    color: ${white};
                    opacity: 1;
                }
            }
        }
        @media (max-height: 510px) and (min-width: 540px) {
            --gutter: 8px;
            --inset: ${space.medium}px;
        }
        @media (max-width: ${ui.phone}px) {
            --dock: var(--keyboard-lift, 0px);
            --gutter: 12px;
            &::backdrop {
                background: ${ui.backdrop};
                backdrop-filter: blur(5px);
            }
            --inset: clamp(16px, 5vw, 24px);
            inset: auto 0 var(--dock);
            max-width: 100%;
            width: 100%;
            height: clamp(518px, 78dvh, 630px);
            border-width: 1px 0 0;
            border-radius: 26px 26px 0 0;
            .body {
                padding-top: 0;
                padding-bottom: max(var(--inset), env(safe-area-inset-bottom));
            }
            .grip {
                display: grid;
                place-items: center;
                height: 26px;
                margin: 0 calc(-1 * var(--inset));
                touch-action: none;
                &::after {
                    content: "";
                    height: 4px;
                    width: 36px;
                    border-radius: 4px;
                    background: ${line.hover};
                }
            }
            .plain.dismiss {
                top: 26px;
            }
            .panel-actions .party-chip svg {
                display: none;
            }
            .social-heading .people-toggle {
                min-height: 40px;
            }
            @media (prefers-reduced-motion: no-preference) {
                animation: ${sheetIn} 320ms ${base.motion.ease};
                &::backdrop {
                    animation: ${dim} ${base.motion.standard}ms
                        ${base.motion.ease};
                }
                &:not([data-dragging]) {
                    transition: translate 220ms ${base.motion.ease};
                }
            }
        }
    }
    @media (max-width: ${ui.phone}px), (pointer: coarse) {
        html[data-keyboard-open] &[data-console-dialog] {
            --dock: var(--keyboard-lift, 0px);
            bottom: var(--dock);
            height: var(--available);
            .body {
                padding-bottom: 10px;
            }
            .quick-actions,
            .native-share {
                display: none;
            }
            .panel-actions {
                margin-top: 0;
            }
            .audience {
                margin: 6px 0;
            }
            .body > .chat-log {
                min-height: 58px;
            }
            .composer {
                margin-top: 8px;
            }
            @media (orientation: landscape) and (max-height: 510px) {
                --inset: 10px;
                --available: calc(100dvh - var(--dock) - 6px);
                .panel-actions,
                .empty-chat,
                .grip {
                    display: none;
                }
                .body {
                    padding-top: 6px;
                }
                .plain.dismiss {
                    top: 6px;
                }
                .body > .chat-log {
                    min-height: 0;
                }
            }
        }
    }
    .plain:not(.dismiss) {
        color: ${ui.secondary};
        min-height: 36px;
    }
    .quick-actions {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        gap: 10px;
        margin-top: 18px;
    }
    .quick-actions .plain {
        border-radius: ${base.radius.card}px;
        border: 1px solid ${line.default};
        color: ${white};
        background: linear-gradient(115deg, ${line.soft}, ${line.faint});
        flex-direction: column;
        align-items: stretch;
        text-align: start;
        white-space: normal;
        overflow-wrap: anywhere;
        padding: 14px;
        gap: 3px;
        transition: border-color var(--oc-standard),
            background-color var(--oc-standard);
        &:is(:hover, :focus-visible) {
            border-color: ${line.selected};
            background-color: ${line.subtle};
        }
        strong {
            font-weight: ${weight.medium};
            font-size: ${type.cardTitle}px;
            line-height: 1.3;
            letter-spacing: ${type.cardTracking};
        }
        .play-sub {
            color: ${ui.secondary};
            font-size: ${size.md}px;
            line-height: 1.4;
        }
        .play-art {
            color: ${white};
            display: flex;
            align-items: center;
            justify-content: space-between;
            height: 28px;
            margin-bottom: 10px;
            svg:last-child {
                color: ${ui.secondary};
            }
        }
        .members {
            display: flex;
            align-items: center;
            img,
            b {
                border: 2px solid ${ui.panel};
                width: 28px;
                height: 28px;
                border-radius: 50%;
                object-fit: cover;
            }
            b {
                display: grid;
                place-items: center;
                font-size: 12px;
                background: ${ui.hover};
            }
            > :not(:first-child) {
                margin-left: -10px;
            }
        }
    }
    .plain:is(:hover, :focus-visible) {
        color: ${white};
    }
    .row,
    .person,
    .audience {
        display: flex;
        align-items: center;
        gap: ${space.small}px;
    }
    .audience {
        margin: 12px 0;
        font-size: ${size.md}px;
        line-height: 1.4;
        text-wrap: pretty;
        svg {
            flex: none;
        }
        img {
            width: 24px;
            height: 24px;
            border-radius: 50%;
        }
    }
    .empty-chat {
        display: flex;
        height: 100%;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        color: ${ui.secondary};
    }
    .people-list h3 {
        font: ${weight.medium} ${size.md}px / 1.4 var(--oc-font);
        letter-spacing: ${type.labelTracking};
        color: ${ui.secondary};
        margin: ${space.row}px 0 ${space.small}px;
    }
    .people-list p {
        margin-block: 4px 12px;
    }
    .person {
        padding-block: ${space.small}px;
        gap: 12px;
    }
    bdi,
    .person > div {
        overflow-wrap: anywhere;
        min-width: 0;
    }
    .person > div,
    form input {
        flex: 1;
        min-width: 0;
    }
    .person img,
    .seat-id {
        border-radius: 50%;
        background: var(--oc-surface);
        object-fit: cover;
    }
    .seat-id {
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        background: ${line.soft};
        font-weight: ${weight.medium};
    }
    .person strong {
        font-weight: ${weight.medium};
    }
    .people-list .person {
        box-sizing: border-box;
        min-height: 56px;
        padding-block: 5px;
        font-size: ${type.reading}px;
        line-height: 1.35;
        .identity {
            display: flex;
            align-items: center;
            gap: 5px;
        }
        bdi,
        small {
            display: block;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        bdi,
        .host,
        .plain {
            font-weight: ${weight.medium};
        }
        small,
        .plain {
            font-size: ${size.md}px;
        }
        small {
            margin-top: 2px;
            color: ${ui.secondary};
        }
        .host,
        .self {
            flex: none;
            color: ${ui.secondary};
        }
        .self {
            font-size: ${size.body}px;
        }
        .host {
            font-size: ${size.xs}px;
            letter-spacing: ${type.labelTracking};
            line-height: 18px;
            padding: 0 7px;
            border-radius: 10px;
            background: ${line.soft};
        }
        button,
        img,
        .seat-id {
            flex: none;
        }
        button {
            min-height: 40px;
        }
        button:not(.plain) {
            padding-inline: 12px;
        }
    }
    .chat-log {
        display: flex;
        flex-direction: column;
        overflow-anchor: none;
        .person {
            flex: none;
            align-items: flex-start;
            gap: ${space.small}px;
            padding-block: 5px;
            line-height: 1.5;
            font-size: ${size.body}px;
            text-wrap: pretty;
            &:first-child {
                margin-top: auto;
            }
            img {
                width: 20px;
                height: 20px;
                margin-top: 1px;
            }
            strong {
                margin-right: 2px;
                color: ${white};
            }
            .chat-text {
                white-space: pre-wrap;
                text-wrap: pretty;
                color: ${lobby.color.controlInk};
            }
        }
    }
    .plain.leave,
    .row {
        margin-top: ${space.medium}px;
    }
    .row {
        flex-wrap: wrap;
        gap: ${space.medium}px;
    }
    input {
        box-sizing: border-box;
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
        outline: ${base.focus.width}px solid ${white};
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
    @media (max-width: 390px) {
        .people-list .person {
            gap: 7px;
        }
        .social-heading .people-toggle {
            padding-inline: 4px;
        }
        .quick-actions .plain {
            padding: 11px;
        }
    }
    @media (max-width: 365px) {
        .social-heading .people-toggle svg {
            display: none;
        }
    }
    @media (max-height: 660px) {
        .quick-actions {
            margin-top: 10px;
        }
        .quick-actions .plain {
            padding-block: 9px;
            .play-art {
                margin-bottom: 3px;
            }
        }
        &[data-console-dialog] .panel-actions {
            margin-top: 6px;
        }
    }

    /* Match the game HUD. Only the text and composer sit over Home. */
    &[data-console-dialog="chat"] {
        font-size: ${type.reading}px;
        line-height: 1.35;
        letter-spacing: -0.018em;
        --edge: max(
            ${landingTokens.console.space.pad},
            env(safe-area-inset-left)
        );
        --dock: max(20px, env(safe-area-inset-bottom));
        z-index: calc(var(--console-layer) + 1);
        inset: auto auto var(--dock) var(--edge);
        width: min(
            342px,
            calc(
                100vw - var(--edge) -
                    max(var(--edge), env(safe-area-inset-right))
            )
        );
        height: auto;
        border: none;
        border-radius: 0;
        background: none;
        box-shadow: none;
        overflow: visible;
        text-shadow: ${lobby.chat.textShadow};
        &::before {
            content: "";
            position: absolute;
            inset: -90px -80px -40px;
            background: linear-gradient(
                to top,
                ${base.color.frame} 8%,
                ${landingTokens.console.glass} 70%,
                transparent
            );
            mask-image: ${lobby.chat.scrimMask};
            pointer-events: none;
        }
        .body {
            padding: 0;
            max-height: var(--available);
            overflow: auto;
        }
        .body :focus-visible {
            outline-offset: -3px;
        }
        .plain.dismiss {
            top: 0;
            right: 0;
            color: ${white};
            background: ${lobby.control.background};
        }
        .chat-thread {
            align-self: flex-start;
            padding-inline: 10px;
            color: ${white};
            border-radius: 18px;
            background: ${lobby.control.background};
            max-width: calc(100% - 44px);
            font-size: 14px;
            bdi {
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            svg {
                flex: none;
            }
        }
        .grip,
        .audience,
        .empty-chat {
            display: none;
        }
        .body .chat-log {
            min-height: 0;
            max-height: clamp(80px, 42dvh - 114px, 245px);
            padding-block: 4px;
            text-shadow: ${lobby.chat.textShadow};
        }
        .chat-log .person {
            padding: 4px;
        }
        .composer {
            margin-top: 4px;
            background: transparent;
            box-shadow: ${lobby.glass.shadow};
            border-radius: 24px;
            input {
                height: 46px;
                border-color: ${lobby.control.border};
                background: ${lobby.control.background};
                backdrop-filter: blur(${lobby.glass.blur}px);
                &:focus {
                    background: ${lobby.control.hover};
                }
            }
            button {
                width: 36px;
                height: 36px;
            }
        }
        @media (max-width: ${ui.phone}px) {
            width: calc(100vw - 2 * var(--edge));
            .composer input {
                height: ${lobby.chat.phoneComposerHeight}px;
            }
        }
    }
    html[data-keyboard-open] &[data-console-dialog="chat"] {
        --dock: calc(var(--keyboard-lift, 0px) + 10px);
        height: auto;
        .body {
            padding: 0;
        }
        .plain.dismiss {
            top: 0;
        }
    }
`;

export const TripNotice = styled.div`
    &[data-floating] {
        position: fixed;
        z-index: calc(var(--console-layer) + 1);
        top: max(96px, calc(env(safe-area-inset-top) + 72px));
        left: 50%;
        transform: translateX(-50%);
        width: max-content;
        max-width: calc(100vw - 32px);
        @media (max-width: 790px) {
            top: calc(116px + max(19px, env(safe-area-inset-top)));
        }
    }
    &:not([data-floating]) {
        margin-top: 12px;
    }
    && button {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        gap: 8px;
        padding: 6px 8px 6px 14px;
        color: ${white};
        border-radius: 28px;
        border: 1px solid ${line.default};
        background: ${ui.hover};
        cursor: pointer;
        font: 400 14px/1.25 var(--oc-font);
        letter-spacing: -0.02em;
        bdi {
            min-width: 0;
            max-width: 35ch;
            white-space: nowrap;
            text-overflow: ellipsis;
            overflow: hidden;
        }
        span {
            flex: none;
            font-size: 13px;
            padding: 9px 12px;
            border-radius: 24px;
            color: ${base.color.frame};
            background: ${white};
        }
        &:is(:hover, :focus-visible) {
            border-color: ${white};
        }
    }
`;
