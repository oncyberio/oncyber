import {
    activePad,
    readPadState,
    type PadButtonName,
    type PadReading,
} from "./pad.ts";
import { rumble } from "./rumble.ts";

/**
 * Menus by controller: the d-pad or left stick moves focus to the nearest
 * control in that direction, A presses it, B goes back. Works on any
 * plain HTML (buttons, links, inputs, anything focusable), so a menu
 * built for the mouse needs nothing more. The Oncyber page uses the same
 * navigator for its own panels. See docs/games/controllers.md.
 */

export type Direction = "up" | "down" | "left" | "right";
export interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

/**
 * The box to move to from `from`, in `direction`, or -1. The nearest box
 * whose centre lies that way wins; being off to the side counts double,
 * so a straight line beats a closer diagonal.
 */
export function nextBox(
    from: Box,
    boxes: readonly Box[],
    direction: Direction
): number {
    const cx = from.left + from.width / 2,
        cy = from.top + from.height / 2;
    let best = -1,
        bestScore = Infinity;
    boxes.forEach((box, index) => {
        if (box === from) return;
        const x = box.left + box.width / 2,
            y = box.top + box.height / 2;
        const dx = x - cx,
            dy = y - cy;
        let main: number, side: number;
        if (direction === "left" || direction === "right") {
            main = direction === "right" ? dx : -dx;
            side = Math.abs(dy);
            // Same row: overlapping vertically.
            if (
                box.top < from.top + from.height &&
                box.top + box.height > from.top
            )
                side = 0;
        } else {
            main = direction === "down" ? dy : -dy;
            side = Math.abs(dx);
            if (
                box.left < from.left + from.width &&
                box.left + box.width > from.left
            )
                side = 0;
        }
        if (main <= 1) return;
        const score = main + side * 2;
        if (score < bestScore) {
            bestScore = score;
            best = index;
        }
    });
    return best;
}

/** Held direction repeats after this long, then at REPEAT_MS. */
export const REPEAT_DELAY_MS = 380;
export const REPEAT_MS = 110;

/**
 * Which direction the pad asks for this frame, with key-repeat timing.
 * Pure: give it the reading, the time and its own state object.
 */
export function padDirection(
    reading: PadReading,
    now: number,
    state: { held?: Direction | null; since?: number; last?: number },
    useStick = true
): Direction | null {
    const b = reading.buttons;
    const stick = reading.left;
    let held: Direction | null = b["dpad-up"].pressed
        ? "up"
        : b["dpad-down"].pressed
        ? "down"
        : b["dpad-left"].pressed
        ? "left"
        : b["dpad-right"].pressed
        ? "right"
        : null;
    if (!held && useStick && Math.hypot(stick.x, stick.y) > 0.5)
        held =
            Math.abs(stick.x) > Math.abs(stick.y)
                ? stick.x > 0
                    ? "right"
                    : "left"
                : stick.y > 0
                ? "up"
                : "down";
    if (held !== state.held) {
        state.held = held;
        state.since = state.last = now;
        return held;
    }
    if (
        held &&
        now - (state.since ?? now) >= REPEAT_DELAY_MS &&
        now - (state.last ?? now) >= REPEAT_MS
    ) {
        state.last = now;
        return held;
    }
    return null;
}

const FOCUSABLE = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled]):not([type=hidden])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
    "[role=button]",
    "[role=menuitem]",
    "[role=menuitemradio]",
    "[role=option]",
    "[role=tab]",
    "[role=switch]",
].join(",");

/** The controls in `root` a visitor can reach, in page order. */
export function focusables(root: ParentNode): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => {
            if (element.closest("[inert],[aria-hidden='true'],[data-pad-skip]"))
                return false;
            if ((element as HTMLButtonElement).disabled) return false;
            const rect = element.getBoundingClientRect();
            if (!(rect.width > 0 && rect.height > 0)) return false;
            const style = getComputedStyle(element);
            return (
                style.visibility !== "hidden" && style.pointerEvents !== "none"
            );
        }
    );
}

export interface PadNavigatorOptions {
    /**
     * Whose controller this reads: a member playing beside the visitor
     * (players.ts). For a menu two people share, make one for each.
     */
    player?: string;
    /** Where focus may move: a menu, a panel, the page. Null pauses. */
    scope(): ParentNode | null;
    /** B. Default: Escape on the focused element, which closes most menus. */
    onBack?(): void;
    /** Nothing further that way: a page can leave the panel. */
    onEdge?(direction: Direction): void;
    /** A direction while `scope()` is null: a page's own way to move. */
    onDirection?(direction: Direction): void;
    /** False while the left stick walks: only the d-pad moves focus. */
    stick?(): boolean;
    /** Pressed with A; default clicks the focused control. */
    onPress?(element: HTMLElement): void;
    /** Each pad button that went down this frame and wasn't used for menus. */
    onButton?(name: PadButtonName, reading: PadReading): void;
    /** Haptics for moves and presses. Default on. */
    haptics?: boolean;
    /** False while something else (walking in 3D) owns the pad. */
    enabled?(): boolean;
}

function pressEscape(target: Element | null) {
    const init = {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
    };
    (target ?? document.body).dispatchEvent(new KeyboardEvent("keydown", init));
    (target ?? document.body).dispatchEvent(new KeyboardEvent("keyup", init));
}

let menuAt = -Infinity;
/** True while a menu here is being used by pad: the d-pad is its. */
export const padMenuActive = (now = performance.now()) => now - menuAt < 120;

/** Moves focus one step; returns the newly focused element or null. */
export function moveFocus(
    scope: ParentNode,
    direction: Direction
): HTMLElement | null {
    const items = focusables(scope);
    if (!items.length) return null;
    const current = document.activeElement as HTMLElement | null;
    const index = current ? items.indexOf(current) : -1;
    if (index < 0) {
        // A menu's own choice first, then its first control.
        items[0].focus({ preventScroll: false });
        return items[0];
    }
    // Sliders take left and right themselves.
    if (
        current instanceof HTMLInputElement &&
        current.type === "range" &&
        (direction === "left" || direction === "right")
    ) {
        if (direction === "right") current.stepUp();
        else current.stepDown();
        current.dispatchEvent(new Event("input", { bubbles: true }));
        current.dispatchEvent(new Event("change", { bubbles: true }));
        return current;
    }
    // A tall piece beside a list leads to the list's first item, not to the
    // one that happens to be level with its middle.
    const leads =
        !!current?.matches?.("[data-pad-lead]") &&
        (direction === "right" || direction === "down") &&
        index + 1 < items.length;
    const boxes = items.map((item) => item.getBoundingClientRect());
    const next = leads ? index + 1 : nextBox(boxes[index], boxes, direction);
    if (next < 0) return null;
    items[next].focus();
    items[next].scrollIntoView?.({ block: "nearest", inline: "nearest" });
    return items[next];
}

/**
 * Runs menu navigation by pad until `dispose()`. Reads the pad once a
 * frame on its own; a game may call readPad elsewhere at the same time.
 */
export function createPadNavigator(options: PadNavigatorOptions) {
    let frame = 0,
        alive = true,
        previous: PadReading | undefined;
    const repeat: { held?: Direction | null; since?: number; last?: number } =
        {};
    const { player } = options;
    const feel = options.haptics !== false;
    const tick = (now: number) => {
        if (!alive) return;
        frame = requestAnimationFrame(tick);
        const pad = activePad(player);
        if (!pad) {
            previous = undefined;
            return;
        }
        const reading = readPadState(pad, previous);
        previous = reading;
        const scope = options.enabled?.() === false ? null : options.scope();
        const direction =
            scope || options.onDirection
                ? padDirection(
                      reading,
                      now,
                      repeat,
                      options.stick?.() !== false
                  )
                : ((repeat.held = null), null);
        if (scope) {
            menuAt = now;
            if (direction) {
                const moved = moveFocus(scope, direction);
                if (feel && moved) void rumble("tap", { player });
                if (!moved) options.onEdge?.(direction);
            }
            if (reading.buttons["button-a"].down) {
                const element = document.activeElement as HTMLElement | null;
                if (element && element !== document.body) {
                    if (feel) void rumble("select", { player });
                    if (options.onPress) options.onPress(element);
                    else element.click();
                } else {
                    const first = focusables(scope)[0];
                    first?.focus();
                    if (feel && first) void rumble("tap", { player });
                }
            }
            if (reading.buttons["button-b"].down) {
                if (feel) void rumble("back", { player });
                if (options.onBack) options.onBack();
                else pressEscape(document.activeElement);
            }
        } else if (direction) options.onDirection?.(direction);
        if (options.onButton)
            for (const [name, button] of Object.entries(reading.buttons))
                if (
                    button.down &&
                    !(
                        scope &&
                        (name === "button-a" ||
                            name === "button-b" ||
                            name.startsWith("dpad-"))
                    )
                )
                    options.onButton(name as PadButtonName, reading);
    };
    if (typeof requestAnimationFrame === "function")
        frame = requestAnimationFrame(tick);
    return {
        dispose() {
            alive = false;
            cancelAnimationFrame(frame);
        },
    };
}

/**
 * A game's own menu by pad: focus moves among the controls in `root`.
 * Returns `dispose()`.
 */
export function bindPadMenu(
    root: HTMLElement,
    options: Omit<PadNavigatorOptions, "scope"> & { active?(): boolean } = {}
) {
    return createPadNavigator({
        ...options,
        scope: () =>
            root.isConnected && options.active?.() !== false ? root : null,
    });
}
