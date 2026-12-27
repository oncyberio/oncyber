import { connectedPads } from "../../../games/runtime/src/pad";
import { focusables, type Direction } from "../../../games/runtime/src/padMenu";
import { rumble } from "../../../games/runtime/src/rumble";
import {
    closeOncyberMenu,
    controllerPanelShown,
    controllerRemapOpen,
    oncyberMenuOpen,
    openOncyberMenu,
    setControllerPanelOpen,
    setControllerRemapOpen,
} from "./controllerStore";

/**
 * What a controller does on an Oncyber page. One rule everywhere:
 * - A panel is open: the d-pad or left stick moves in it, A presses, B closes.
 * - In a 3D world: the sticks walk and look; the d-pad steps onto the dock.
 * - On the landing: the d-pad or stick moves between worlds, A opens one.
 * - Start opens the Oncyber menu, everywhere, and closes it.
 */

const OVERLAYS =
    'dialog[open],[aria-modal="true"],[role="dialog"],[role="menu"],[role="listbox"],[data-controller-panel],#lobby-more,#native-more-options,#game-more-options,[data-native-utility-panel]';
/** What stands over a world (features/content-host/WorldControls.tsx). */
const DOCK = ".experience-dock";
const CHAT_PIECE = "[data-chat-piece]";
const PEOPLE = "[data-people-on-screen]";
export const WORLD_CHAT = '.lobby-chat[data-chat-place="world"]';
const OVER_WORLD = [DOCK, CHAT_PIECE, PEOPLE, WORLD_CHAT].join();
export type ChatPadAction = Direction | "focus" | "press" | "back";

export function shown(
    element: Element | null | undefined
): element is HTMLElement {
    if (!element || element.closest('[inert],[aria-hidden="true"]'))
        return false;
    const rect = element.getBoundingClientRect();
    return (
        rect.width > 0 &&
        rect.height > 0 &&
        getComputedStyle(element).visibility !== "hidden"
    );
}

/** An element nothing of the page's can be drawn in: a frame, a canvas. */
export const drawsAlone = (element: Element | null | undefined) =>
    !!element?.matches("iframe,canvas,video");

/**
 * Past the end of a menu that says `data-pad-wrap`, on to its other end: up
 * from the first word is the start of the last row, down from there the top.
 */
export function wrapFocus(panel: HTMLElement | null, direction: Direction) {
    if (!panel?.matches("[data-pad-wrap]")) return false;
    const items = focusables(panel);
    const top = (one: HTMLElement) => one.getBoundingClientRect().top;
    const last = Math.max(...items.map(top));
    const to =
        direction === "down"
            ? items[0]
            : direction === "up"
            ? items.find((one) => last - top(one) < 8)
            : null;
    to?.focus();
    return !!to;
}

/** The panel on top: the one holding focus, else the last one on the page. */
export function openOverlay(doc: Document = document): HTMLElement | null {
    const open = Array.from(doc.querySelectorAll(OVERLAYS)).filter(shown);
    const modal = open.filter((one) =>
        one.matches('dialog[open],[aria-modal="true"]')
    );
    const from = modal.length ? modal : open;
    const focused = from.filter((one) => one.contains(doc.activeElement));
    return focused[focused.length - 1] ?? from[from.length - 1] ?? null;
}

export function focusedDock(doc: Document = document): HTMLElement | null {
    // Keep the game paused when focus moves from the dock into chat.
    const dock = doc.activeElement?.closest<HTMLElement>(OVER_WORLD);
    return dock && shown(dock) ? dock : null;
}

/**
 * Whether this document is the one in the visitor's hands. The lobby stays
 * loaded under the world it opened, and that world loads under the lobby:
 * only the one on top listens.
 */
export function padInFront(win: Window = window): boolean {
    if (win.document.visibilityState === "hidden") return false;
    try {
        if (win.frameElement?.closest('[aria-hidden="true"]')) return false;
    } catch {
        return false; // another site's frame: its page has the pad
    }
    // The screen that changes a game's buttons reads every one itself.
    return !win.document.querySelector(
        "[data-pad-frame='on'],[data-pad-remap]"
    );
}

// The console and the Local players sidebar move through their controls
// themselves.
// The parked Home behind the lobby removes this marker.
export const consoleInput = (doc: Document = document) =>
    doc.querySelector("[data-console-input],[data-player-setup]");

export function ownsPad(win: Window = window): boolean {
    return padInFront(win) && !consoleInput(win.document);
}

interface World {
    /** B with nothing open. True when it did something. */
    back?: () => boolean;
    /** A game reads the pad itself: the page keeps only Start. */
    game?: boolean;
    /** A framed gallery draws its chat inside the frame and the dock outside. */
    chat?: (action: ChatPadAction) => boolean;
}
const worlds: World[] = [];
/** A 3D world on this page takes the sticks and buttons. */
export function claimPad(world: World = {}) {
    worlds.push(world);
    return () => {
        const index = worlds.indexOf(world);
        if (index >= 0) worlds.splice(index, 1);
    };
}
const SPACE: World = {};
let walkedAt = -Infinity;
/** A space's own walking controls ran this frame, whatever its interface shows. */
export function noteWalking(now = performance.now()) {
    walkedAt = now;
}
export const padWorld = (): World | undefined =>
    worlds[worlds.length - 1] ??
    (performance.now() - walkedAt < 1000 ? SPACE : undefined);

/**
 * In a world's own frame, what the page around it leaves to the world: only
 * the page sees its panels and its dock (features/oncyber-menu/worldMenu.ts).
 */
let around = { walks: true, jumps: true };
export function setPadAround(next: { walks: boolean; jumps: boolean }) {
    around = next;
}
/** True when the sticks and buttons move the visitor, not a menu. */
export function padWalks(): boolean {
    if (typeof document === "undefined") return false;
    return around.walks && ownsPad() && !openOverlay();
}
/** True when A jumps: nothing on the page is waiting to be pressed. */
export function padJumps(): boolean {
    return around.jumps && padWalks() && !focusedDock();
}

function clickFirst(selectors: string[], doc: Document) {
    for (const selector of selectors)
        for (const element of Array.from(doc.querySelectorAll(selector)))
            if (shown(element) && !(element as HTMLButtonElement).disabled) {
                (element as HTMLElement).focus();
                (element as HTMLElement).click();
                return true;
            }
    return false;
}

/** Start (Options, Menu) is down on any controller. */
export const startDown = () =>
    connectedPads().some((pad) => pad.buttons[9]?.pressed);

let startedAt = -Infinity;
let byStart = false;
/**
 * A menu opened with Start was opened from the world, so closing it goes back
 * there: the bottom bar, which a menu hands the focus to, lets it go.
 */
export function backToWorld(doc: Document = document) {
    if (byStart && focusedDock(doc)) (doc.activeElement as HTMLElement).blur();
}
/** A dialog that wants its own answer first: a payment, signing in. */
const asking = (doc: Document) =>
    Array.from(doc.querySelectorAll('dialog[open],[aria-modal="true"]')).some(
        shown
    );
/** The Oncyber menu, or out of whichever of the page's screens is up. */
function toggleMenu(doc: Document) {
    if (controllerRemapOpen()) {
        setControllerRemapOpen(false);
        // Start goes back to the world, also from under this screen.
        return closeOncyberMenu();
    }
    if (controllerPanelShown()) return setControllerPanelOpen(false);
    if (oncyberMenuOpen()) {
        // The account or the friends can stand over it: those go first.
        const top = openOverlay(doc);
        if (top && !top.matches(START_SCREEN)) return padBack(doc);
        return closeOncyberMenu();
    }
    if (!asking(doc)) openOncyberMenu();
}
/** Start, from the page's own reading or handed over by a game's frame. */
export function pressStart(doc: Document = document, now = performance.now()) {
    // The page and the game's frame may both have seen the same press.
    if (now - startedAt < 300) return;
    startedAt = now;
    void rumble("select");
    byStart = !focusedDock(doc);
    toggleMenu(doc);
}
/** The menu's key does on a keyboard what Start does on a controller. */
export function pressMenuKey(doc: Document = document) {
    byStart = false;
    toggleMenu(doc);
}
/**
 * The menu, asked for from inside a frame: Start or its key, pressed in a
 * game or a framed world. A frame can say anything, so it may open the menu
 * but never close it on the visitor.
 */
export function askForMenu(
    doc: Document = document,
    now = performance.now(),
    page?: "party" | "friends"
) {
    if (oncyberMenuOpen() || controllerPanelShown()) return;
    // Start again, just as this page's own reading of it closed the menu.
    if (now - startedAt < 300) return;
    if (page) {
        if (controllerRemapOpen() || asking(doc)) return;
        byStart = false;
        return openOncyberMenu(page);
    }
    if (startDown()) pressStart(doc, now);
    else pressMenuKey(doc);
}
const START_SCREEN = "[data-oncyber-menu]";
/** The Oncyber menu, while nothing stands over it. */
export function startScreen(doc: Document = document): HTMLElement | null {
    const top = openOverlay(doc);
    return top?.matches(START_SCREEN) ? top : null;
}
/** Presses the open menu's row that this button is for. */
export const pressMenuRow = (button: string, doc: Document = document) =>
    clickFirst([`[data-oncyber-menu] [data-menu-pad="${button}"]`], doc);

interface Tool {
    id: string;
    disabled?: boolean;
    concealed?: boolean;
    onClick(): void;
}
let toolsHere: () => readonly Tool[] = () => [];
/** Everything this place can do (features/oncyber-menu/menuPlace.ts). */
export const readTools = (read: typeof toolsHere) => {
    toolsHere = read;
};
/**
 * Does what a place's button does: with the button where it is on the
 * screen, without it where that is only in the menu.
 */
export function pressDock(id: string, doc: Document = document) {
    if (clickFirst([`[data-dock-action="${id}"]`], doc)) return true;
    const tool = toolsHere().find((one) => one.id === id);
    if (!tool || tool.disabled || tool.concealed) return false;
    tool.onClick();
    return true;
}

const reachable = (part: string, doc: Document) =>
    Array.from(doc.querySelectorAll(part)).filter(shown).flatMap(focusables);

/** Onto the menu's button, from the world. */
export function focusDock(doc: Document = document) {
    const button = reachable(DOCK, doc)[0] ?? reachable(CHAT_PIECE, doc)[0];
    if (!button) return false;
    byStart = false;
    button.focus();
    return true;
}

/** What stands beside each of them, by the direction it lies in. */
const BESIDE: [string, Partial<Record<Direction, string>>][] = [
    [DOCK, { left: CHAT_PIECE, right: PEOPLE }],
    [CHAT_PIECE, { right: DOCK, up: WORLD_CHAT }],
    [WORLD_CHAT, { right: DOCK, down: CHAT_PIECE }],
    [PEOPLE, { left: DOCK, down: DOCK }],
];
/** From the end of one part over the world on to the next. */
export function crossDock(direction: Direction, doc: Document = document) {
    const from = focusedDock(doc);
    const to =
        from && BESIDE.find(([part]) => from.matches(part))?.[1][direction];
    if (!to) return false;
    const items = reachable(to, doc);
    const next =
        items[
            direction === "left" || direction === "up" ? items.length - 1 : 0
        ];
    // A question above the chat's button, in a world that draws it itself.
    if (!next) return to === WORLD_CHAT && !!padWorld()?.chat?.("focus");
    next.focus();
    return true;
}

const KEYS: Record<Direction, string> = {
    up: "ArrowUp",
    down: "ArrowDown",
    left: "ArrowLeft",
    right: "ArrowRight",
};
/**
 * A key press the page already answers, so a pad does the same. False when
 * something on the page took it (`preventDefault`).
 */
export function pressKey(key: string, doc: Document = document) {
    const target = doc.activeElement ?? doc.body;
    const [free] = ["keydown", "keyup"].map((type) =>
        target.dispatchEvent(
            new KeyboardEvent(type, {
                key,
                code: key,
                bubbles: true,
                cancelable: true,
            })
        )
    );
    return free;
}

/** A step on a screen that answers the arrow keys. True when it led on. */
export function pressArrow(direction: Direction, doc: Document = document) {
    const at = doc.activeElement;
    pressKey(KEYS[direction], doc);
    return doc.activeElement !== at;
}

let byPad = false;
/**
 * True while the page presses something because a button went down on the
 * controller it reads itself. The browser calls such a press a script's
 * (`isTrusted` is false), so a control only a visitor may press, like a
 * priced one, asks this as well. No frame or message can set it.
 */
export const pressedByPad = () => byPad;
function forPad<T>(press: () => T): T {
    byPad = true;
    try {
        return press();
    } finally {
        byPad = false;
    }
}

/**
 * How long a checkout's main button has to have stood there, with no press in
 * that time, before a press counts. One press pays then, and never one meant
 * for the world or for the step before.
 */
const SETTLE_MS = 350;
let main: { button: HTMLElement; says: string; since: number } | undefined;
function mainAction(panel: HTMLElement, now: number) {
    const button = panel.querySelector<HTMLElement>(
        "[data-main-action]:not([disabled])"
    );
    const says = button?.textContent;
    if (!button) main = undefined;
    else if (main?.button !== button || main.says !== says)
        main = { button, says, since: now };
    return main;
}
const CONTROL = ["a", "button", "input", "select", "textarea", "[tabindex='0']"]
    .map((one) => one + ":not([disabled])")
    .join();
/**
 * Asked on every frame a controller has a panel open. A checkout starts with
 * the focus on its title, which a controller can't press: its main button is
 * chosen instead, unless the visitor is on another control.
 */
export function chooseMainAction(
    panel: HTMLElement,
    now = performance.now()
): void {
    const button = mainAction(panel, now)?.button;
    const at = panel.ownerDocument.activeElement;
    if (!button || at === button) return;
    if (at !== panel && panel.contains(at) && at.matches(CONTROL)) return;
    if (focusables(panel).includes(button))
        button.focus({ preventScroll: true });
}

/** A on what has the focus. */
export function padPress(element: HTMLElement, now = performance.now()) {
    const panel = openOverlay(element.ownerDocument);
    if (panel?.querySelector("[data-main-action]")) {
        const action = mainAction(panel, now);
        const chosen = focusables(panel).includes(element);
        if (!chosen) chooseMainAction(panel, now);
        if (
            !chosen ||
            (element === action?.button && now - action.since < SETTLE_MS)
        ) {
            if (action) action.since = now;
            return;
        }
    }
    forPad(() => element.click());
}

const isModal = (dialog: HTMLDialogElement) => {
    try {
        return dialog.matches(":modal");
    } catch {
        return dialog.open; // a browser from before `:modal`
    }
};
/**
 * B on an open panel: Escape. A browser also closes a dialog on its own
 * Escape, which a made-up key press isn't, so that part is done here.
 */
export function padBack(doc: Document = document) {
    const panel = openOverlay(doc);
    if (!panel || !forPad(() => pressKey("Escape", doc))) return;
    const dialog = panel.closest<HTMLDialogElement>("dialog[open]");
    if (
        dialog &&
        isModal(dialog) &&
        dialog.dispatchEvent(new Event("cancel", { cancelable: true }))
    )
        dialog.close();
}
const selectedCard = (doc: Document) =>
    doc
        .querySelector("[data-card-id][aria-current]")
        ?.getAttribute("data-card-id");
/** The landing's grid, moved as the arrow keys move it. */
export const landingGrid = (doc: Document = document) =>
    Array.from(doc.querySelectorAll("[data-card-id]")).some(shown);
export function moveOnGrid(direction: Direction, doc: Document = document) {
    const before = selectedCard(doc);
    pressKey(KEYS[direction], doc);
    if (selectedCard(doc) !== before) return true;
    // Past the top row is the header; past the bottom one, the footer.
    const edge =
        direction === "up"
            ? ["header button, header a"]
            : direction === "down"
            ? ["[data-landing-footer] :is(button, a)"]
            : [];
    for (const selector of edge) {
        const control = Array.from(
            doc.querySelectorAll<HTMLElement>(selector)
        ).find((one) => shown(one) && !(one as HTMLButtonElement).disabled);
        if (!control) continue;
        control.focus();
        return true;
    }
    return false;
}
