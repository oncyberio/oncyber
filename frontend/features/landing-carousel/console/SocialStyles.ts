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
        font: ${weight.regular} ${base.font.size.body}px / 1.5 var(--oc-font);
        letter-spacing: normal;
        bdi {
            min-width: 0;
            max-width: 35ch;
            white-space: nowrap;
            text-overflow: ellipsis;
            overflow: hidden;
        }
        span {
            flex: none;
            font: ${weight.medium} ${base.font.size.md}px / 1.35 var(--oc-font);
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
