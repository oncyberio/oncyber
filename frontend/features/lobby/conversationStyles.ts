import { clearGlass, noGlass } from "@features/content-host/clearGlass";
import { chatBar } from "@features/content-host/experienceChrome";
import { css } from "styled-components";
import { brandTokens } from "@styles/brand/tokens";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import { CHAT_VIEW_MOTION } from "./useChatViewTransition";

const type = landing.console.type.panel;

/** Shared conversation presentation for the lobby and native galleries. Placement stays with the host. */
export const conversationStyles = css`
    .group-notices {
        display: flex;
        flex-direction: column;
        gap: 7px;
        max-height: 38vh;
        overflow-y: auto;
        scrollbar-width: thin;
    }
    .group-notices:empty {
        display: none;
    }
    .group-notice {
        padding: 12px;
        border: 1px solid #ffffff0c;
        border-radius: 13px;
        background: #15181eed;
        margin: 0 0 5px;
        font-size: 12px;
        line-height: 1.5;
        text-shadow: none;
    }
    .group-notice > small {
        color: #9ba4b2;
        font-size: 9px;
        letter-spacing: 0.8px;
    }
    .group-notice p {
        margin: 7px 0 10px;
        color: #ced3dc;
    }
    .group-notice strong {
        font-weight: 500;
        color: #f0f1f5;
    }
    .group-notice > div {
        display: flex;
        align-items: center;
        gap: 7px;
    }
    .group-notice button {
        font: inherit;
        font-size: 11px;
        border: 0;
        border-radius: 8px;
        color: #a4adbb;
        background: transparent;
        padding: 6px 9px;
        cursor: pointer;
    }
    .group-notice button:hover {
        background: #ffffff10;
        color: #fff;
    }
    .group-notice button.notice-primary {
        color: #e9edf5;
        background: #ffffff12;
    }
    .group-notice button:disabled {
        opacity: 0.4;
        cursor: default;
    }
    .voice-request-notice p {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    .voice-request-notice img {
        width: 24px;
        height: 24px;
        flex-shrink: 0;
        border-radius: 50%;
        object-fit: cover;
    }
    .group-notice button.notice-more {
        margin-left: auto;
    }
    .group-notice .notice-status {
        font-size: 10px;
        color: #9da6b5;
        margin: 4px 0 8px;
    }
    /* The host places the bar. Only the view above it grows with history. */
    .lobby-chat {
        box-sizing: border-box;
        min-width: 0;
        background: transparent;
    }
    .chat-view-viewport {
        width: 100%;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }
    .chat-view {
        position: relative;
        isolation: isolate;
        min-height: 0;
        padding-bottom: 4px;
        display: flex;
        flex-direction: column;
        transform-origin: bottom left;
        opacity: 1;
        transform: translateY(0) scale(1);
        transition: opacity ${CHAT_VIEW_MOTION.enter}ms ${base.motion.ease},
            transform ${CHAT_VIEW_MOTION.enter}ms ${base.motion.ease};
    }
    .chat-view:empty {
        padding-bottom: 0;
    }
    /* A faint wash behind the lines above the input, so they read over
       bright worlds. It fades with the view and has no visible edge. */
    .chat-view:not(:empty)::before {
        content: "";
        position: absolute;
        inset: 0;
        z-index: -1;
        pointer-events: none;
        background: ${lobby.chat.scrim};
        -webkit-mask-image: ${lobby.chat.scrimMask};
        mask-image: ${lobby.chat.scrimMask};
    }
    .chat-view > .group-notices:not(:empty),
    .chat-view > .native-chat-notice {
        padding: 8px 8px 0;
    }
    .chat-view .group-notice {
        border-color: ${base.color.line.subtle};
        background: #ffffff08;
    }
    .lobby-chat[data-view-phase="exiting"] .chat-view,
    .lobby-chat[data-view-phase="paused"] .chat-view {
        opacity: 0;
        transform: translateY(10px) scale(0.99);
        transition-duration: ${CHAT_VIEW_MOTION.exit}ms;
        transition-timing-function: cubic-bezier(0.4, 0, 1, 1);
    }
    .lobby-chat[data-view-phase="paused"] .chat-view {
        transition: none;
    }
    .lobby-chat[data-view-phase="exiting"] *,
    .lobby-chat[data-view-phase="paused"] * {
        pointer-events: none;
    }

    /* Conversation header (DM or group). */
    .chat-group-heading,
    .chat-thread-heading {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        padding: 7px 6px 7px 10px;
        text-shadow: ${lobby.chat.textShadow};
        font-size: ${base.font.size.sm}px;
        color: ${lobby.color.chatInk};
    }
    .chat-group-heading {
        gap: 2px;
        padding-left: 4px;
    }
    .chat-group-heading button {
        color: ${lobby.color.chatInk};
        border: 0;
        background: transparent;
        border-radius: 8px;
        padding: 5px 6px;
        display: flex;
        gap: 8px;
        align-items: center;
        cursor: pointer;
        font: inherit;
        font-size: ${base.font.size.sm}px;
    }
    .chat-group-heading button:hover:not(:disabled) {
        background: #ffffff10;
    }
    .chat-group-heading button:first-child {
        flex: 1;
        min-width: 0;
    }
    .chat-group-heading button span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .chat-group-heading small,
    .chat-thread-heading small {
        color: ${lobby.color.meta};
        white-space: nowrap;
        font-size: ${base.font.size.micro}px;
    }
    .chat-group-heading small {
        margin-left: auto;
    }
    .chat-thread-heading small {
        margin-right: auto;
    }
    .chat-group-heading .lobby-dock-icon {
        width: 16px;
        height: 16px;
    }
    .chat-thread-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: ${base.font.weight.medium};
    }
    .chat-group-heading .chat-thread-close,
    .chat-thread-close {
        display: grid;
        place-items: center;
        width: 26px;
        height: 26px;
        flex: 0 0 26px;
        padding: 0;
        border: 0;
        border-radius: 7px;
        color: #a8adb7;
        background: transparent;
    }
    .chat-thread-close:hover,
    .chat-thread-close:focus-visible {
        outline: none;
        color: #fff;
        background: #ffffff14;
    }

    /* Messages. */
    /* Lines start where the composer's glyph does (1px border, 4px
       padding, the switcher's 7px), so the left edge reads as one. */
    .chat-log {
        overflow-y: auto;
        padding: 8px 8px;
        margin: 0;
        max-height: calc(50vh - 56px);
        background: transparent;
        text-shadow: ${lobby.chat.textShadow};
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: #ffffff24 transparent;
        overflow-anchor: none;
    }
    /* The closed chat keeps its latest lines in view; a click opens it. */
    .chat-feed {
        overflow: hidden;
        cursor: pointer;
        padding-bottom: 0;
    }
    .chat-message {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 3px 4px;
        border-radius: 6px;
        font-size: ${base.font.size.sm}px;
        line-height: 1.5;
    }
    .chat-avatar {
        text-shadow: none;
        position: relative;
        width: 18px;
        height: 18px;
        flex: 0 0 18px;
        display: grid;
        place-items: center;
        overflow: hidden;
        background: #ffffff14;
        border-radius: 50%;
        color: #a3a8b1;
        font-size: ${base.font.size.micro}px;
    }
    .chat-avatar img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
    .chat-line {
        min-width: 0;
        margin: 0;
        overflow-wrap: anywhere;
    }
    .chat-name {
        color: #c2cef0;
        font-weight: ${base.font.weight.medium};
    }
    .chat-name[data-own] {
        color: #b0b5bf;
    }
    .chat-separator {
        color: ${lobby.color.meta};
    }
    .chat-text {
        color: ${lobby.color.controlInk};
        white-space: pre-wrap;
    }
    /* Said by Oncyber, not a person: no portrait, a quieter colour. */
    .chat-system .chat-text {
        color: #e6c9cd;
        font-size: ${base.font.size.xs}px;
    }
    .chat-empty {
        text-shadow: none;
        margin: 4px;
        font-size: ${base.font.size.xs}px;
        line-height: 1.5;
        color: ${lobby.color.meta};
    }

    /* Input row: switcher on the left, then the text field. */
    .chat-composer {
        box-sizing: border-box;
        width: 100%;
        height: 40px;
        display: flex;
        align-items: center;
        flex-shrink: 0;
        gap: 2px;
        padding: 4px;
        border: 1px solid ${lobby.control.border};
        border-radius: ${base.radius.control}px;
        color: ${lobby.color.controlInk};
        background: ${lobby.control.background};
        -webkit-backdrop-filter: blur(${lobby.glass.blur}px);
        backdrop-filter: blur(${lobby.glass.blur}px);
        box-shadow: ${lobby.glass.shadow};
        transition: border-color ${base.motion.standard}ms ease,
            background ${base.motion.standard}ms ease;
    }
    .chat-composer:hover,
    .chat-composer:focus-within {
        border-color: ${lobby.control.hoverBorder};
    }
    /* Typing shows only a little: the hover fill, not a dark field. */
    .chat-composer:focus-within {
        background: ${lobby.control.hover};
    }
    .chat-composer [hidden] {
        display: none;
    }
    .chat-input-bar {
        min-width: 0;
        height: 100%;
        flex: 1;
        display: flex;
        align-items: center;
        padding: 0 4px 0 6px;
        color: ${lobby.color.controlInk};
    }
    .chat-input-bar input {
        min-width: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        padding: 0;
        color: #fff;
        border: 0;
        outline: none;
        background: transparent;
        font: ${base.font.size.md}px / 20px var(--oc-font);
    }
    .chat-input-bar input::placeholder {
        color: ${lobby.color.meta};
    }
    .chat-search-glyph {
        display: grid;
        place-items: center;
        margin-right: 7px;
        color: ${lobby.color.meta};
    }
    .chat-switcher {
        position: relative;
        display: flex;
        align-items: center;
        gap: 3px;
        height: 100%;
        flex: 0 0 auto;
        padding: 0 5px 0 7px;
        border: 0;
        border-radius: 9px;
        color: ${lobby.color.controlInk};
        background: transparent;
        transition: background ${base.motion.fast}ms ease;
    }
    .chat-switcher:not(:disabled):hover,
    .chat-switcher:focus-visible {
        outline: none;
        background: #ffffff12;
    }
    .chat-switcher[aria-pressed="true"] {
        background: #ffffff1c;
    }
    .chat-switcher:disabled {
        cursor: default;
        padding-right: 7px;
    }
    .chat-input-glyph {
        width: 18px;
        height: 18px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        color: #c2c5cc;
    }
    .chat-input-glyph .lobby-dock-icon {
        width: 18px;
        height: 18px;
    }
    .chat-live {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
        color: ${lobby.color.meta};
        font: ${base.font.size.micro}px / 14px var(--oc-font);
        font-variant-numeric: tabular-nums;
    }
    .chat-live-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: ${lobby.color.live};
    }
    .chat-switcher-caret {
        display: grid;
        place-items: center;
        color: ${lobby.color.meta};
        /* Points up: the list opens above the input. */
        transform: rotate(180deg);
        transition: transform ${base.motion.fast}ms ease;
    }
    .chat-switcher[aria-pressed="true"] .chat-switcher-caret {
        transform: none;
    }
    .chat-shortcut {
        flex-shrink: 0;
        margin-right: 4px;
        padding: 2px 5px;
        border: 1px solid ${base.color.line.default};
        border-radius: 5px;
        color: ${lobby.color.meta};
        font: ${base.font.size.micro}px / 14px var(--oc-font);
        opacity: 0;
        transition: opacity ${base.motion.fast}ms ease;
        pointer-events: none;
    }
    .chat-composer:focus-within .chat-shortcut {
        opacity: 1;
    }
    .chat-send {
        border: 0;
        color: #14161b;
        background: ${lobby.color.controlInk};
        width: 28px;
        height: 28px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        padding: 0;
        border-radius: 8px;
        transition: background ${base.motion.fast}ms ease;
    }
    .chat-send:hover:not(:disabled),
    .chat-send:focus-visible {
        outline: none;
        background: #fff;
    }
    .chat-send:disabled {
        opacity: 0.4;
    }

    /* Chat list (opened from the switcher). */
    .chat-picker {
        width: 100%;
        min-width: 0;
        padding: 8px 4px 6px;
        box-sizing: border-box;
        border: 1px solid ${lobby.control.border};
        border-radius: 14px;
        background: ${lobby.control.background};
        -webkit-backdrop-filter: blur(${lobby.glass.blur}px);
        backdrop-filter: blur(${lobby.glass.blur}px);
    }
    .chat-picker-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin: 0 8px 6px;
        font-size: ${base.font.size.xs}px;
        color: ${lobby.color.meta};
    }
    .chat-picker-heading > span:first-child {
        color: ${lobby.color.tooltipInk};
        font-weight: ${base.font.weight.medium};
    }
    .chat-picker-heading > span + span {
        font-variant-numeric: tabular-nums;
    }
    .chat-contact-strip {
        min-width: 0;
        display: flex;
    }
    .chat-contacts {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
        max-height: min(280px, 36vh);
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: #ffffff24 transparent;
    }
    .chat-contact {
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 10px;
        flex: 0 0 auto;
        width: 100%;
        min-height: 42px;
        padding: 6px 8px;
        border: 1px solid transparent;
        border-radius: 10px;
        background: transparent;
        font: ${base.font.size.sm}px var(--oc-font);
        color: ${lobby.color.tooltipInk};
        text-align: left;
    }
    .chat-contact:hover {
        background: #ffffff0c;
        color: #fff;
    }
    .chat-contact[aria-pressed="true"] {
        background: #ffffff14;
        color: #fff;
    }
    .chat-contact:focus-visible,
    .chat-contact[data-preview="true"] {
        outline: none;
        border-color: ${base.color.line.soft};
        background: #ffffff14;
        color: #fff;
    }
    .chat-contact > .chat-avatar,
    .contact-symbol {
        width: 28px;
        height: 28px;
        flex: 0 0 28px;
        font-size: ${base.font.size.xs}px;
    }
    .contact-symbol {
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: #ffffff10;
        color: #d4d7de;
    }
    .contact-symbol .lobby-dock-icon {
        width: 16px;
        height: 16px;
    }
    .contact-body {
        min-width: 0;
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 1px;
    }
    .contact-name,
    .contact-last {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
    }
    .contact-name {
        color: inherit;
        font-weight: ${base.font.weight.medium};
    }
    .contact-last {
        color: ${lobby.color.meta};
        font-size: ${base.font.size.xs}px;
    }
    .contact-away {
        flex-shrink: 0;
        padding: 1px 6px;
        border-radius: 999px;
        background: #ffffff10;
        color: ${lobby.color.meta};
        font-size: ${base.font.size.micro}px;
    }
    .contact-unread {
        width: 7px;
        height: 7px;
        flex: 0 0 7px;
        border-radius: 50%;
        background: ${brandTokens.color.actionBlue};
    }
    .chat-unread-dot {
        position: absolute;
        top: 4px;
        left: 20px;
        width: 7px;
        height: 7px;
        border: 2px solid #14161b;
        border-radius: 50%;
        background: ${brandTokens.color.actionBlue};
        box-sizing: content-box;
        pointer-events: none;
    }
    .chat-unread-label {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
    }
    .send-error {
        margin: 0;
        padding: 0 10px 6px;
        color: #e6c9cd;
        font-size: ${base.font.size.xs}px;
    }

    @media (max-width: 680px) {
        .chat-log {
            max-height: 32vh;
        }
        /* A little taller than the dock's buttons beside it, for a thumb
           (Rayan, 2026-12-11). */
        .chat-composer {
            height: ${lobby.chat.phoneComposerHeight}px;
            gap: 4px;
            padding: 0 4px;
        }
        .chat-switcher {
            min-width: 36px;
            justify-content: center;
            padding: 0 6px;
        }
        .chat-input-bar {
            padding: 0 8px;
            gap: 8px;
        }
        .chat-input-bar input::placeholder {
            font-size: ${base.font.size.body}px;
        }
        .chat-shortcut {
            display: none;
        }
        .chat-send {
            width: 36px;
            height: 36px;
            border-radius: 10px;
        }
        .chat-message {
            font-size: ${base.font.size.md}px;
        }
        .chat-contact {
            min-height: 46px;
        }
        .chat-input-bar input {
            /* Keep iOS from zooming the viewport when the keyboard opens. */
            font-size: 16px;
            line-height: 20px;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        .lobby-chat[data-view-phase] .chat-view {
            opacity: 1;
            transform: none;
            transition: none;
        }
        .chat-composer,
        .chat-switcher,
        .chat-switcher-caret,
        .chat-send,
        .chat-shortcut {
            transition: none;
        }
    }

    .lobby-chat[data-chat-place] {
        font-family: var(--oc-font);
        letter-spacing: normal;
        .chat-room-label {
            display: flex;
            align-items: baseline;
            gap: 8px;
            font-size: 14px;
            font-weight: ${base.font.weight.medium};
            padding: 4px;
            color: ${base.color.white};
            text-shadow: ${lobby.chat.textShadow};
            small {
                font-size: 12px;
                font-weight: 400;
            }
        }
        .chat-line {
            color: ${base.color.white};
            font-weight: ${base.font.weight.medium};
            text-shadow: ${lobby.chat.textShadow};
        }
        .chat-input-bar input::placeholder {
            color: ${lobby.color.controlInk};
        }
        .chat-composer .chat-live,
        .chat-shortcut {
            display: none;
        }
        .chat-switcher {
            border-radius: 99px;
            padding: 0 5px;
            gap: 4px;
        }
        .chat-switcher:disabled {
            display: none;
        }
        .chat-input-bar input {
            font-size: 14px;
            letter-spacing: normal;
            font-family: var(--oc-font);
        }
        .chat-send {
            width: 30px;
            height: 30px;
            border-radius: 50%;
        }
        .chat-picker {
            background: ${lobby.chat.menu};
            margin-bottom: 6px;
            &:is(html[data-lean-ui] *) {
                backdrop-filter: none;
                -webkit-backdrop-filter: none;
            }
            @media (prefers-reduced-transparency: reduce), (pointer: coarse) {
                backdrop-filter: none;
                -webkit-backdrop-filter: none;
            }
            border-radius: 18px;
        }
        .chat-party-entry {
            width: 100%;
            padding: 9px;
            display: flex;
            align-items: center;
            gap: 8px;
            color: ${base.color.white};
            background: transparent;
            border: 0;
            border-radius: 12px;
            font-size: 14px;
            font-weight: ${base.font.weight.medium};
            &:hover,
            &:focus-visible {
                background: ${base.color.line.soft};
            }
        }
        @media (max-width: 680px), (pointer: coarse) {
            .chat-input-bar input {
                font-size: 16px;
            }
        }
    }
    .lobby-chat:not([data-chat-place="home"]) {
        --disc: ${start.bubble.size}px;
        ${chatBar}
        .chat-composer {
            ${clearGlass}
            position: relative;
            padding: 0 ${(start.bubble.size - start.bar.send) / 2}px 0 0;
            width: min(100%, var(--chat-bar));
            height: var(--disc);
            border-radius: 99px;
            transition: width ${start.move}ms ${start.easeOut};
            pointer-events: auto;
        }
        /* What is in it comes once there is room. */
        &[data-open] .chat-composer > :not([data-chat-toggle], .glass-light) {
            animation: chat-part-in ${start.glideMs}ms ${start.bar.partMs}ms
                ease backwards;
            @keyframes chat-part-in {
                from {
                    opacity: 0;
                }
            }
        }
        /* The host's bubble stands where the bar starts: it opens out from
           under it, one piece of glass for both. */
        &[data-lead] .chat-composer {
            padding-left: var(--disc);
        }
        .chat-input-glyph,
        .chat-input-glyph .lobby-dock-icon {
            width: ${start.bar.icon}px;
            height: ${start.bar.icon}px;
        }
        .chat-send {
            width: ${start.bar.send}px;
            height: ${start.bar.send}px;
        }
        &:not([data-open]) .chat-composer {
            width: max-content;
            padding: 0;
            ${noGlass}
            /* Programmatic focus on Enter still opens the same input. */
            > :not([data-chat-toggle]) {
                position: absolute;
                opacity: 0;
                pointer-events: none;
                width: 1px;
                height: 1px;
                overflow: hidden;
                padding: 0;
                border: 0;
            }
        }
        /* The shadow behind the lines comes out of the screen's corner, as
           the bubble's does, so it has no side to be seen. */
        .chat-view-viewport {
            overflow: visible;
        }
        .chat-view:not(:empty)::before {
            inset: -72px -120px calc(-44px - var(--disc)) -60px;
            background: ${start.shade.lines};
            -webkit-mask-image: none;
            mask-image: none;
        }
        /* Only the open conversation sits on a panel. Its marker travels
           with the closing copy, without putting the closed feed in a box. */
        .chat-view[data-chat-surface] {
            --inset: 16px;
            box-sizing: border-box;
            width: min(100%, var(--chat-bar));
            padding: 0;
            overflow: hidden;
            color: ${base.color.ink};
            background: ${landing.color.panel};
            border: 1px solid ${base.color.line.subtle};
            border-radius: ${base.radius.panel}px;
            box-shadow: ${landing.shadow.card};
            font: ${base.font.weight.regular} ${base.font.size.body}px / 1.4
                var(--oc-font);
            text-shadow: none;
            &:not([data-leaving]) {
                margin-bottom: 8px;
            }
            &::before {
                content: none;
            }
            .chat-room-label,
            .chat-thread-heading,
            .chat-group-heading,
            .chat-picker-heading {
                flex: none;
                align-items: center;
                gap: 8px;
                margin: 0;
                padding: 12px var(--inset);
                border-bottom: 1px solid ${base.color.line.subtle};
                color: ${base.color.white};
                font-size: ${type.cardTitle}px;
                font-weight: ${base.font.weight.medium};
                line-height: 1.2;
                letter-spacing: ${type.cardTracking};
                text-shadow: none;
            }
            .chat-room-label > span,
            .chat-empty {
                overflow-wrap: anywhere;
            }
            .chat-room-label small,
            .chat-group-heading small,
            .chat-thread-heading small,
            .chat-picker-heading > span + span {
                font: ${base.font.weight.regular} ${base.font.size.md}px / 1.25
                    var(--oc-font);
                color: ${base.color.secondary};
                letter-spacing: normal;
                font-variant-numeric: tabular-nums;
            }
            .chat-room-label:has(.chat-invite) {
                display: grid;
                grid-template-columns: minmax(0, 1fr) fit-content(54%);
                row-gap: 2px;
                small {
                    grid-area: 2 / 1;
                }
            }
            .chat-invite {
                grid-area: 1 / 2 / 3;
                min-height: 34px;
                padding: 7px 13px;
                border: none;
                border-radius: 99px;
                background: ${base.color.paper};
                color: ${base.color.paperInk};
                font: ${base.font.weight.medium} ${base.font.size.md}px / 1.2
                    var(--oc-font);
                cursor: pointer;
                &:hover {
                    background: ${base.color.white};
                }
            }
            .chat-group-heading button:first-child {
                font: inherit;
                letter-spacing: inherit;
                padding: 4px 0;
            }
            .chat-thread-close {
                width: 30px;
                height: 30px;
                flex-basis: 30px;
                border-radius: 50%;
                color: ${base.color.secondary};
            }
            .chat-log {
                min-height: 0;
                padding: 12px var(--inset) 14px;
                text-shadow: none;
                &:empty {
                    padding: 0;
                }
            }
            .chat-room-label:has(+ .chat-log:empty) {
                border-bottom: none;
            }
            .chat-empty {
                margin: 0;
                font: inherit;
                color: ${base.color.secondary};
            }
            .chat-message {
                padding: 0;
                font: inherit;
                & + .chat-message {
                    margin-top: 10px;
                }
            }
            .chat-line {
                font-weight: ${base.font.weight.regular};
                text-shadow: none;
            }
            .chat-name {
                color: ${base.color.white};
            }
            .chat-name[data-own],
            .chat-separator,
            .contact-last {
                color: ${base.color.secondary};
            }
            .chat-message:not(.chat-system) .chat-text {
                color: ${base.color.ink};
            }
            .chat-message .chat-avatar {
                width: 20px;
                height: 20px;
                flex-basis: 20px;
            }
            .chat-picker {
                display: flex;
                flex-direction: column;
                min-height: 0;
                padding: 0 6px 8px;
                margin: 0;
                border: none;
                background: none;
                backdrop-filter: none;
                -webkit-backdrop-filter: none;
            }
            .chat-picker-heading {
                margin: 0 -6px 6px;
            }
            .chat-contact-strip {
                min-height: 0;
            }
            .chat-contact {
                font-size: ${base.font.size.body}px;
                border-radius: ${base.radius.control}px;
            }
            .chat-picker .chat-empty {
                padding: 8px 10px;
            }
            @media (max-width: 380px), (max-height: 420px) {
                --inset: 12px;
                .chat-invite {
                    padding-inline: 10px;
                }
            }
        }
        /* The words over it rise out of it, and sink back into it. */
        .chat-room-label,
        .chat-group-heading,
        .chat-thread-heading,
        .chat-picker,
        .chat-log:not(.chat-feed),
        .chat-view:not(:empty)::before {
            animation: chat-view-in ${start.move}ms ${start.easeOut} backwards;
        }
        .chat-room-label,
        .chat-group-heading,
        .chat-thread-heading {
            animation-delay: ${start.stepMs * 2}ms;
        }
        /* Lines that could be read already don't come again. */
        &[data-fed] .chat-log,
        &[data-fed] .chat-view::before {
            animation: none;
        }
        @keyframes chat-view-in {
            from {
                opacity: 0;
                transform: translateY(14px);
            }
        }
        > .chat-view[data-leaving] {
            pointer-events: none;
            transition: none;
            animation: chat-view-out ${start.goMs}ms ${start.easeIn} forwards;
            &::before,
            * {
                animation: none !important;
            }
        }
        .chat-view-viewport:has(.chat-feed) ~ .chat-view[data-leaving] {
            visibility: hidden;
        }
        @keyframes chat-view-out {
            to {
                opacity: 0;
                transform: translateY(10px);
            }
        }
        /* Closed, its row stays, empty, and the lines keep their place. It
           is glass until it has gone back into the bubble. */
        &[data-lead]:not([data-open]) .chat-composer {
            width: var(--disc);
            pointer-events: none;
            transition: width ${start.move}ms ${start.easeOut},
                opacity ${start.bar.partMs}ms ${start.bar.backMs}ms;
            ${clearGlass}
            opacity: 0;
        }
        @media (prefers-reduced-motion: reduce) {
            .chat-composer,
            &[data-lead]:not([data-open]) .chat-composer {
                transition: none;
                > * {
                    animation: none;
                }
            }
            .chat-view::before,
            .chat-view > * {
                animation: none !important;
            }
        }
    }
`;
