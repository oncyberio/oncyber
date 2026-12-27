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
import {
    cleanControls,
    type ControlGroup,
} from "../../../games/runtime/src/controls";
import { padHardware } from "./padHardware";

/**
 * The page's own screens over a world, and the visitor's controller
 * choices. One screen at a time: the Oncyber menu (features/oncyber-menu)
 * or the Controller panel it leads to. The screen that changes buttons
 * stands over the menu, which is still there when it closes.
 */
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

/** The Oncyber menu's pages; "menu" is the one it opens on. */
export type OncyberMenuPage =
    | "menu"
    | "people"
    | "party"
    | "friends"
    | "controls"
    | "settings";
let menu: OncyberMenuPage | null = null;
/** Where the Controller panel was opened from: its way back leads there. */
export type ControllerPanelOrigin = "more" | "menu";
let open = false;
let from: ControllerPanelOrigin | null = null;

export function subscribeControllerSettings(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}
/**
 * The menu or the Controller panel is up. The page under it leaves the
 * controller alone meanwhile, as Home does.
 */
export const controllerPanelOpen = () => open || menu !== null;
/** The Controller panel itself. */
export const controllerPanelShown = () => open;
export const controllerPanelOrigin = () => (open ? from : null);
export function setControllerPanelOpen(
    next: boolean,
    origin?: ControllerPanelOrigin
) {
    if (open === next) return;
    open = next;
    from = (next && origin) || null;
    if (next) menu = null;
    tell();
}

export const oncyberMenuPage = () => menu;
export const oncyberMenuOpen = () => menu !== null;
/**
 * Opens the Oncyber menu, over whatever is on the page: a game, a space,
 * the lobby or Home. Opening an open one goes to that page of it.
 */
export function openOncyberMenu(page: OncyberMenuPage = "menu") {
    // The screen that changes buttons reads every one of them itself.
    if (menu === page || remapping) return;
    menu = page;
    open = false;
    tell();
}
export function closeOncyberMenu() {
    if (menu === null) return;
    menu = null;
    tell();
}
let hosts = 0;
/** This page draws the menu (ControllerHost), so a button for it works. */
export const oncyberMenuHosted = () => hosts > 0;
export function hostOncyberMenu() {
    hosts++;
    tell();
    return () => {
        hosts--;
        closeOncyberMenu();
        tell();
    };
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

/** The walking buttons, as they are now. */
export const controllerWorldButtons = () => worldButtons;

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

let gameControls: ControlGroup[] | null = null;
/** Everything the game on this page says a player can do, and with what. */
export const controllerGameControls = () => gameControls;
/** A game said it as it started. An older build never does. */
export function offerGameControls(value: unknown) {
    const next = cleanControls(value);
    if (!next) return;
    gameControls = next;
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
    if (!gameButtons && !gameControls && remapping !== "game") return;
    gameButtons = null;
    gameControls = null;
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
