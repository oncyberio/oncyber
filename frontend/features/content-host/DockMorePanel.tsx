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
import { backToWorld } from "@features/controller/pagePad";
import { setControllerPanelOpen } from "@features/controller/controllerStore";
import { usePadConnected } from "@features/controller/usePadConnected";

export interface DockMoreItem {
    icon: string | React.ReactNode;
    label: string;
    onClick(): void;
}

/**
 * What a More menu opens with: its two most wanted places as squares, and
 * the rest as rows with the menu's own. The controller's settings come
 * first while one is plugged in.
 */
export function DockMoreTop({
    items,
    close,
    children,
}: {
    /** In order. The first two that fit are the squares. */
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
    const squares = all.length > 1 ? 2 : 0;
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

/** One row of the dock's More menu. */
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
 * The dock's More menu: what doesn't fit on the dock, in rows. Over the
 * dock on phones, placed by the host elsewhere.
 */
export const DockMorePanel = styled(ExperiencePanel).attrs({
    "data-pad-plain": "",
} as object)`
    ${nativeUtilitySurface}
    position: absolute;
    width: 296px;
    padding: 12px;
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
    }
    .experience-panel-heading {
        flex-shrink: 0;
        margin: 0 0 6px;
        padding-left: 10px;
    }
    .experience-panel-heading h2 {
        font-size: ${base.font.size.body}px;
        color: ${lobbyTokens.color.ink};
    }
    .more-actions {
        display: grid;
        gap: 2px;
    }
    .more-actions > h3 {
        margin: 6px 0 4px;
        padding-left: 10px;
        font-size: 11px;
        font-weight: 500;
        color: ${lobbyTokens.color.meta};
    }
    .more-actions + .more-actions {
        margin-top: 6px;
        padding-top: 6px;
        border-top: 1px solid ${base.color.line.subtle};
    }
    .more-actions > button {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-height: 42px;
        padding: 10px;
        border: 0;
        border-radius: ${base.radius.control}px;
        background: transparent;
        color: ${lobbyTokens.color.controlInk};
        font: inherit;
        font-size: ${base.font.size.md}px;
        text-align: left;
        cursor: pointer;
        ${panelSelection}
        &:disabled {
            opacity: 0.4;
            cursor: default;
        }
    }
    .more-squares {
        grid-template-columns: 1fr 1fr;
        gap: 8px;
    }
    .more-squares + .more-actions {
        margin-top: 8px;
        padding-top: 0;
        border-top: 0;
    }
    .more-squares > button {
        flex-direction: column;
        align-items: flex-start;
        justify-content: space-between;
        min-height: 104px;
        padding: 14px;
        border-radius: ${base.radius.card}px;
        background: ${base.color.line.subtle};
        font-size: ${base.font.size.body}px;
        font-weight: ${base.font.weight.medium};
        &:where(:hover:not(:disabled)) {
            background: ${base.color.line.default};
        }
        .experience-icon,
        svg {
            width: 26px;
            height: 26px;
        }
    }
    .more-actions img.experience-icon {
        filter: invert(1);
        opacity: 0.9;
    }
`;
