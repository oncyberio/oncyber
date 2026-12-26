import styled, { keyframes } from "styled-components";
import {
    baseTokens as base,
    landingTokens,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { consoleCreate as ui } from "@styles/tokens/consoleCreate";
import { plainButtons } from "./styles";

const { weight } = base.font;
const { pad } = landingTokens.console.space;
const { reading } = landingTokens.console.type.panel;
const { line, white, frame } = base.color;
const appear = keyframes`
    from { opacity: 0; transform: translateX(-20px); }
`;
const drop = keyframes`
    from { opacity: 0; transform: translateY(-10px); }
`;

/** The chat in a game's HUD, over Home: only the text and the field are drawn. */
export const ChatDialog = styled.dialog`
    ${plainButtons}
    --edge: max(${pad}, env(safe-area-inset-left));
    --dock: max(20px, env(safe-area-inset-bottom));
    position: fixed;
    z-index: calc(var(--console-layer) + 1);
    inset: auto auto var(--dock) var(--edge);
    box-sizing: border-box;
    width: min(
        342px,
        calc(100vw - var(--edge) - max(var(--edge), env(safe-area-inset-right)))
    );
    max-width: none;
    max-height: calc(
        100dvh - var(--dock) - max(14px, env(safe-area-inset-top))
    );
    margin: 0;
    padding: 0;
    border: 0;
    overflow: visible;
    background: none;
    color: ${white};
    font: ${weight.regular} ${reading}px / 1.35 var(--oc-font);
    letter-spacing: -0.018em;
    text-shadow: ${lobby.chat.textShadow};
    &[open] {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }
    @media (prefers-reduced-motion: no-preference) {
        animation: ${appear} ${base.motion.enter}ms ${base.motion.ease};
    }
    &::before {
        content: "";
        position: absolute;
        inset: -90px -80px -40px;
        background: linear-gradient(
            to top,
            ${frame} 8%,
            ${landingTokens.console.glass} 70%,
            transparent
        );
        mask-image: ${lobby.chat.scrimMask};
        pointer-events: none;
    }
    > * {
        position: relative;
        flex: none;
    }
    && :is(button, input, .log):focus-visible {
        outline: ${base.focus.width}px solid ${white};
        outline-offset: -${base.focus.width}px;
    }
    p {
        margin: 0;
        padding: 4px;
        color: ${lobby.color.controlInk};
    }
    .threads {
        display: flex;
        gap: 6px;
        button {
            height: 36px;
            border-radius: 18px;
            color: ${ui.secondary};
            background: ${lobby.control.background};
            font-size: ${base.font.size.body}px;
            &:hover,
            &[aria-pressed="true"] {
                color: ${white};
            }
            &[aria-pressed="true"] {
                box-shadow: inset 0 0 0 1px ${line.hover};
            }
        }
        .round {
            flex: none;
            width: 36px;
        }
    }
    .chips {
        flex: 1;
        min-width: 0;
        display: flex;
        gap: 6px;
        overflow-x: auto;
        overscroll-behavior-x: contain;
        scrollbar-width: none;
        border-radius: 18px;
        button {
            flex: none;
            max-width: 160px;
            padding: 0 12px 0 10px;
            gap: 6px;
        }
        bdi {
            overflow: hidden;
            text-overflow: ellipsis;
        }
        svg {
            flex: none;
        }
        b {
            min-width: 18px;
            box-sizing: border-box;
            padding: 0 5px;
            border-radius: 9px;
            background: ${white};
            color: ${frame};
            font-size: ${base.font.size.xs}px;
            font-weight: ${weight.medium};
            font-variant-numeric: tabular-nums;
            line-height: 18px;
            text-shadow: none;
        }
    }
    .notices {
        display: grid;
        gap: 8px;
        flex: 0 1 auto;
        min-height: 0;
        overflow-y: auto;
        scrollbar-width: none;
        &:empty {
            display: none;
        }
    }
    .log {
        flex: 0 1 auto;
        min-height: 0;
        max-height: clamp(80px, calc(42dvh - 114px), 245px);
        display: flex;
        flex-direction: column;
        overflow-y: auto;
        overflow-anchor: none;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        border-radius: var(--oc-radius-control);
    }
    .line {
        flex: none;
        display: flex;
        gap: 8px;
        padding: 4px;
        text-wrap: pretty;
        &:first-child {
            margin-top: auto;
        }
        > div {
            flex: 1;
            min-width: 0;
            overflow-wrap: anywhere;
        }
        img {
            flex: none;
            width: 20px;
            height: 20px;
            margin-top: 1px;
            border-radius: 50%;
            background: var(--oc-surface);
            object-fit: cover;
        }
        strong {
            margin-right: 2px;
            font-weight: ${weight.medium};
        }
        .text {
            white-space: pre-wrap;
            color: ${lobby.color.controlInk};
        }
    }
    .composer {
        display: flex;
        align-items: center;
        border-radius: 28px;
        box-shadow: ${lobby.glass.shadow};
        input {
            box-sizing: border-box;
            width: 100%;
            height: 46px;
            padding: 0 52px 0 16px;
            border: 1px solid ${lobby.control.border};
            border-radius: inherit;
            background: ${lobby.control.background};
            backdrop-filter: blur(${lobby.glass.blur}px);
            color: inherit;
            /* 16 px: iOS zooms into smaller fields. */
            font: ${weight.regular} 16px/1.35 var(--oc-font);
            letter-spacing: inherit;
            &:focus {
                background: ${lobby.control.hover};
            }
            &::placeholder {
                color: ${ui.secondary};
                opacity: 1;
            }
        }
        button {
            position: absolute;
            right: 5px;
            width: 36px;
            min-width: 0;
            height: 36px;
            min-height: 0;
            padding: 0;
            &:disabled {
                color: ${white};
                background: ${line.default};
                border-color: transparent;
                opacity: 1;
            }
        }
    }
    > [role="alert"] {
        background: ${lobby.control.background};
    }
    @media (max-width: ${ui.phone}px) {
        .composer input {
            height: ${lobby.chat.phoneComposerHeight}px;
        }
        .composer button {
            right: 7px;
        }
    }
    @media (max-width: ${ui.phone}px), (pointer: coarse) {
        .threads button {
            height: 40px;
            border-radius: 20px;
        }
        .threads .round {
            width: 40px;
        }
        html[data-keyboard-open] & {
            --dock: calc(var(--keyboard-lift, 0px) + 10px);
        }
    }
    @media (max-width: ${ui.phone}px) {
        width: calc(100vw - 2 * var(--edge));
    }
`;

/** Whoever asks for something while the visitor is on Home. Under the
 * header, where it covers nobody on the stage and no game on the shelf. */
export const FloatingNotices = styled.div`
    position: fixed;
    z-index: calc(var(--console-layer) + 1);
    top: max(96px, calc(env(safe-area-inset-top) + 72px));
    left: 50%;
    transform: translateX(-50%);
    display: grid;
    gap: 10px;
    justify-items: center;
    width: min(380px, calc(100vw - 32px));
    pointer-events: none;
    > * {
        box-sizing: border-box;
        pointer-events: auto;
        max-width: 100%;
        @media (prefers-reduced-motion: no-preference) {
            animation: ${drop} ${base.motion.enter}ms ${base.motion.ease};
        }
    }
    > [data-party-card] {
        width: 100%;
    }
    @media (max-width: 790px) {
        top: calc(116px + max(19px, env(safe-area-inset-top)));
    }
    @media (max-height: 510px) {
        top: 64px;
    }
`;

export const TripNotice = styled.div`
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
            color: ${frame};
            background: ${white};
        }
        &:is(:hover, :focus-visible) {
            border-color: ${white};
        }
    }
`;
