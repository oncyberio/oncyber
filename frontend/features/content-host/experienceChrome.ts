import { css } from "styled-components";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import { clearGlass, noGlass, tintedGlass } from "./clearGlass";

export const nativePhoneControlsQuery = "(max-width: 680px)";

/** Up to here an open chat and a panel in the middle don't both fit. */
export const sharedRowQuery = "(max-width: 1100px)";

/** A phone's top-bar gutters, the same in the lobby and in spaces. */
export const phoneHeaderLeft = `max(${lobby.header.phoneGutter}px, env(safe-area-inset-left, 0px))`;
export const phoneHeaderRight = `max(${lobby.header.phoneGutter}px, env(safe-area-inset-right, 0px))`;

/** A phone held sideways: wider than the phone layout, but short. */
export const nativePhoneLandscapeQuery =
    "(orientation: landscape) and (max-height: 500px)";

/** Where the chat composer sits above the bottom edge (its bottom). */
export const nativeChatBottom =
    "max(20px, calc(env(safe-area-inset-bottom) + 8px))";

/**
 * The chat's bubble, and the bar it opens into, are larger than the round
 * buttons. They reach out around their middle, so the whole row stays on one
 * line, under the menu's button in the corner above.
 */
const around = (start.bubble.size - start.button.size) / 2;
export const chatLeft = `max(${
    start.button.left - around
}px, env(safe-area-inset-left))`;
export const chatPhoneLeft = `max(${
    start.button.phoneLeft - around
}px, env(safe-area-inset-left))`;
export const chatBottom = `calc(${nativeChatBottom} - ${around}px)`;

/**
 * Just above the dock, where an open panel, a notice and a game's result
 * sit (their bottom): never on the dock's buttons.
 */
export const aboveDockBottom =
    "max(82px, calc(env(safe-area-inset-bottom) + 74px))";

/** On a phone the open chat has the whole row, between the same gutters. */
export const nativePhoneRow = css`
    left: ${chatPhoneLeft};
    right: max(16px, env(safe-area-inset-right));
    width: auto;
    max-width: none;
`;

/**
 * The conversation's column in every place: on the line of the buttons, from
 * the left edge to short of what may stand in the middle.
 */
export const conversationColumn = css`
    left: ${chatLeft};
    bottom: ${chatBottom};
    width: ${lobby.chat.width}px;
    max-width: calc(50vw - ${24 + start.button.size / 2 + 18}px);
    /* Sideways, the joystick sits right above the closed chat (Joystick). */
    @media ${nativePhoneLandscapeQuery} {
        &:not(:has(.lobby-chat[data-open])) {
            width: ${lobby.chat.phoneLandscapeWidth}px;
        }
    }
`;

/**
 * How far the message bar reaches when it opens out of the chat's bubble:
 * on a phone up to the microphone, which stands at its end.
 */
export const chatBar = css`
    --chat-bar: min(
        ${lobby.chat.width}px,
        calc(50vw - ${24 + start.button.size / 2 + 18}px)
    );
    @media ${nativePhoneControlsQuery} {
        --chat-bar: calc(
            100vw -
                ${2 * start.button.phoneLeft -
                around +
                start.beside +
                start.button.size}px
        );
    }
`;

/** Native chat shares the dock baseline, including the inline phone composer. */
export const nativeChatPlacement = css`
    position: fixed;
    z-index: 10000;
    ${conversationColumn}
    @media ${nativePhoneControlsQuery} {
        ${nativePhoneRow}
    }
`;

/** The shared lobby and every visitor runtime use the same control material. */
export const experienceControl = css`
    width: ${lobby.control.size}px;
    height: ${lobby.control.size}px;
    display: grid;
    place-items: center;
    color: ${lobby.color.controlInk};
    border: 1px solid ${lobby.control.border};
    border-radius: ${lobby.control.radius}px;
    background: ${lobby.control.background};
    transition: background ${base.motion.standard}ms ease,
        border-color ${base.motion.standard}ms ease;
    cursor: pointer;
    flex-shrink: 0;
    &:hover:not(:disabled) {
        background: ${lobby.control.hover};
    }
    &:focus-visible {
        outline: ${base.focus.width}px solid ${lobby.color.controlInk};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    &[aria-pressed="true"],
    &[aria-expanded="true"] {
        background: ${lobby.control.pressed};
        border-color: ${lobby.control.pressedBorder};
    }
    &:disabled {
        opacity: 0.42;
        cursor: default;
    }
    @media (max-width: 680px) {
        width: ${lobby.control.touchSize}px;
        height: ${lobby.control.touchSize}px;
    }
    @media (prefers-reduced-motion: reduce) {
        transition: none;
    }
`;

/** While what it opens is there: white, like what is chosen in the menu. */
const chosen = css`
    ${noGlass}
    background: ${base.color.white};
    color: ${base.color.paperInk};
    text-shadow: none;
    /* The icons are black pictures, turned white over a world. */
    img.experience-icon {
        filter: none;
    }
`;

/**
 * A round button over the world: the menu's, and what the visitor put on.
 * Under a mouse it stays glass, and the light goes along (./glassTouch).
 */
export const experienceDockControl = css`
    position: relative;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: ${start.button.size}px;
    height: ${start.button.size}px;
    margin: 0;
    padding: 0;
    border-radius: ${lobby.control.dockRadius};
    color: ${base.color.white};
    cursor: pointer;
    ${clearGlass}
    transition: color ${base.motion.fast}ms ease,
        background-color ${base.motion.fast}ms ease;
    .experience-icon {
        translate: var(--ride, none);
    }
    /* The menu covers its own button. */
    &:is([aria-pressed="true"], [aria-expanded="true"]):not(
            .experience-menu-button
        ) {
        ${chosen}
    }
    &:focus-visible {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    &:disabled {
        opacity: 0.42;
        cursor: default;
    }
    @media (prefers-reduced-motion: reduce) {
        transition: none;
    }
`;

/** The label over a dock button. */
export const experienceDockLabel = css`
    padding: 6px 11px;
    border-radius: 999px;
    ${tintedGlass}
    color: ${base.color.white};
    font-size: ${base.font.size.sm}px;
    line-height: 16px;
    white-space: nowrap;
    pointer-events: none;
`;

/**
 * A chat fixed to the bottom rises above a phone's keyboard on a glide
 * (utils/browser/keyboardLift), instead of the page jolting to show it.
 */
export const keyboardLiftTransition =
    "translate 240ms cubic-bezier(0.2, 0.8, 0.2, 1)";
export const keyboardLift = css`
    @media (pointer: coarse) {
        translate: 0 calc(-1 * var(--keyboard-lift, 0px));
        transition: ${keyboardLiftTransition};
        @media (prefers-reduced-motion: reduce) {
            transition: none;
        }
    }
`;
