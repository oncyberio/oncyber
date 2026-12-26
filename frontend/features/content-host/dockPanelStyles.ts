import { css } from "styled-components";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { panelSelection } from "@features/lobby/lobbyPanelStyles";
import { nativeChatBottom } from "./experienceChrome";

export const dockMetrics = {
    panelWidth: 356,
    headerHeight: 44,
    titleSize: 17,
    portrait: 30,
} as const;

export const dockPlacement = css`
    --more-bottom: calc(
        ${nativeChatBottom} + var(--more-dock-height, ${lobby.control.size}px) +
            var(--dock-label-gap, 12px)
    );
    @media (max-width: 680px) {
        --more-dock-height: ${lobby.control.dockTouchSize}px;
    }
`;

export const dockRowSize = css`
    min-height: 40px;
    @media (max-width: 680px), (pointer: coarse) {
        min-height: 44px;
    }
`;

// Keep the scene visible around the dock without blurring a live canvas.
export const dockSurface = css`
    box-sizing: border-box;
    font-family: ${base.font.sans};
    color: ${landing.color.ink};
    text-shadow: none;
    border: 1px solid ${landing.color.lineStrong};
    border-radius: ${landing.radius.card}px;
    background: linear-gradient(
            160deg,
            ${base.color.line.subtle},
            transparent 60%
        ),
        color-mix(in srgb, ${landing.color.canvas} 96%, transparent);
    box-shadow: inset 0 1px 0 ${base.color.line.faint}, ${landing.shadow.card};
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    &::before,
    &::after {
        display: none;
    }
    @media (prefers-reduced-transparency: reduce) {
        background: ${landing.color.canvas};
    }
    @media (forced-colors: active) {
        color: CanvasText;
        background: Canvas;
        border-color: CanvasText;
    }
    animation: dock-panel-in ${base.motion.enter}ms ${base.motion.ease};
    @keyframes dock-panel-in {
        from {
            opacity: 0;
            translate: 0 8px;
            scale: 0.985;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
`;

export const dockFocus = css`
    &:focus-visible,
    html[data-input="gamepad"] &:focus {
        outline: ${base.focus.width}px solid ${landing.color.paper};
        outline-offset: ${base.focus.offset}px;
        box-shadow: 0 0 14px ${base.color.line.soft};
    }
`;

export const dockHeading = css`
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 2px;
    min-height: ${dockMetrics.headerHeight}px;
    padding: 0 6px;
    h2 {
        display: flex;
        align-items: center;
        gap: 9px;
        flex: 1;
        min-width: 0;
        margin: 0;
        font-size: ${dockMetrics.titleSize}px;
        letter-spacing: -0.025em;
        line-height: 1.2;
        font-weight: ${base.font.weight.medium};
        outline: none;
    }
    h2:first-child {
        padding-left: 12px;
    }
    > button {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 50%;
        color: inherit;
        background: transparent;
        padding: 0;
        cursor: pointer;
        &:hover {
            background: ${base.color.line.subtle};
        }
        ${dockFocus}
    }
`;

export const dockSwitch = css`
    &::after {
        content: "";
        flex: none;
        width: 36px;
        height: 22px;
        background-color: ${base.color.line.strong};
        color: ${base.color.paper};
        background-image: radial-gradient(
            circle,
            currentColor 7.5px,
            transparent 8.5px
        );
        background-size: 22px 22px;
        background-repeat: no-repeat;
        background-position: left;
        border-radius: 99px;
        @media (prefers-reduced-motion: no-preference) {
            transition: background-position ${base.motion.standard}ms
                    ${base.motion.ease},
                background-color ${base.motion.fast}ms,
                color ${base.motion.fast}ms;
        }
    }
    &[aria-checked="true"]::after {
        background-position: right;
        color: ${base.color.paperInk};
        background-color: ${base.color.paper};
    }
    @media (forced-colors: active) {
        &::after {
            content: "○";
            text-align: center;
        }
        &[aria-checked="true"]::after {
            content: "✓";
        }
    }
`;

/**
 * A row to press in a panel over a world. The one in focus is filled white,
 * so its panel says `data-pad-plain`; a switch keeps its own colours and
 * gets a ring instead.
 */
export const dockRow = css`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    ${dockRowSize}
    box-sizing: border-box;
    margin: 0;
    padding: 6px;
    border: 0;
    border-radius: ${base.radius.control}px;
    background: transparent;
    text-align: left;
    ${panelSelection}
    &[role="switch"] {
        ${dockSwitch}
        &:focus-visible,
        html[data-input="gamepad"] &:focus {
            background: ${base.color.line.faint};
            color: inherit;
        }
        ${dockFocus}
    }
    &:disabled {
        opacity: 0.4;
        cursor: default;
    }
`;

export const dockChoice = css`
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 36px;
    padding: 6px;
    @media (max-width: 680px), (pointer: coarse) {
        min-height: 44px;
    }
    border: 1px solid ${base.color.line.subtle};
    border-radius: ${base.radius.control}px;
    background: ${base.color.line.faint};
    font: inherit;
    font-size: ${base.font.size.body}px;
    text-align: center;
    color: ${base.color.secondary};
    cursor: pointer;
    &:hover {
        background: ${base.color.line.soft};
        color: ${base.color.ink};
    }
    &[aria-checked="true"],
    &[aria-pressed="true"] {
        background: ${base.color.paper};
        color: ${base.color.paperInk};
        font-weight: ${base.font.weight.medium};
    }
    ${dockFocus}
    @media (prefers-reduced-motion: no-preference) {
        transition: background ${base.motion.fast}ms,
            color ${base.motion.fast}ms;
    }
`;

export const dockPeopleSearch = css`
    .people-search {
        position: relative;
        display: flex;
        align-items: center;
        flex: 1;
        min-width: 0;
        color: ${lobby.color.secondary};
    }
    .people-search svg {
        position: absolute;
        left: 14px;
        pointer-events: none;
    }
    .people-search input {
        width: 100%;
        height: 38px;
        box-sizing: border-box;
        padding: 0 10px 0 39px;
        border: 1px solid ${base.color.line.soft};
        border-radius: ${base.radius.control}px;
        background: ${base.color.line.faint};
        color: inherit;
        font: ${base.font.size.body}px ${base.font.sans};
        @media (max-width: 680px), (pointer: coarse) {
            font-size: 16px;
            height: 44px;
        }
        &::placeholder {
            font-size: ${base.font.size.body}px;
            color: ${lobby.color.secondary};
        }
        ${dockFocus}
    }
`;
