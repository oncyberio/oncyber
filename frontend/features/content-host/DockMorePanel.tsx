import React, { useId, useState } from "react";
import styled from "styled-components";
import { baseTokens as base, lobbyTokens } from "@styles/tokens";
import {
    mobileDockPanelLayout,
    mobileDockPanelMotion,
    lobbyPanelIconButton,
    panelSelection,
} from "@features/lobby/lobbyPanelStyles";
import { nativeUtilitySurface } from "./NativeVisitorPanel";
import { ExperienceIcon, ExperiencePanel } from "./ExperienceShell";
import { moveMenuFocus } from "@features/games/interface/gameControls";
import { moveFocus, type Direction } from "../../../games/runtime/src/padMenu";
import { backToWorld } from "@features/controller/pagePad";
import { setControllerPanelOpen } from "@features/controller/controllerStore";
import { usePadConnected } from "@features/controller/usePadConnected";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import { currentFamily } from "../../../games/runtime/src/pad";
import { padPicture } from "../../../games/runtime/src/padPicture";

const { menu } = lobbyTokens;

export interface DockMoreItem {
    icon: string | React.ReactNode;
    label: string;
    onClick(): void;
}

const ARROWS: Record<string, Direction> = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
};

/** Holds a More menu's actions. The arrow keys go the way they point. */
export function DockMoreBody({ children }: { children: React.ReactNode }) {
    return (
        <div
            className="more-panel-body"
            onKeyDown={(event) => {
                const direction = ARROWS[event.key];
                if (direction) {
                    event.preventDefault();
                    moveFocus(event.currentTarget, direction);
                } else moveMenuFocus(event);
            }}
        >
            {children}
        </div>
    );
}

/** The bar over a More menu: its name, and the way out. */
export function DockMoreBar({ onClose }: { onClose(): void }) {
    const family = usePadInHand();
    return (
        <div className="experience-panel-heading">
            <h2>Menu</h2>
            <button
                type="button"
                className="panel-close"
                aria-label="Close options"
                onClick={onClose}
            >
                {family && <PadGlyph name="menu-back" family={family} />}
                <ExperienceIcon name="x" size={18} />
            </button>
        </div>
    );
}

/**
 * What a More menu opens with: its most wanted places as the biggest
 * buttons. The controller comes first while one is plugged in, drawn as the
 * one it is.
 */
export function DockMoreTop({
    items,
    close,
}: {
    /** Two or three. */
    items: DockMoreItem[];
    /** Closes the menu; the Controller panel takes its place. */
    close(): void;
}) {
    const controller = usePadConnected();
    if (!controller && !items.length) return null;
    return (
        <div className="more-actions more-top">
            {controller && (
                <DockMoreAction
                    icon={<PadDrawing />}
                    label="Controller"
                    onClick={() => {
                        close();
                        backToWorld();
                        setControllerPanelOpen(true);
                    }}
                />
            )}
            {items.map((item) => (
                <DockMoreAction key={item.label.split(" ·")[0]} {...item} />
            ))}
        </div>
    );
}

function PadDrawing() {
    const [picture] = useState(() => padPicture(currentFamily()));
    return (
        <span
            className="more-pad"
            aria-hidden="true"
            // Our own drawing; nothing of the visitor's goes in.
            dangerouslySetInnerHTML={{ __html: picture }}
        />
    );
}

/**
 * One compartment of a More menu. `main` holds what belongs to this place
 * and sits beside the top buttons; `quiet` holds the small things seldom
 * needed, in one low strip.
 */
export function DockMoreGroup({
    name,
    tone = "plain",
    children,
}: {
    name?: string;
    tone?: "main" | "plain" | "quiet";
    children: React.ReactNode;
}) {
    const id = useId();
    if (!React.Children.toArray(children).length) return null;
    return (
        <div
            className="more-group"
            data-tone={tone}
            role={name ? "group" : undefined}
            aria-labelledby={name ? id : undefined}
        >
            {name && <h3 id={id}>{name}</h3>}
            <div className="more-actions">{children}</div>
        </div>
    );
}

/** One action of the dock's More menu. */
export function DockMoreAction({
    icon,
    label,
    onClick,
    disabled = false,
}: {
    icon: string | React.ReactNode;
    label: string;
    onClick(): void;
    disabled?: boolean;
}) {
    return (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
        >
            {typeof icon === "string" ? (
                <ExperienceIcon name={icon} size={20} />
            ) : (
                icon
            )}
            <span>{label}</span>
        </button>
    );
}

/**
 * The dock's More menu: a named bar with the way out, and compartments of
 * buttons under it. Size and tone say how much each one matters.
 */
export const DockMorePanel = styled(ExperiencePanel).attrs({
    "data-pad-plain": "",
} as object)`
    ${nativeUtilitySurface}
    position: absolute;
    width: min(720px, calc(100vw - 32px));
    padding: 0;
    /* A light sheet with the dark one lying over it. Both solid: many small
       words can't be read over a moving world. */
    && {
        border: 0;
        background: ${base.color.paper};
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
    }
    animation: more-panel-in ${base.motion.standard}ms ${base.motion.ease};
    @keyframes more-panel-in {
        from {
            opacity: 0;
            translate: 0 8px;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
    display: flex;
    flex-direction: column;
    overflow: hidden;
    &::before,
    &::after {
        display: none;
    }

    .experience-panel-heading {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        justify-content: space-between;
        min-height: 48px;
        margin: 0;
        padding: 0 8px 0 18px;
    }
    .experience-panel-heading h2 {
        margin: 0;
        color: ${base.color.paperInk};
        font-size: ${menu.title}px;
        font-weight: ${base.font.weight.medium};
    }
    .experience-panel-heading > button {
        ${lobbyPanelIconButton}
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        width: auto;
        min-width: 36px;
        height: 36px;
        padding: 0 9px;
        border: 0;
        background: transparent;
        color: ${base.color.paperInk};
        transition: background ${base.motion.fast}ms ease;
        .experience-icon {
            filter: brightness(0);
            opacity: 0.85;
        }
        &:hover {
            background: ${menu.barHover};
        }
        &:focus-visible,
        html[data-input="gamepad"] &:focus {
            outline: none;
            background: ${base.color.paperInk};
            color: ${base.color.paper};
            .experience-icon {
                filter: brightness(0) invert(1);
                opacity: 1;
            }
        }
    }
    .pad-glyph {
        display: inline-flex;
        font-size: 22px;
    }

    .more-panel-body {
        display: grid;
        gap: 8px;
        min-height: 0;
        padding: 12px;
        border-radius: ${base.radius.card}px;
        background: ${menu.panel};
        box-shadow: ${menu.lift};
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
    }
    .more-actions {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
    }
    .more-actions > button {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        min-height: 44px;
        padding: 6px 12px;
        border: 0;
        border-radius: ${base.radius.control}px;
        background: ${menu.medium};
        color: ${lobbyTokens.color.ink};
        font: inherit;
        font-size: ${base.font.size.body}px;
        line-height: 1.25;
        text-align: left;
        cursor: pointer;
        ${panelSelection}
        &:where(:hover:not(:disabled, :focus-visible)) {
            background: ${menu.hover};
        }
        &:active:not(:disabled) {
            scale: 0.98;
        }
        &:disabled {
            opacity: 0.4;
            cursor: default;
        }
    }
    .more-actions > button > :not(span:last-child) {
        flex-shrink: 0;
    }
    /* An odd one out takes the whole first line and stands out for it. */
    .more-top > button:first-child:nth-last-child(odd),
    [data-tone="main"] button:first-child:nth-last-child(odd) {
        grid-column: 1 / -1;
    }

    .more-top {
        gap: 8px;
    }
    .more-top > button {
        position: relative;
        flex-direction: column;
        align-items: flex-start;
        justify-content: space-between;
        min-height: 76px;
        padding: 12px 14px;
        overflow: hidden;
        border-radius: ${base.radius.card}px;
        background: ${menu.strong};
        font-weight: ${base.font.weight.medium};
        img.experience-icon {
            width: 26px;
            height: 26px;
        }
        svg {
            width: 26px;
            height: 26px;
        }
        /* The dock's own icons come at one size, with air around them. */
        .experience-control-icon {
            scale: 1.4;
            transform-origin: 15% 25%;
        }
    }
    .more-top > button:has(.more-pad) {
        justify-content: flex-end;
        min-height: 104px;
        font-size: ${menu.title}px;
    }
    .more-pad {
        position: absolute;
        top: 12px;
        right: 14px;
        width: 160px;
    }
    .more-top .more-pad svg {
        display: block;
        width: 100%;
        height: auto;
        overflow: visible;
        fill: none;
    }
    /* Small, the drawing keeps its shapes and drops its letters. */
    .more-pad :is(.skin, .fill) {
        fill: currentColor;
        fill-opacity: 0.16;
    }
    .more-pad :is(.core, .plate, .well) {
        fill: ${base.color.black};
        fill-opacity: 0.28;
    }
    .more-pad .back {
        fill: currentColor;
        fill-opacity: 0.85;
    }
    .more-pad :is(.rim, .edge) {
        stroke: ${base.color.black};
        stroke-opacity: 0.3;
        stroke-width: 1.2;
    }
    .more-pad :is(text, .mark, .fine, [class="dot"]) {
        display: none;
    }

    .more-group {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
    }
    .more-group h3 {
        margin: 0;
        padding: 0 4px 2px;
        color: ${lobbyTokens.color.meta};
        font-size: ${base.font.size.md}px;
        font-weight: ${base.font.weight.medium};
        line-height: 20px;
    }
    .more-group:not([data-tone="quiet"]) {
        padding: 10px;
        border-radius: ${base.radius.card}px;
        background: ${menu.well};
    }
    [data-tone="main"] > .more-actions {
        flex: 1;
    }
    [data-tone="quiet"] > .more-actions {
        display: flex;
        flex-wrap: wrap;
    }
    [data-tone="quiet"] button {
        flex: 1 1 auto;
        justify-content: center;
        gap: 8px;
        min-height: 38px;
        background: ${menu.quiet};
        color: ${lobbyTokens.color.tooltipInk};
        font-size: ${base.font.size.md}px;
        svg,
        img.experience-icon {
            width: 16px;
            height: 16px;
        }
    }
    [data-tone="plain"] > .more-actions {
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    }
    .more-actions img.experience-icon {
        filter: invert(1);
        opacity: 0.9;
    }

    @media (min-width: 681px) {
        .more-panel-body:has(> .more-top):has(> [data-tone="main"]) {
            grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
            > :not(.more-top, [data-tone="main"]) {
                grid-column: 1 / -1;
            }
        }
        /* Two of them there are wide, not tall. */
        .more-panel-body:has(> [data-tone="main"])
            > .more-top:not(:has(> :nth-child(3))) {
            grid-template-columns: minmax(0, 1fr);
        }
        /* Nothing beside them: the controller's button and two half its
           width, in one line. */
        .more-panel-body:not(:has(> [data-tone="main"]))
            > .more-top:has(> :nth-child(3)) {
            grid-template-columns: 2fr 1fr 1fr;
            > button:first-child {
                grid-column: auto;
            }
        }
    }
    @media (max-width: 680px) {
        ${mobileDockPanelLayout}
        ${mobileDockPanelMotion}
        .experience-panel-heading > button {
            min-width: 44px;
            height: 44px;
        }
        .more-top > button {
            min-height: 68px;
        }
        .more-top > button:has(.more-pad) {
            min-height: 84px;
        }
        [data-tone="main"] button {
            padding: 6px 10px;
            font-size: ${base.font.size.md}px;
        }
        [data-tone="quiet"] > .more-actions {
            display: grid;
        }
        [data-tone="quiet"] button {
            justify-content: flex-start;
            min-height: 44px;
        }
    }
`;
