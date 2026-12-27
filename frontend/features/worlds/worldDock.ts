/**
 * One set of buttons for a framed world (docs/plans/framed-worlds.md, slice
 * 3). The page draws them: some over the world, all of them in the Start
 * screen. The world says which it has (`dock`) and is told when one is
 * pressed (`dock-press`); what a button does stays in the world. The voice
 * button is the exception: the microphone is the page's, so the page puts
 * its own in that place and never asks the world.
 */

import type { SoundHintState } from "@features/sound/soundHint";
import type { PlaceKind } from "@features/oncyber-menu/onScreen";

/** The host supplies all copy and placement for the sound tooltip. */
export function readDockSound(message: unknown): SoundHintState {
    if (!message || typeof message !== "object" || !("sound" in message))
        return null;
    const { sound } = message;
    if (!sound || typeof sound !== "object" || !("kind" in sound)) return null;
    if (sound.kind === "hint") return { kind: "hint" };
    return sound.kind === "state" &&
        "muted" in sound &&
        typeof sound.muted === "boolean"
        ? { kind: "state", muted: sound.muted }
        : null;
}

/** What kind of space it is: a world, never a game. */
export const readDockKind = (message: any): PlaceKind | undefined =>
    message?.kind === "hangout" || message?.kind === "gallery"
        ? message.kind
        : undefined;

/** A dock button as it crosses the frame: how it looks, not what it does. */
export interface DockAction {
    id: string;
    label: string;
    icon?: string;
    /** Something new came in: the chat's button gets its dot. */
    unread?: boolean;
    active?: boolean;
    expanded?: boolean;
    disabled?: boolean;
    concealed?: boolean;
    badge?: number | string;
    /** A key that presses it with Cmd or Ctrl held (`KeyM`). */
    shortcut?: string;
    /** What already presses it here, for its label. */
    keys?: { keyboard?: string; pad?: string };
}

/** The id of the button the page answers itself. */
export const VOICE_ACTION = "voice";
const MAX_ACTIONS = 16;
const NAME = /^[a-z][a-z0-9-]{0,31}$/;

const flag = (value: unknown) => (value === true ? true : undefined);

/** A label only: a key's name, and a button as game.json names it. */
function readKeys(value: any): DockAction["keys"] {
    const keyboard =
        typeof value?.keyboard === "string" &&
        /^([A-Z0-9]|Enter|Escape)$/.test(value.keyboard)
            ? value.keyboard
            : undefined;
    const pad =
        typeof value?.pad === "string" && NAME.test(value.pad)
            ? value.pad
            : undefined;
    return keyboard || pad
        ? { ...(keyboard ? { keyboard } : {}), ...(pad ? { pad } : {}) }
        : undefined;
}

function readAction(value: any): DockAction | null {
    if (
        typeof value?.id !== "string" ||
        !NAME.test(value.id) ||
        typeof value.label !== "string" ||
        !value.label ||
        value.label.length > 120
    )
        return null;
    const badge =
        typeof value.badge === "number" && Number.isFinite(value.badge)
            ? value.badge
            : typeof value.badge === "string" && value.badge.length <= 6
            ? value.badge
            : undefined;
    const keys = readKeys(value.keys);
    return {
        id: value.id,
        label: value.label,
        ...(keys ? { keys } : {}),
        // A name from the design system's icon set, never an address.
        ...(typeof value.icon === "string" && NAME.test(value.icon)
            ? { icon: value.icon }
            : {}),
        ...(flag(value.unread) ? { unread: true } : {}),
        ...(flag(value.active) ? { active: true } : {}),
        // Whether a button opens something is told apart from "not pressed".
        ...(typeof value.expanded === "boolean"
            ? { expanded: value.expanded }
            : {}),
        ...(flag(value.disabled) ? { disabled: true } : {}),
        ...(flag(value.concealed) ? { concealed: true } : {}),
        ...(badge === undefined ? {} : { badge }),
        // A letter or a digit: nothing the browser needs for itself is
        // the world's to hand out, and the page only takes it with Cmd or
        // Ctrl held.
        ...(typeof value.shortcut === "string" &&
        /^(Key[A-Z]|Digit[0-9])$/.test(value.shortcut)
            ? { shortcut: value.shortcut }
            : {}),
    };
}

/** The world's buttons, as the page accepts them from a `dock` message. */
export function readDock(message: any): DockAction[] {
    if (!Array.isArray(message?.actions)) return [];
    const seen = new Set<string>();
    const actions: DockAction[] = [];
    for (const value of message.actions.slice(0, MAX_ACTIONS)) {
        const action = readAction(value);
        if (!action || seen.has(action.id)) continue;
        seen.add(action.id);
        actions.push(action);
    }
    return actions;
}

/** The world's side: its buttons, and its connection line, as a `dock` message. */
export function dockMessage(
    actions: DockAction[],
    connection?: {
        state?: string;
        count?: number;
        reason?: string;
        action?: { label?: string };
    } | null,
    kind?: PlaceKind
) {
    return {
        kind,
        connection: connection?.state
            ? {
                  state: connection.state,
                  count: connection.count,
                  reason: connection.reason,
                  action: connection.action?.label,
              }
            : undefined,
        actions: actions.map((action) => ({
            id: action.id,
            label: action.label,
            icon: action.icon,
            unread: action.unread,
            active: action.active,
            expanded: action.expanded,
            disabled: action.disabled,
            concealed: action.concealed,
            badge: action.badge,
            shortcut: action.shortcut,
            keys: action.keys,
        })),
    };
}

/**
 * The line beside the title that says whether the visitor is connected and
 * how many are here. The world knows; the page, which draws the title,
 * shows it. Its one action (try again) is pressed like a dock button.
 */
export interface DockConnection {
    state: "connected" | "connecting" | "offline";
    count?: number;
    reason?: string;
    /** What the way back says, when there is one. */
    action?: string;
}

/** The id a press on the connection line's action goes by. */
export const CONNECTION_ACTION = "connection-action";

export function readDockConnection(message: any): DockConnection | null {
    const value = message?.connection;
    if (!["connected", "connecting", "offline"].includes(value?.state))
        return null;
    const words = (text: unknown) =>
        typeof text === "string" && text && text.length <= 160
            ? text
            : undefined;
    return {
        state: value.state,
        ...(Number.isSafeInteger(value.count) && value.count >= 0
            ? { count: value.count }
            : {}),
        ...(words(value.reason) ? { reason: value.reason } : {}),
        ...(words(value.action) ? { action: value.action } : {}),
    };
}
