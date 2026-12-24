import {
    hapticsEnabled,
    setHapticsEnabled,
} from "../../../games/runtime/src/rumble";
import { lookInverted, setLookInverted } from "../../../games/runtime/src/pad";
import {
    cleanLayout,
    cleanMap,
    type PadLayout,
    type PadMap,
} from "../../../games/runtime/src/padLayout";
import { storedLayout, storeLayout } from "../../../games/runtime/src/padLink";
import { padHardware } from "./padHardware";

/** The Controller panel's state: whether it is open, and the visitor's choice. */
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
let open = false;

export function subscribeControllerSettings(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}
export const controllerPanelOpen = () => open;
export function setControllerPanelOpen(next: boolean) {
    if (open === next) return;
    open = next;
    tell();
}
export function setControllerVibration(on: boolean) {
    setHapticsEnabled(on);
    if (!on) void padHardware.reset();
    tell();
}
const INVERT_KEY = "oncyber:look-inverted";
/** Read once the page is up: the server knows no choice. */
export function restoreControllerSettings() {
    try {
        setLookInverted(localStorage.getItem(INVERT_KEY) === "on");
    } catch {
        // Private browsing: the usual way round.
    }
    tell();
}
export function setControllerInvertLook(on: boolean) {
    setLookInverted(on);
    try {
        localStorage.setItem(INVERT_KEY, on ? "on" : "off");
    } catch {
        // Kept for this visit.
    }
    tell();
}

/** The game on this page whose buttons the visitor can change. */
export interface GameButtons {
    game: string;
    map: PadMap;
    layout: PadLayout;
}
let gameButtons: GameButtons | null = null;
let remapping = false;
export const controllerGameButtons = () => gameButtons;
export const controllerRemapOpen = () => remapping;

/** A game said which buttons it uses (docs/games/controllers.md). */
export function offerGameButtons(game: string, value: unknown) {
    const map = cleanMap(value);
    if (!map) return;
    gameButtons = { game, map, layout: storedLayout(game, map) };
    tell();
}
/** Kept in this browser for this game. The input layer tells the game. */
export function setGameButtons(layout: unknown) {
    if (!gameButtons) return;
    const next = cleanLayout(layout, gameButtons.map);
    storeLayout(gameButtons.game, next);
    gameButtons = { ...gameButtons, layout: next };
    tell();
}
/** The game left the page. */
export function clearGameButtons() {
    if (!gameButtons && !remapping) return;
    gameButtons = null;
    remapping = false;
    tell();
}
export function setControllerRemapOpen(next: boolean) {
    if (remapping === next || (next && !gameButtons)) return;
    remapping = next;
    tell();
}
export {
    hapticsEnabled as controllerVibration,
    lookInverted as controllerInvertLook,
};
