import {
    hapticsEnabled,
    setHapticsEnabled,
} from "../../../games/runtime/src/rumble";
import { lookInverted, setLookInverted } from "../../../games/runtime/src/pad";
import {
    cleanLayout,
    cleanMap,
    padButtonNow,
    padMap,
    type PadLayout,
    type PadMap,
} from "../../../games/runtime/src/padLayout";
import {
    padLayoutKey,
    storedLayout,
    storeLayout,
} from "../../../games/runtime/src/padLink";
import { padHardware } from "./padHardware";

/** The Controller panel's state: whether it is open, and the visitor's choice. */
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
let open = false;
let fromMore = false;

export function subscribeControllerSettings(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}
export const controllerPanelOpen = () => open;
export const controllerFromMore = () => open && fromMore;
export function setControllerPanelOpen(next: boolean, origin?: "more") {
    if (open === next) return;
    open = next;
    fromMore = next && origin === "more";
    tell();
}
export function setControllerVibration(on: boolean) {
    setHapticsEnabled(on);
    if (!on) void padHardware.reset();
    tell();
}
const INVERT_KEY = "oncyber:look-inverted";
/** Read once the page is up: the server knows no choice. */
let restored = false;
export function restoreControllerSettings() {
    try {
        setLookInverted(localStorage.getItem(INVERT_KEY) === "on");
    } catch {
        // Private browsing: the usual way round.
    }
    readWorldButtons();
    // The lobby and the space open over it are two documents.
    if (!restored)
        window.addEventListener("storage", (event) => {
            if (event.key !== padLayoutKey(worldButtons.game)) return;
            readWorldButtons();
            tell();
        });
    restored = true;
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

export interface GameButtons {
    /** Under the title of the screen that changes them. */
    name?: string;
    game: string;
    map: PadMap;
    layout: PadLayout;
}
/** The game on this page whose buttons the visitor can change. */
let gameButtons: GameButtons | null = null;
/** Which screen is open, if any. */
let remapping: "game" | "world" | null = null;
export const controllerGameButtons = () => gameButtons;
export const controllerRemapOpen = () => remapping !== null;

/**
 * What the buttons do where a visitor walks: the lobby and every space
 * share one layout. The d-pad and Start are the page's own, and never move.
 */
const WORLD_MAP = padMap({
    jump: { gamepad: "button-a", label: "Jump" },
    run: { gamepad: ["right-trigger", "left-stick-press"], label: "Run" },
    emotes: { gamepad: "button-y", label: "Emotes" },
    search: { gamepad: "button-select", label: "Search worlds" },
    walk: { gamepad: ["left-stick-x", "left-stick-y"], label: "Walk" },
    look: { gamepad: ["right-stick-x", "right-stick-y"], label: "Look" },
    back: { gamepad: "button-b", label: "Back", fixed: true },
});
for (const group of WORLD_MAP.groups)
    group.free = group.free.filter((name) => !name.startsWith("dpad-"));
let worldButtons: GameButtons = {
    name: "In the lobby and in spaces",
    game: "oncyber-world",
    map: WORLD_MAP,
    layout: {},
};
function readWorldButtons() {
    const { game, map } = worldButtons;
    worldButtons = { ...worldButtons, layout: storedLayout(game, map) };
}
/** Where one of the walking buttons is now. */
export const worldButton = (name: string) =>
    padButtonNow(name, "", worldButtons.layout);

/** What the open screen changes. */
export const remappedButtons = () =>
    remapping === "world" ? worldButtons : remapping ? gameButtons : null;
export function setRemappedButtons(layout: unknown) {
    if (remapping !== "world") return setGameButtons(layout);
    const { game, map } = worldButtons;
    const next = cleanLayout(layout, map);
    storeLayout(game, next);
    worldButtons = { ...worldButtons, layout: next };
    tell();
}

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
    if (!gameButtons && remapping !== "game") return;
    gameButtons = null;
    if (remapping === "game") remapping = null;
    tell();
}
export function setControllerRemapOpen(
    next: boolean,
    of: "game" | "world" = "game"
) {
    if (controllerRemapOpen() === next) return;
    if (next && of === "game" && !gameButtons) return;
    remapping = next ? of : null;
    // It takes the panel's place: the way out of it leads back to the world.
    if (next) open = false;
    tell();
}
export {
    hapticsEnabled as controllerVibration,
    lookInverted as controllerInvertLook,
};
