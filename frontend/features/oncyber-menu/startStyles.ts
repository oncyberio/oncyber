import styled, { css } from "styled-components";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import { clearGlass } from "@features/content-host/clearGlass";
import { glides } from "./glide";
import {
    nativeChatBottom,
    nativePhoneControlsQuery,
} from "@features/content-host/experienceChrome";

/**
 * The Start screen's layout and look, on the tokens in
 * styles/tokens/startScreen.ts. The world stays as sharp as it is behind it
 * and gets darker only where something is read.
 */

const { console: home } = landing;
const { bubble, button, word, place, tool, panel, shade, onWhite } = start;
const phone = nativePhoneControlsQuery;
/** A phone on its side: little height for everything. */
const low = "(max-height: 480px)";

/** What is chosen fills white, the same for a row, a tool or a face. */
const chosen = css`
    background: ${base.color.white};
    color: ${base.color.frame};
    small,
    .note {
        color: ${onWhite.quiet};
    }
`;
/** By key or button, or under a mouse, but never left behind by a finger. */
const whenChosen = "&:is(:focus:where(:not([data-touch] *)), [data-chosen])";

/**
 * How a part comes in and goes: from `away` to its place, `--nth` after the
 * others, and back there all at once in what is left behind (./leaveBehind).
 * The way back, the chat and the visitor don't: they are where they were.
 */
const comes = (name: string, away: string) => css`
    animation: start-${name}-in ${start.comeMs}ms ${start.easeOut} backwards;
    animation-delay: calc(var(--nth, 0) * ${start.stepMs}ms);
    @keyframes start-${name}-in {
        from {
            opacity: 0;
            transform: ${away};
        }
    }
    &[data-leaving],
    [data-leaving] & {
        animation: start-${name}-out ${start.goMs}ms ${start.easeIn} forwards;
        transition: none;
        --rows-in: none;
    }
    @keyframes start-${name}-out {
        to {
            opacity: 0;
            transform: ${away};
        }
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
`;
/** The rows of a panel: a little behind it, and gone with it. */
const follows = css`
    animation: var(
        --rows-in,
        start-row-in ${start.comeMs}ms ${start.easeOut} backwards
    );
    animation-delay: calc(var(--nth, 0) * ${start.stepMs}ms);
    @keyframes start-row-in {
        from {
            opacity: 0;
            transform: translateX(28px);
        }
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
`;
/** One after the other, by their order. The rest come with the last. */
const oneByOne = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(
    (nth) => css`
        > :nth-child(${nth}) {
            --nth: ${nth};
        }
    `
);

export const Screen = styled.section`
    /* The corners, where the menu's button and the account are over a world. */
    --edge-left: max(${button.left}px, env(safe-area-inset-left));
    --edge-right: max(${button.left}px, env(safe-area-inset-right));
    --edge-top: max(${button.top}px, env(safe-area-inset-top));
    /* The places and the words share a line, clear of the way back. */
    --pad: max(
        ${home.space.pad},
        calc(var(--edge-left) + ${button.size + button.left}px)
    );
    --head: ${start.head};
    --foot: ${start.foot};
    --size: ${word.size};
    /* The widest a word may be; the panel stands beside it. */
    --wide: 58vw;
    position: fixed;
    inset: 0;
    /* Over all a world draws, under a payment, signing in and the account. */
    z-index: 10040;
    isolation: isolate;
    display: grid;
    grid-template: var(--head) minmax(0, 1fr) var(--foot) / minmax(0, 1fr);
    overflow: hidden;
    color: ${base.color.white};
    font: ${base.font.weight.regular} ${home.type.body} / 1.2 var(--oc-font);
    letter-spacing: normal;
    text-align: left;
    outline: none;
    user-select: none;
    &,
    * {
        box-sizing: border-box;
    }
    @keyframes start-screen-in {
        from {
            opacity: 0;
        }
    }
    @keyframes start-screen-out {
        to {
            opacity: 0;
        }
    }
    /* The visitor may be on the world already, in the same place. */
    [data-start-account] {
        animation: start-screen-in ${start.move}ms ease;
    }
    /* What is left behind of it is only a picture. The chat stands where the
       world's own does, and the menu's button is back already. */
    &[data-leaving] {
        pointer-events: none;
        [data-menu-back] {
            visibility: hidden;
        }
        [data-start-account] {
            animation: start-screen-out ${start.goMs}ms ease forwards;
        }
    }
    /* A screen of its own is over it, and it waits underneath. */
    > * {
        transition: opacity ${start.goMs}ms ease;
    }
    &[data-under] > * + * {
        opacity: 0;
    }
    button,
    a {
        -webkit-tap-highlight-color: transparent;
    }
    @media ${phone} {
        --edge-left: max(${button.phoneLeft}px, env(safe-area-inset-left));
        --edge-right: max(${button.phoneLeft}px, env(safe-area-inset-right));
        --edge-top: max(${button.phoneTop}px, env(safe-area-inset-top));
        --pad: ${home.space.mobilePad};
        --size: ${word.phoneSize};
        --wide: calc(100vw - 2 * var(--pad));
        --head: calc(
            ${start.phoneHead}px + env(safe-area-inset-top) + var(--places, 0) *
                ${start.phonePlaces + 14}px
        );
        /* Only reserve a second line for chat where it is available. */
        --tools-bottom: ${nativeChatBottom};
        &[data-has-chat] {
            --tools-bottom: calc(${nativeChatBottom} + ${button.size + 8}px);
        }
        --foot: calc(
            var(--tools-bottom) + var(--tools-height, ${tool.size}px) + 12px
        );
        font-size: 15.5px;
    }
    @media ${low} {
        --head: calc(var(--edge-top) + ${button.size + 14}px);
        --foot: calc(${nativeChatBottom} + ${tool.size + 8}px);
        --size: clamp(23px, 8dvh, 34px);
    }
    @media (prefers-reduced-motion: reduce) {
        [data-start-account] {
            animation: none;
        }
        * {
            transition-duration: 0s !important;
        }
    }
`;

/** Dark behind the words, the top and the bottom row, and an open panel. */
export const Shades = styled.div`
    &,
    i {
        position: absolute;
        inset: 0;
        z-index: -1;
        pointer-events: none;
    }
    animation: start-screen-in ${start.move}ms ease;
    [data-leaving] > & {
        animation: start-screen-out ${start.goMs}ms ease forwards;
    }
    /* Home's own words would show through the menu's. */
    [data-home] > & {
        background: ${shade.home};
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
    i {
        transition: opacity ${start.move}ms ${start.easeOut};
    }
    .left {
        background: ${shade.left};
    }
    .top {
        background: ${shade.top};
    }
    .foot {
        background: ${shade.foot};
    }
    .right {
        background: ${shade.right};
        opacity: 0;
    }
    [data-panel] > & .right {
        opacity: 1;
    }
    @media ${phone} {
        .left {
            background: ${shade.phone};
        }
        .right {
            background: ${shade.home};
        }
    }
`;

/** The way back, the places and the visitor, along the top. */
export const Top = styled.header`
    position: relative;
    display: flex;
    align-items: flex-start;
    min-width: 0;
    padding: var(--edge-top) var(--edge-right) 0 var(--pad);
    @media ${low} {
        padding-left: calc(var(--edge-left) + ${button.size + 16}px);
    }
`;

/** Round, like the button it stands in for. */
export const Back = styled.button`
    position: absolute;
    left: var(--edge-left);
    top: var(--edge-top);
    display: grid;
    place-items: center;
    width: ${button.size}px;
    height: ${button.size}px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    ${clearGlass}
    color: ${base.color.white};
    cursor: pointer;
    outline: none;
    transition: color ${base.motion.fast}ms ease;
    > :is(svg, .pad-glyph) {
        translate: var(--ride, none);
        animation: start-mark-in ${start.move}ms ${start.easeOut};
    }
    /* The mark that was here turns into the way back. */
    @keyframes start-mark-in {
        from {
            opacity: 0;
            transform: rotate(-90deg) scale(0.5);
        }
    }
    @media (prefers-reduced-motion: reduce) {
        > :is(svg, .pad-glyph) {
            animation: none;
        }
    }
    .pad-glyph {
        display: inline-flex;
        font-size: 28px;
    }
    /* Fills while the way back is held to leave. */
    &::after {
        content: "";
        position: absolute;
        inset: -${base.focus.offsetLoose}px;
        border-radius: 50%;
        background: conic-gradient(
            ${base.color.white} calc(var(--held, 0) * 1turn),
            transparent 0
        );
        mask: radial-gradient(
            closest-side,
            transparent calc(100% - 3px),
            ${base.color.black} calc(100% - 2px)
        );
        pointer-events: none;
    }
    /* Under a mouse it stays the glass it is over a world. */
    &:is(:focus:where(:not([data-touch] *, [data-mouse] *)), [data-chosen]) {
        ${chosen}
    }
`;

/** Where to go next: pictures as wide as Home's, on their way to its size. */
export const Places = styled.div`
    /* Around them, for the one that grows and glows. */
    --around: 32px;
    display: flex;
    align-items: center;
    gap: ${place.gap};
    min-width: 0;
    margin: calc(-1 * var(--around)) 0 calc(-1 * var(--around))
        calc(-1 * var(--around));
    padding: var(--around);
    /* In a narrow window they pass under the account, and scroll. */
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-padding-inline: var(--around);
    scrollbar-width: none;
    mask: linear-gradient(
        90deg,
        transparent,
        ${base.color.black} var(--around),
        ${base.color.black} calc(100% - var(--around)),
        transparent
    );
    pointer-events: none;
    > * {
        pointer-events: auto;
    }
    .tiles,
    .tiles > span {
        display: contents;
    }
    .tiles {
        ${oneByOne}
    }
    .tiles a {
        ${comes("place", "translateY(-26px)")}
        position: relative;
        flex: none;
        height: ${place.height};
        aspect-ratio: 16 / 9;
        border-radius: ${place.radius};
        background: ${landing.color.surface};
        color: inherit;
        filter: ${place.rest};
        outline: none;
        transition: transform ${start.move}ms ${start.easeOut},
            filter ${base.motion.enter}ms ease;
        &::after {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: inherit;
            box-shadow: ${home.tileEdge}, ${place.shadow};
        }
        ${whenChosen} {
            z-index: 1;
            filter: none;
            transform: scale(${place.grow});
            &::after {
                box-shadow: 0 0 0 ${base.focus.width}px ${base.color.white},
                    ${place.glow};
            }
        }
    }
    img {
        display: block;
        width: 100%;
        height: 100%;
        border-radius: inherit;
        object-fit: cover;
    }
    /* On the line of the way back and the account. */
    .find {
        ${comes("place", "translateY(-26px)")}
        display: grid;
        place-items: center;
        flex: none;
        align-self: flex-start;
        width: ${tool.size}px;
        height: ${tool.size}px;
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: none;
        color: ${home.detail};
        cursor: pointer;
        outline: none;
        &:hover {
            color: ${base.color.white};
        }
        ${whenChosen} {
            ${chosen}
        }
    }
    /* At their end from the start: it doesn't jump when they come in. */
    &[data-coming] > .find:first-child {
        visibility: hidden;
    }
    @media ${phone} {
        position: absolute;
        left: 0;
        right: 0;
        top: calc(${start.phoneHead}px + env(safe-area-inset-top));
        margin: 0;
        padding: 6px var(--pad);
        scroll-padding-inline: var(--pad);
        mask: none;
        .find {
            align-self: center;
        }
        .tiles a {
            height: ${start.phonePlaces}px;
        }
        /* A panel takes the room under the way back. */
        [data-panel] & {
            visibility: hidden;
        }
    }
    /* On a short screen, share the top row with Back and Sign in. */
    @media ${low} {
        position: relative;
        inset: auto;
        margin: -12px 0 -12px -12px;
        padding: 12px;
        .tiles a {
            height: ${button.size}px;
        }
        .find {
            align-self: center;
        }
    }
`;

/** How far the visitor's glass reaches out around their picture. */
const around = (bubble.size - button.size) / 2;
/** Their name and what they have, in a piece of glass as tall as the chat's. */
const inFull = css`
    .glass {
        opacity: 1;
        visibility: inherit;
    }
    .says {
        grid-template-columns: 1fr;
        opacity: 1;
    }
`;

/** The visitor's picture: the way to the account's sidebar. */
export const Corner = styled.button`
    position: relative;
    display: flex;
    align-items: center;
    flex: none;
    height: ${bubble.size}px;
    /* The picture is in line with the button in the other corner. */
    margin: -${around}px -${around}px -${around}px auto;
    padding: ${around}px;
    border: 0;
    border-radius: 99px;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-align: right;
    white-space: nowrap;
    cursor: pointer;
    outline: none;
    isolation: isolate;
    .glass {
        position: absolute;
        z-index: -1;
        inset: 0;
        border-radius: inherit;
        ${clearGlass}
        opacity: 0;
        visibility: hidden;
        transition: opacity ${base.motion.fast}ms ease,
            visibility ${base.motion.fast}ms;
    }
    /* It opens to the left, and the words stand still meanwhile. */
    .says {
        display: grid;
        grid-template-columns: 0fr;
        opacity: 0;
        transition: grid-template-columns ${base.motion.enter}ms
                ${base.motion.ease},
            opacity ${base.motion.fast}ms ease;
        > span {
            display: flex;
            justify-content: flex-end;
            min-width: 0;
            overflow: hidden;
            > span {
                flex: none;
                display: grid;
                gap: 2px;
                max-width: 30vw;
                padding: 0 12px 0 17px;
                > * {
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
            }
        }
    }
    strong {
        font-weight: ${base.font.weight.medium};
    }
    small {
        display: inline-flex;
        align-items: center;
        justify-content: flex-end;
        gap: 5px;
        color: ${lobby.clear.secondary};
        font-size: 0.9em;
        font-variant-numeric: tabular-nums;
    }
    .portrait {
        width: ${button.size}px;
        height: ${button.size}px;
    }
    &:not([data-guest]):focus-visible .portrait {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: 2px;
    }
    &[data-guest] {
        height: ${button.size}px;
        margin: 0 0 0 auto;
        gap: 8px;
        padding: 0 17px 0 14px;
        color: ${base.color.white};
        text-shadow: ${lobby.clear.textShadow};
        ${inFull}
        svg {
            flex: none;
        }
        &:focus-visible {
            outline: ${base.focus.width}px solid ${base.color.white};
            outline-offset: 3px;
        }
        @media ${phone} {
            gap: 6px;
            padding: 0 13px 0 11px;
        }
    }
    ${whenChosen} {
        ${inFull}
    }
    &:focus-visible {
        ${inFull}
    }
    @media (hover: hover) {
        &:hover {
            ${inFull}
        }
    }
    @media ${phone} {
        .says > span > span {
            max-width: 44vw;
        }
    }
`;

/** Where you are, over the big words, in the middle of what is left. */
export const Middle = styled.div`
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 0;
    padding: 0 max(var(--pad), env(safe-area-inset-left));
    .status {
        display: flex;
        align-items: center;
        gap: 0.65em;
        flex: none;
        height: 40px;
        margin: 0;
        padding-bottom: 14px;
        color: ${home.detail};
        font-size: 1.05em;
        white-space: nowrap;
        text-shadow: ${lobby.header.textShadow};
        ${comes("word", "translateX(-34px)")}
        transition: opacity ${base.motion.enter}ms ease;
        i {
            width: 3px;
            height: 3px;
            border-radius: 50%;
            background: ${home.secondary};
        }
    }
    [data-panel] & .status {
        opacity: 0.3;
    }
    @media ${phone} {
        [data-panel] & {
            visibility: hidden;
        }
    }
    @media ${low} {
        .status {
            display: none;
        }
    }
`;

/** The big actions. As large as the room lets all of them be. */
export const Words = styled.nav`
    --room: calc(100dvh - var(--head) - var(--foot) - 48px);
    --step: min(max(44px, ${word.step}em), calc(var(--room) / var(--count)));
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    flex: none;
    font-size: min(
        calc(var(--size) * ${word.density}),
        calc(var(--room) / var(--count) / ${word.step}),
        calc(var(--wide) / var(--widest, 1))
    );
    letter-spacing: ${word.tracking};
    line-height: 1;
    /* A panel beside them moves them over a little. */
    transition: transform ${start.move}ms ${start.easeOut};
    [data-panel] & {
        transform: translateX(-${word.aside}px);
    }
    ${oneByOne}
    > :is(a, button) {
        ${comes("word", "translateX(-34px)")}
        display: flex;
        align-items: center;
        gap: 0.28em;
        height: var(--step);
        margin: 0;
        padding: 0 0.3em 0 0;
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        font-weight: ${base.font.weight.medium};
        letter-spacing: inherit;
        white-space: nowrap;
        text-decoration: none;
        cursor: pointer;
        outline: none;
        opacity: ${word.rest};
        filter: ${word.shadow};
        transition: opacity ${base.motion.enter}ms ease,
            transform ${start.move}ms ${start.easeOut};
        &:is(:focus, [data-chosen]) {
            opacity: 1;
            transform: translateX(${word.lean});
        }
    }
    /* Where the choice comes back to, while it is elsewhere. */
    &:not(:focus-within) > [data-kept] {
        opacity: ${word.kept};
    }
    [data-panel] & > * {
        opacity: ${word.behind};
    }
    [data-panel] & > [data-kept] {
        opacity: ${word.rest};
    }
    .note,
    .count {
        font-size: clamp(15px, 0.3em, 26px);
        font-weight: ${base.font.weight.regular};
        letter-spacing: -0.01em;
    }
    .note {
        display: inline-flex;
        align-items: center;
        gap: 0.5em;
        padding-top: 0.5em;
    }
    .count {
        display: grid;
        place-items: center;
        min-width: 1.9em;
        height: 1.9em;
        padding: 0 0.5em;
        border: 1px solid ${base.color.line.hover};
        border-radius: 99px;
        font-variant-numeric: tabular-nums;
    }
    .faces {
        display: inline-flex;
        font-size: 1px;
        > * + * {
            margin-left: -8px;
        }
    }
    /* What presses the word in focus, in the margin before it. */
    .cursor {
        position: absolute;
        right: 100%;
        top: 0;
        display: grid;
        place-items: center;
        height: var(--step);
        margin-right: clamp(8px, 0.16em, 16px);
        color: ${home.detail};
        letter-spacing: 0;
        opacity: 0;
        transform: translateY(calc(var(--at) * var(--step)));
        transition: transform ${start.glideMs}ms ${start.easeOut},
            opacity ${base.motion.enter}ms ease;
        pointer-events: none;
        > * {
            font-size: clamp(13px, 0.21em, 24px);
        }
        [data-shortcut="pad"] {
            font-size: clamp(14px, 0.26em, 26px);
        }
    }
    &:has(> :is(a, button):focus) .cursor {
        opacity: 1;
    }
    @media ${phone} {
        --room: calc(100dvh - var(--head) - var(--foot) - 64px);
        .cursor {
            display: none;
        }
    }
    @media ${low} {
        --room: calc(100dvh - var(--head) - var(--foot) - 4px);
    }
`;

/** Party, Friends, Controls and Settings, at the right of the words. */
export const Panel = styled.aside`
    position: absolute;
    z-index: 1;
    right: max(var(--pad), env(safe-area-inset-right));
    top: ${panel.middle};
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    width: ${panel.width};
    max-width: calc(100vw - var(--edge-left) - var(--edge-right));
    max-height: calc(100dvh - var(--head) - var(--foot) - 12px);
    padding: 18px ${panel.inset + panel.reach}px ${panel.inset}px;
    border: 1px solid ${base.color.line.subtle};
    border-radius: ${base.radius.panel}px;
    background: ${landing.color.panel};
    box-shadow: ${landing.shadow.card};
    overflow: hidden;
    transform: translateY(-50%);
    ${comes("panel", "translate(56px, -50%)")}
    > header {
        display: flex;
        align-items: baseline;
        gap: 0.6em;
        padding-bottom: 0.7em;
        small {
            color: ${home.secondary};
            font-variant-numeric: tabular-nums;
        }
        /* At the far end of the title's row. */
        [data-pin] {
            align-self: center;
            margin-left: auto;
        }
    }
    h2 {
        margin: 0;
        font-size: ${home.type.panel.title};
        font-weight: ${base.font.weight.medium};
        line-height: 1.15;
        letter-spacing: ${home.type.panel.titleTracking};
    }
    .rows {
        ${glides}
        ${oneByOne}
        position: relative;
        margin: 0 -${panel.reach}px;
        overflow: hidden auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
        > :not(.glide) {
            ${follows}
        }
    }
    .game-settings {
        padding: 4px ${panel.reach}px;
    }
    @media ${phone} {
        left: var(--pad);
        right: var(--pad);
        padding: 16px ${panel.reach + 8}px 8px;
        top: calc(${start.phoneHead}px + 12px + env(safe-area-inset-top));
        width: auto;
        max-height: calc(
            100dvh - ${start.phoneHead}px - ${nativeChatBottom} - 84px -
                env(safe-area-inset-top)
        );
        transform: none;
        ${comes("sheet", "translateY(28px)")}
    }
    @media ${low} {
        top: var(--head);
        padding-block: 10px;
        max-height: calc(100dvh - var(--head) - var(--foot));
        transform: none;
        ${comes("sheet", "translateY(28px)")}
        > header {
            padding-bottom: 0.3em;
        }
    }
`;

/**
 * The bottom row, in the middle, on the line of the chat. On a phone it
 * stands in rows of two over the chat.
 */
export const Tools = styled.footer`
    position: relative;
    z-index: 1;
    /* The chat at the left is under it, and takes its own presses. */
    pointer-events: none;
    transition: opacity ${base.motion.standard}ms ease;
    .row {
        ${glides}
        ${oneByOne}
        position: absolute;
        left: 50%;
        bottom: ${nativeChatBottom};
        display: flex;
        gap: ${tool.gap};
        width: max-content;
        transform: translateX(-50%);
        pointer-events: auto;
    }
    [data-leaving] & .glide {
        animation: start-screen-out ${start.goMs}ms ${start.easeIn} forwards;
    }
    .tool {
        ${comes("tool", "translateY(26px)")}
        position: relative;
        display: flex;
        align-items: center;
        flex: none;
        height: ${tool.size}px;
        margin: 0;
        padding: 0 ${tool.end}px 0 0;
        border: 0;
        border-radius: 99px;
        background: none;
        color: ${home.detail};
        font: inherit;
        font-size: 1.03em;
        letter-spacing: inherit;
        white-space: nowrap;
        cursor: pointer;
        outline: none;
        text-shadow: ${lobby.header.textShadow};
        transition: background-color ${base.motion.fast}ms ease,
            color ${base.motion.fast}ms ease;
        &:hover {
            color: ${base.color.white};
        }
        &:disabled {
            opacity: 0.45;
            cursor: default;
        }
        small {
            margin-left: 0.5em;
            color: ${home.secondary};
            font-size: 0.92em;
            font-variant-numeric: tabular-nums;
        }
    }
    .icon {
        position: relative;
        display: grid;
        place-items: center;
        width: ${tool.size}px;
        height: ${tool.size}px;
        img {
            filter: invert(1);
        }
    }
    /* Pinned: the glass it has over the world stands behind its icon. */
    .tool[data-pinned] {
        .icon {
            margin-right: 4px;
        }
        .icon::before {
            content: "";
            position: absolute;
            inset: 3px;
            z-index: -1;
            border-radius: 50%;
            background: ${lobby.clear.fill};
            box-shadow: ${lobby.clear.rim};
        }
        .icon {
            isolation: isolate;
        }
    }
    /* One moving lens behind the active tool. Keep its lettering light
       over the same tinted glass that the corner buttons use. */
    .row > .glide {
        ${clearGlass}
    }
    .tool:is([data-open], [data-chosen], :focus:where(:not([data-touch] *))) {
        color: ${base.color.white};
        text-shadow: ${lobby.clear.textShadow};
        .icon::before {
            opacity: 0;
        }
    }
    .tool[data-open]:not(:focus),
    .tool[data-chosen]:not(:focus),
    [data-touch] & .tool:active {
        ${clearGlass}
    }
    @media (prefers-reduced-motion: reduce) {
        .row > .glide[data-moves] {
            transition: none;
        }
    }
    /* No room for every name: the one in focus says it above. */
    &[data-tight] .tool {
        padding: 0;
        .icon {
            margin: 0 !important;
        }
        .name {
            position: absolute;
            left: 50%;
            bottom: calc(100% + 8px);
            transform: translateX(-50%);
            color: ${base.color.white};
            opacity: 0;
            pointer-events: none;
        }
        small {
            display: none;
        }
        &:is(:focus, :hover) .name {
            opacity: 1;
        }
    }
    @media ${phone} {
        .row {
            left: calc(var(--pad) - 10px);
            right: calc(var(--pad) - 10px);
            bottom: var(--tools-bottom);
            flex-wrap: wrap;
            justify-content: center;
            gap: 0;
            width: auto;
            transform: none;
        }
        .tool {
            padding-right: 12px;
            max-width: 100%;
            .icon {
                width: 38px;
                flex-shrink: 0;
            }
            .name {
                overflow: hidden;
                text-overflow: ellipsis;
            }
        }
        [data-panel] & .tool {
            visibility: hidden;
        }
    }
    /* Four actions wrap in balanced pairs instead of stranding More. */
    @media (max-width: 480px) and (min-height: 481px) {
        .row:has(> .tool:nth-child(4)) {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, max-content));
            justify-items: start;
        }
    }
    /* Keep a single line beside chat. StartTools measures it and puts
       the names above the icons on focus if they would collide. */
    @media ${low} {
        .row {
            left: 50%;
            right: auto;
            bottom: ${nativeChatBottom};
            flex-wrap: nowrap;
            width: max-content;
            transform: translateX(-50%);
        }
        .tool .icon {
            width: ${tool.size}px;
        }
        [data-has-chat] & .row {
            left: calc(50% + ${button.size + 12}px);
        }
    }
`;
