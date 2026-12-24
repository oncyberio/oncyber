import React from "react";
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

/** As many as fit in one line, on a phone too. */
const SQUARES = 3;
/**
 * What a More menu opens with: its most wanted places as squares, and the
 * rest beside each other in columns with the menu's own. The controller's
 * settings come first while one is plugged in.
 */
export function DockMoreTop({
    items,
    close,
    children,
}: {
    /** In order. The first ones are the squares. */
    items: DockMoreItem[];
    /** Closes the menu; the Controller panel takes its place. */
    close(): void;
    children?: React.ReactNode;
}) {
    const controller = usePadConnected();
    const all = [
        ...(controller
            ? [
                  {
                      icon: "gamepad",
                      label: "Controller",
                      onClick() {
                          close();
                          backToWorld();
                          setControllerPanelOpen(true);
                      },
                  },
              ]
            : []),
        ...items,
    ];
    const row = (item: DockMoreItem) => (
        <DockMoreAction key={item.label.split(" ·")[0]} {...item} />
    );
    // One square alone would look like a mistake.
    const squares = all.length > 1 ? Math.min(SQUARES, all.length) : 0;
    const rest = all.slice(squares);
    return (
        <>
            {squares > 0 && (
                <div className="more-actions more-squares">
                    {all.slice(0, squares).map(row)}
                </div>
            )}
            {(rest.length > 0 ||
                React.Children.toArray(children).length > 0) && (
                <div className="more-actions">
                    {rest.map(row)}
                    {children}
                </div>
            )}
        </>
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
 * The dock's More menu: what doesn't fit on the dock, wide and short, so the
 * world stays in view above it. Its groups share one set of columns; only a
 * group with a name of its own starts a new line.
 */
export const DockMorePanel = styled(ExperiencePanel).attrs({
    "data-pad-plain": "",
} as object)`
    ${nativeUtilitySurface}
    position: absolute;
    width: 640px;
    padding: 12px;
    /* Solid: many small words can't be read over a moving world. */
    && {
        background: ${lobbyTokens.glass.fallback};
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
    .more-panel-body {
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
    }
    .experience-panel-heading > button {
        ${lobbyPanelIconButton}
        ${panelSelection}
    }
    .pad-glyph {
        display: inline-flex;
        font-size: 22px;
        color: ${lobbyTokens.color.ink};
    }
    button:focus > .pad-glyph {
        color: inherit;
    }
    &::before,
    &::after {
        display: none;
    }
    .experience-panel-heading {
        flex-shrink: 0;
        margin: 0 0 8px;
        padding-left: 8px;
    }
    .experience-panel-heading h2 {
        font-size: ${base.font.size.body}px;
        color: ${lobbyTokens.color.ink};
    }
    .more-panel-body {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 2px 4px;
    }
    .more-actions {
        display: contents;
    }
    .more-actions > h3 {
        grid-column: 1 / -1;
        margin: 8px 0 0;
        padding-left: 8px;
        font-size: ${base.font.size.sm}px;
        font-weight: ${base.font.weight.medium};
        color: ${lobbyTokens.color.meta};
    }
    .more-actions > button {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        min-height: 36px;
        padding: 4px 8px;
        border: 0;
        border-radius: ${base.radius.control}px;
        background: transparent;
        color: ${lobbyTokens.color.controlInk};
        font: inherit;
        font-size: ${base.font.size.md}px;
        line-height: 1.25;
        text-align: left;
        cursor: pointer;
        ${panelSelection}
        &:disabled {
            opacity: 0.4;
            cursor: default;
        }
    }
    .more-squares {
        display: flex;
        grid-column: 1 / -1;
        gap: 8px;
        margin-bottom: 4px;
    }
    .more-squares > button {
        flex: 1 1 0;
        flex-direction: column;
        align-items: flex-start;
        justify-content: space-between;
        min-height: 76px;
        padding: 12px;
        border-radius: ${base.radius.card}px;
        background: ${base.color.line.subtle};
        font-size: ${base.font.size.body}px;
        font-weight: ${base.font.weight.medium};
        &:where(:hover:not(:disabled)) {
            background: ${base.color.line.default};
        }
        img.experience-icon {
            width: 24px;
            height: 24px;
        }
        /* These are drawn with air around them. */
        svg {
            width: 32px;
            height: 32px;
            margin: -4px;
        }
    }
    /* With squares on top the name says nothing more (it is the panel's own
       label), so the way out sits beside them and the panel stays short. */
    &:has(.more-squares) {
        .experience-panel-heading {
            position: absolute;
            z-index: 2;
            top: 12px;
            right: 12px;
            margin: 0;
            padding: 0;
        }
        .experience-panel-heading h2 {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
        }
        .more-squares {
            margin-right: 40px;
        }
    }
    .more-actions img.experience-icon {
        filter: invert(1);
        opacity: 0.9;
    }
    @media (max-width: 680px) {
        ${mobileDockPanelLayout}
        ${mobileDockPanelMotion}
        .experience-panel-heading {
            min-height: 44px;
        }
        .experience-panel-heading > button {
            width: 40px;
            height: 40px;
        }
        .more-actions > button {
            min-height: 44px;
        }
        .more-squares {
            gap: 6px;
        }
        .more-squares > button {
            min-height: 76px;
            padding: 10px;
            font-size: ${base.font.size.sm}px;
        }
        &:has(.more-squares) .more-squares {
            margin-right: 44px;
        }
        .more-panel-body {
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }
    }
`;
