import React, { useEffect, useRef } from "react";
import styled, { css } from "styled-components";
import Shortcut from "@features/controller/Shortcut";
import { isTypingTarget } from "@features/games/contract/gameInput";
import MenuButton from "@features/oncyber-menu/MenuButton";
import {
    backToWorld,
    usePins,
    type MenuPlace,
} from "@features/oncyber-menu/menuPlace";
import { shownId, type Part } from "@features/oncyber-menu/onScreen";
import ConnectionStatus from "@ui/components/ConnectionStatus";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import { tintedGlass, useBentGlass } from "./clearGlass";
import ExperienceIcon from "./ExperienceIcon";
import type { ExperienceShellAction } from "./ExperienceShell";
import TakeOff from "./TakeOff";
import {
    aboveDockBottom,
    experienceDockControl,
    experienceDockLabel,
    nativeChatBottom,
} from "./experienceChrome";

/*
 * What stands over a world while the menu is closed, the same in the lobby,
 * in spaces, in games and around content of others: the menu's button in the
 * top left corner, the chat with the microphone under it at the bottom left
 * (features/social/ChatPiece), always there, so that nobody plays alone who
 * would rather not, and what the visitor put on. Everything else a place can
 * do is in the menu (docs/plans/start-screen/README.md).
 */

/** What an action's label says: its chord with Control, else its own keys. */
export const actionKeys = ({
    shortcut,
    keys,
}: Pick<ExperienceShellAction, "shortcut" | "keys">) =>
    shortcut
        ? {
              ...keys,
              // Control on a Mac too: with Command some letters are the
              // system's own (⌘M puts the window away).
              keyboard: `Control+${shortcut.replace(/^(Key|Digit)/, "")}`,
          }
        : keys;

/**
 * The actions' shortcuts: Cmd or Ctrl with an action's key. Never a key on
 * its own, and never while the visitor types.
 */
export function useActionShortcuts(actions: ExperienceShellAction[]) {
    const latest = useRef(actions);
    latest.current = actions;
    useEffect(() => {
        const onMac = /Mac|iPhone|iPad/.test(navigator.platform);
        const key = (event: KeyboardEvent) => {
            if (
                // Control on a Mac, as the tooltip says: Command with some
                // letters is the system's (⌘M minimizes the window).
                !(onMac ? event.ctrlKey && !event.metaKey : event.ctrlKey) ||
                event.altKey ||
                event.repeat ||
                event.isComposing ||
                event.defaultPrevented ||
                isTypingTarget(event.target)
            )
                return;
            const action = latest.current.find(
                (candidate) => candidate.shortcut === event.code
            );
            if (!action || action.disabled || action.concealed) return;
            // Only the advertised chord may turn on a microphone.
            if (action.id === "voice" && (event.shiftKey || event.metaKey))
                return;
            event.preventDefault();
            action.onClick();
        };
        window.addEventListener("keydown", key);
        return () => window.removeEventListener("keydown", key);
    }, []);
}

/** These have a place of their own, never a button in the middle. */
const APART: readonly string[] = ["chat", "voice", "people"];
/** What a world draws itself, also around which the page draws the rest. */
const OWN: readonly Part[] = ["people", "emotes"];

type Beside = ExperienceShellAction & {
    /** Takes the button off the screen. Left out for one that is only open. */
    onTakeOff?(): void;
};

/** What of a place's actions stands over its world. */
export function useWorldControls(
    place: MenuPlace,
    actions: ExperienceShellAction[]
) {
    const pin = usePins({ ...place, tools: actions });
    const action = (id: string) =>
        actions.find((one) => one.id === id && !one.concealed);
    const chat = action("chat");
    const voice = action("voice");
    const emotesPin = pin("emotes");
    const beside = actions
        .filter(
            ({ id, expanded, concealed }) =>
                !concealed &&
                !APART.includes(id) &&
                // What is open closes with the button it was opened with.
                (expanded || (id === "emotes" && emotesPin.on))
        )
        .map(
            (one): Beside => ({
                ...one,
                onTakeOff:
                    one.id === "emotes" && emotesPin.on
                        ? () => {
                              if (one.expanded) one.onClick();
                              emotesPin.turn();
                              backToWorld(place);
                          }
                        : undefined,
            })
        );
    const keyed = (one?: ExperienceShellAction) =>
        one && { ...one, keys: actionKeys(one) };
    return {
        beside,
        /** For features/social/ChatPiece, over the world and in the menu. */
        piece: { chat: keyed(chat), mic: keyed(voice) },
        /** For a page around this world: what is pinned in it. */
        shown: OWN.filter((part) => action(part) && !action(shownId(part))).map(
            (part) => ({
                id: shownId(part),
                label: action(part).label,
                active: pin(part).on,
                onClick: pin(part).turn,
            })
        ),
    };
}

/**
 * The top left corner: the menu's button, which says where the visitor is
 * until they are there, and beside it what is wrong with the line to the
 * people here. All is well is said nowhere.
 */
export function WorldCorner({
    offline,
    ...button
}: React.ComponentProps<typeof MenuButton> & {
    /** Alone in a place that others are in, and the way back to them. */
    offline?: React.ComponentProps<typeof ConnectionStatus>;
}) {
    return (
        <div className="experience-corner">
            <MenuButton {...button} />
            {offline && (
                <div
                    className="experience-offline"
                    data-game-overlay="offline"
                    data-game-overlay-edge="top"
                >
                    <ConnectionStatus {...offline} />
                </div>
            )}
        </div>
    );
}

/**
 * In the middle of the bottom edge: the buttons the visitor put on, and the
 * button of what is open right now. Empty most of the time.
 */
export function WorldDock({
    label = "World actions",
    beside,
    away,
}: {
    label?: string;
    beside: Beside[];
    /** Something else has the bottom of the screen. */
    away?: boolean;
}) {
    if (!beside.length) return null;
    return (
        <div
            className="experience-dock"
            data-game-overlay="dock"
            data-game-overlay-edge="bottom"
            role="toolbar"
            aria-label={label}
            aria-hidden={away || undefined}
            style={
                away ? { visibility: "hidden", pointerEvents: "none" } : null
            }
        >
            {beside.map((one) => (
                <DockItem key={one.id} {...one} />
            ))}
        </div>
    );
}

/** One round button over the world, with its label above it. */
function DockItem({ onTakeOff, ...action }: Beside) {
    const keys = actionKeys(action);
    const button = useBentGlass(action.buttonRef);
    return (
        <div
            className="experience-dock-item"
            data-experience-action={action.id}
            data-part={onTakeOff && action.id}
        >
            <span className="experience-tooltip" aria-hidden="true">
                {action.label}
                <Shortcut {...keys} />
            </span>
            <button
                type="button"
                ref={button}
                aria-label={action.label}
                data-dock-action={action.id}
                aria-keyshortcuts={keys?.keyboard}
                aria-pressed={
                    action.expanded == null ? action.active : undefined
                }
                aria-expanded={action.expanded}
                aria-controls={action.controls}
                disabled={action.disabled}
                onClick={action.onClick}
            >
                {action.icon ? (
                    <ExperienceIcon name={action.icon} />
                ) : (
                    <span aria-hidden="true">{action.label.slice(0, 1)}</span>
                )}
            </button>
            {action.badge != null && (
                <span className="experience-badge" aria-hidden="true">
                    <span
                        className="experience-badge-dot"
                        data-offline={
                            typeof action.badge !== "number" || undefined
                        }
                    />
                    {action.badge}
                </span>
            )}
            {onTakeOff && (
                <TakeOff
                    label={`Hide ${action.label.toLowerCase()}`}
                    onClick={onTakeOff}
                />
            )}
        </div>
    );
}

const { button } = start;

/** Just above the dock: where a panel that a button there opens stands. */
export const AboveDock = styled.div`
    position: absolute;
    left: 0;
    right: 0;
    bottom: ${aboveDockBottom};
`;

/**
 * For whoever holds a `WorldCorner` and a `WorldDock`. The host says
 * `data-chat-open` while the chat's bar is open, which on a phone has the
 * whole row.
 */
export const worldDockStyles = css`
    --dock-label-gap: 12px;
    .experience-icon {
        display: block;
        flex-shrink: 0;
    }
    img.experience-icon {
        filter: invert(1);
    }
    .experience-corner {
        position: absolute;
        z-index: 6;
        top: max(${button.top}px, env(safe-area-inset-top));
        left: max(${button.left}px, env(safe-area-inset-left));
        display: flex;
        align-items: flex-start;
        gap: 10px;
        flex-wrap: wrap;
        max-width: calc(100% - 48px);
        pointer-events: none;
        > * {
            max-width: 100%;
        }
        @media (max-width: 680px) {
            top: max(${button.phoneTop}px, env(safe-area-inset-top));
            left: max(${button.phoneLeft}px, env(safe-area-inset-left));
            /* Leave a lane for the full translated sign-in button. */
            max-width: calc(
                100% - 156px -
                    max(${button.phoneLeft}px, env(safe-area-inset-left)) -
                    max(${button.phoneLeft}px, env(safe-area-inset-right))
            );
        }
    }
    .experience-offline {
        box-sizing: border-box;
        min-height: ${button.size}px;
        max-width: min(320px, 100%);
        padding: 12px 16px;
        border-radius: ${button.size / 2}px;
        ${tintedGlass}
        pointer-events: auto;
    }
    /* Exactly in the middle, whatever is on. */
    .experience-dock {
        position: absolute;
        left: 50%;
        bottom: ${nativeChatBottom};
        transform: translateX(-50%);
        display: flex;
        gap: 8px;
        max-width: calc(100% - 24px);
        pointer-events: auto;
    }
    .experience-dock-item {
        position: relative;
    }
    .experience-dock-item > button {
        ${experienceDockControl}
    }
    .experience-tooltip {
        &:not([data-sound-hint]) {
            ${experienceDockLabel}
            display: inline-flex;
            align-items: center;
            gap: 6px;
        }
        position: absolute;
        bottom: calc(100% + var(--dock-label-gap));
        left: 50%;
        transform: translateX(-50%);
        opacity: 0;
        visibility: hidden;
    }
    /* What the sound does, where the hints about the mouse stand too. */
    .experience-tooltip[data-sound-hint] {
        bottom: ${aboveDockBottom};
        opacity: 1;
        visibility: visible;
        @media (hover: none) and (pointer: coarse) {
            display: none;
        }
    }
    /* A button's label comes where the hints stand. */
    &:has(.experience-dock-item:is(:hover, :has(:focus-visible)))
        :is(
            [data-look-hint],
            [data-game-overlay="pointer-hint"],
            [data-sound-hint]
        ) {
        visibility: hidden;
    }
    /* Show on hover or keyboard focus only (a clicked button keeps focus, so
       :focus-within left labels stuck), and fade out after a few seconds. */
    .experience-dock-item:hover .experience-tooltip,
    .experience-dock-item:has(:focus-visible) .experience-tooltip {
        animation: experience-tooltip-life 2.6s ease forwards;
    }
    @keyframes experience-tooltip-life {
        0% {
            opacity: 0;
            visibility: visible;
        }
        6%,
        88% {
            opacity: 1;
            visibility: visible;
        }
        100% {
            opacity: 0;
            visibility: hidden;
        }
    }
    /* An open panel stands on the dock, right where the labels appear, so
       none shows underneath it. */
    .experience-dock:has([aria-expanded="true"]) .experience-tooltip {
        animation: none;
        opacity: 0;
        visibility: hidden;
    }
    /* A live dot and a number, under the button's corner. */
    .experience-badge {
        position: absolute;
        right: -5px;
        bottom: -5px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
        min-width: 20px;
        height: 16px;
        padding: 0 4px;
        box-sizing: border-box;
        color: ${lobby.color.secondary};
        font-size: 9px;
        font-variant-numeric: tabular-nums;
        line-height: 1;
        background: ${lobby.glass.fallback};
        border: 1px solid ${base.color.line.subtle};
        border-radius: 6px;
        pointer-events: none;
    }
    .experience-badge-dot {
        width: 3px;
        height: 3px;
        border-radius: 50%;
        background: ${lobby.color.live};
    }
    .experience-badge-dot[data-offline] {
        background: ${lobby.color.micOff};
    }
    @media (max-width: 680px) {
        /* The labels are for a mouse. */
        .experience-dock .experience-tooltip {
            display: none;
        }
        /* An open chat has the whole row. */
        .experience-dock {
            transition: opacity ${base.motion.standard}ms ease;
        }
        &[data-chat-open] .experience-dock {
            opacity: 0;
            visibility: hidden;
            pointer-events: none;
        }
    }
`;
