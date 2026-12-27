import React from "react";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { tintedGlass } from "./clearGlass";

/**
 * The small cross on a part of the screen: it takes the chat, the people
 * list or a button off the world. It shows while a mouse is over the part,
 * or the keyboard is in it. A finger and a controller do the same from the
 * Start menu, which also brings every part back.
 *
 * It stands in the part's top right corner: the part says `data-part` and
 * is `position: relative` or more.
 */
export default function TakeOff({
    label,
    onClick,
}: {
    label: string;
    onClick(): void;
}) {
    return (
        <Cross
            type="button"
            data-take-off=""
            data-pad-skip=""
            aria-label={label}
            title={label}
            onClick={onClick}
        >
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                <path
                    d="m3 3 6 6m0-6-6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                />
            </svg>
        </Cross>
    );
}

const Cross = styled.button`
    &&[data-take-off] {
        position: absolute;
        z-index: 2;
        top: -9px;
        right: -9px;
        display: grid;
        place-items: center;
        width: 22px;
        height: 22px;
        min-width: 0;
        min-height: 0;
        margin: 0;
        padding: 0;
        border-radius: 50%;
        color: ${base.color.white};
        ${tintedGlass}
        cursor: pointer;
        opacity: 0;
        transform: scale(0.8);
        pointer-events: none;
        transition: opacity ${base.motion.fast}ms ease,
            transform ${base.motion.standard}ms ${base.motion.ease};
        /* A little more to aim at than is drawn. */
        &::before {
            content: "";
            position: absolute;
            inset: -6px;
            border-radius: 50%;
        }
        [data-part]:hover > &,
        [data-part]:has(:focus-visible) > & {
            opacity: 1;
            transform: none;
            pointer-events: auto;
        }
        &:hover,
        &:focus-visible {
            color: ${base.color.paperInk};
            background: ${base.color.paper};
        }
        &:focus-visible {
            outline: ${base.focus.width}px solid ${base.color.ink};
            outline-offset: ${base.focus.offset}px;
        }
        /* Nothing hovers under a finger: the menu does it there. */
        @media (hover: none) {
            display: none;
        }
        @media (prefers-reduced-motion: reduce) {
            transition: none;
            transform: none;
        }
    }
`;
