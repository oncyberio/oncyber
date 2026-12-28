import { currentFamily, type DrawnButton, type PadFamily } from "./pad.ts";
import { padGlyph } from "./padGlyphs.ts";

/**
 * Hold to confirm, for a button that should not answer to a tap: leaving a
 * ride, giving up a match. Say it in game.json,
 *
 *     "leave": { "keyboard": ["KeyE"], "gamepad": "button-b", "hold": 1000 }
 *
 * and on a controller the action comes only after the button was down that
 * long without a break. The progress runs round the button's own border
 * wherever the SDK draws it. A key and a finger still act at once. See
 * docs/games/controllers.md.
 */

/** Long enough not to be a slip, short enough not to be a wait. */
export const HOLD_MS = 1000;

/** A length as declared, or 0 for a plain press. */
export function holdLength(value: unknown): number {
    if (value === true) return HOLD_MS;
    return typeof value === "number" && Number.isFinite(value) && value > 0
        ? Math.min(5000, Math.max(200, value))
        : 0;
}

export interface HoldState {
    /** 0..1, for the border. */
    progress: number;
    /** True on the one frame it completes. */
    done: boolean;
    /** Down and completed, until released. */
    held: boolean;
    /** True on the frame it was let go too early. */
    short: boolean;
}

/**
 * One button's hold, without a browser: call it each frame. It completes
 * once, and the button must come up before it can start again.
 */
export function createHold() {
    let since: number | null = null;
    let spent = false;
    let held = false;
    return {
        /** `blocked`: the press belongs to something else, such as a menu. */
        step(
            down: boolean,
            now: number,
            ms = HOLD_MS,
            blocked = false
        ): HoldState {
            const none = {
                progress: 0,
                done: false,
                held: false,
                short: false,
            };
            if (!down) {
                const short = since !== null && !spent;
                since = null;
                spent = held = false;
                return { ...none, short };
            }
            if (blocked && !held) {
                since = null;
                spent = true;
            }
            if (spent) return { ...none, progress: held ? 1 : 0, held };
            since ??= now;
            const progress = ms > 0 ? Math.min(1, (now - since) / ms) : 1;
            if (progress < 1) return { ...none, progress };
            spent = held = true;
            return { ...none, progress: 1, done: true, held };
        },
    };
}

// ------------------------------------------------------ what a game changes

const lengths = new Map<string, number>();

/**
 * Changes an action's hold while something lasts: `setHold("back", 0)`
 * where the button only closes a page and a tap should do, `setHold("back")`
 * for game.json's own again. Safe every frame.
 */
export function setHold(action: string, ms?: number | boolean) {
    if (ms === undefined) lengths.delete(action);
    else lengths.set(action, holdLength(ms));
}
/** The hold of an action now, in milliseconds; 0 answers to a tap. */
export function holdOf(
    action: string,
    binding?: { hold?: number | boolean }
): number {
    return lengths.get(action) ?? holdLength(binding?.hold);
}

// -------------------------------------------------------------- the picture

const escapeName = (name: string) =>
    name.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * `padGlyph` with a border that fills while `action` is held. The SDK's
 * hints and `data-control` buttons draw it on their own. Colour the border
 * with `.oncyber-hold { stroke: ... }`.
 */
export function holdGlyph(
    button: string,
    action: string,
    family: PadFamily = currentFamily(),
    drawn?: DrawnButton
): string {
    const svg = padGlyph(button, family, drawn);
    const width = Number(/viewBox="0 0 ([\d.]+)/.exec(svg)?.[1] ?? 24);
    const shape =
        width === 24
            ? '<circle cx="12" cy="12" r="10.6" transform="rotate(-90 12 12)"'
            : `<rect x="1.4" y="2.4" width="${
                  width - 2.8
              }" height="19.2" rx="7"`;
    return svg.replace(
        /<\/svg>$/,
        `${shape} class="oncyber-hold" data-hold="${escapeName(
            action
        )}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" stroke-width="2.6" stroke-linecap="butt"/></svg>`
    );
}

const shown = new Map<string, number>();

/** Draws the progress round every picture of the action's button. */
export function drawHold(action: string, progress: number) {
    if ((shown.get(action) ?? 0) === progress) return;
    shown.set(action, progress);
    if (typeof document === "undefined") return;
    for (const ring of document.querySelectorAll<SVGElement>(
        ".oncyber-hold[data-hold]"
    )) {
        if (ring.getAttribute("data-hold") !== action) continue;
        // Fills with the hand, and runs back when it lets go.
        ring.style.transition = progress
            ? "none"
            : "stroke-dashoffset 160ms ease-out";
        ring.style.strokeDashoffset = String(1 - progress);
        ring.ownerSVGElement?.toggleAttribute("data-holding", progress > 0);
    }
}
