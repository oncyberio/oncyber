import { forwardRef, type ButtonHTMLAttributes } from "react";
import styled, { css, keyframes } from "styled-components";
import {
    bendGlass,
    clearGlass,
    noGlass,
} from "@features/content-host/clearGlass";
import PersonPortrait from "@features/lobby/PersonPortrait";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import type { ChatPresence } from "./chatPresence";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
    open: boolean;
    /** Who is around, the first three of them in place of the dots. */
    faces?: ChatPresence["faces"];
    unread?: boolean;
};

const { bar, bubble } = start;
const DOTS = [0, 1, 2];

/**
 * The chat's round button over a world: a speech bubble of clear glass whose
 * three dots are people. With nobody around they are three dots; whoever
 * comes online turns one into their face. The bubble's tail is a drop of the
 * same glass, filled while there is something new to read. Open, it is the
 * cross at the start of the message bar.
 */
export const ChatBubble = forwardRef<HTMLButtonElement, Props>(
    function ChatBubble({ open, faces = [], unread, ...props }, ref) {
        const shown = faces.slice(0, DOTS.length);
        const most = shown.length - 1;
        const size = bubble.face[most];
        return (
            <Bubble
                type="button"
                ref={ref}
                data-chat-toggle=""
                data-new={(unread && !open) || undefined}
                aria-expanded={open}
                {...props}
            >
                <span className="bubble-tail" aria-hidden="true" />
                <span
                    className="bubble-glass"
                    ref={bendGlass}
                    aria-hidden="true"
                />
                <span className="bubble-dots" aria-hidden="true">
                    {DOTS.map((dot) => {
                        const face = shown[dot];
                        return (
                            <span
                                key={dot}
                                data-face={face ? "" : undefined}
                                style={
                                    face && {
                                        width: size,
                                        height: size,
                                        marginLeft: dot && -bubble.over[most],
                                    }
                                }
                            >
                                {face && (
                                    <PersonPortrait
                                        key={face.id}
                                        name={face.name}
                                        avatar={face.avatar}
                                        size={size}
                                    />
                                )}
                            </span>
                        );
                    })}
                </span>
                <span className="bubble-cross" aria-hidden="true" />
            </Bubble>
        );
    }
);

const say = keyframes`
    0%, 55%, 100% {
        transform: none;
    }
    22% {
        transform: translateY(-${bubble.say}px);
    }
`;
const swell = keyframes`
    from {
        opacity: 0;
        transform: scale(0.3);
    }
`;
/** One after the other, once. */
const saying = css`
    .bubble-dots > span {
        animation: ${say} ${bubble.sayMs}ms ${base.motion.ease};
    }
    .bubble-dots > :nth-child(2) {
        animation-delay: ${bubble.sayMs * 0.12}ms;
    }
    .bubble-dots > :nth-child(3) {
        animation-delay: ${bubble.sayMs * 0.24}ms;
    }
`;

const Bubble = styled.button`
    &&[data-chat-toggle] {
        position: relative;
        display: block;
        flex: none;
        box-sizing: border-box;
        width: ${bubble.size}px;
        height: ${bubble.size}px;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: 50%;
        color: ${base.color.white};
        background: none;
        cursor: pointer;
        touch-action: manipulation;
        &:focus-visible {
            outline: ${base.focus.width}px solid currentColor;
            outline-offset: ${base.focus.offsetLoose}px;
        }
        &:disabled {
            cursor: default;
            .bubble-dots {
                opacity: 0.45;
            }
        }
    }
    > span {
        position: absolute;
        pointer-events: none;
    }
    .bubble-glass {
        inset: 0;
        border-radius: 50%;
        ${clearGlass}
        /* The bar comes back into it first (features/lobby). */
        transition: opacity ${bar.partMs}ms ${bar.backMs - bar.partMs}ms;
    }
    .bubble-tail {
        left: -1px;
        bottom: -1px;
        width: ${bubble.tail}px;
        height: ${bubble.tail}px;
        border-radius: 50%;
        ${clearGlass}
        /* It hangs from the bubble, which leans toward a pointer. */
        translate: var(--lag, none);
        transition: transform ${start.glideMs}ms ${start.easeOut},
            opacity ${base.motion.fast}ms ease;
    }
    &[data-new] .bubble-tail {
        ${noGlass}
        background: ${base.color.white};
        box-shadow: ${bubble.news};
    }
    .bubble-dots {
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        filter: ${lobby.clear.mark};
        translate: var(--ride, none);
        transition: opacity ${base.motion.fast}ms ease,
            transform ${start.glideMs}ms ${start.easeOut};
        > span {
            position: relative;
            flex: none;
            width: ${bubble.dot}px;
            height: ${bubble.dot}px;
            border-radius: 50%;
            background: ${base.color.white};
            transition: width ${bubble.swellMs}ms ${bubble.swell},
                height ${bubble.swellMs}ms ${bubble.swell},
                margin ${base.motion.enter}ms ${base.motion.ease};
        }
        > span + span {
            margin-left: ${bubble.gap}px;
        }
        > [data-face] {
            background: ${lobby.glass.fallback};
            box-shadow: ${bubble.ring};
            > span:not([data-oncyber-menu] *) {
                animation: ${swell} ${bubble.swellMs}ms ${bubble.swell};
            }
        }
        > :nth-child(1) {
            z-index: 2;
        }
        > :nth-child(2) {
            z-index: 1;
        }
    }
    &[data-new] {
        ${saying}
    }
    @media (hover: hover) {
        &:hover:not(:disabled) {
            ${saying}
        }
    }
    .bubble-cross {
        inset: 0;
        display: grid;
        place-items: center;
        opacity: 0;
        transform: rotate(-135deg) scale(0.5);
        translate: var(--ride, none);
        transition: opacity ${base.motion.standard}ms ease,
            transform ${start.move}ms ${start.easeOut};
        &::before,
        &::after {
            content: "";
            grid-area: 1 / 1;
            width: ${bar.cross}px;
            height: 1.5px;
            border-radius: 2px;
            background: currentColor;
            transform: rotate(45deg);
        }
        &::after {
            transform: rotate(-45deg);
        }
    }
    /* The bar under it has the glass for both. */
    &[aria-expanded="true"] {
        .bubble-glass {
            opacity: 0;
            transition: none;
        }
        .bubble-dots {
            opacity: 0;
            transform: scale(0.65);
        }
        /* Back into the glass. */
        .bubble-tail {
            opacity: 0;
            transform: translate(80%, -80%) scale(0.6);
        }
        .bubble-cross {
            opacity: 1;
            transform: none;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        && span,
        && .bubble-dots > span {
            animation: none;
            transition: none;
        }
    }
`;
