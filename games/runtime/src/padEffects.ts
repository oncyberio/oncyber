import { GAME_MESSAGE_PREFIX } from "./contract.ts";

/**
 * PlayStation 5 extras: triggers that push back and the light bar. The
 * browser gives these only to the page (WebHID), and only after the
 * visitor connects the pad once in the page's Controller panel, so a game
 * asks and never depends on them: on any other pad nothing happens. Rumble
 * needs none of this (rumble.ts). See docs/games/controllers.md.
 */

/** Positions and strengths are 0..1; a position is how far the trigger is pulled. */
export type TriggerFeel =
    /** Loose, as normal. */
    | { kind: "off" }
    /** Steady push back from `from` on: a brake, a heavy door. */
    | { kind: "resist"; from?: number; strength?: number }
    /** Tight, then gives way between `from` and `to`: a shot, a click. */
    | { kind: "click"; from?: number; to?: number; strength?: number }
    /** Shakes from `from` on, `hz` times a second: an engine, a drill. */
    | { kind: "shake"; from?: number; strength?: number; hz?: number };
export interface PadEffects {
    left?: TriggerFeel;
    right?: TriggerFeel;
    /** The light bar, "#rrggbb". */
    light?: string;
}

const unit = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value)
        ? Math.max(0, Math.min(1, value))
        : fallback;

function readFeel(value: any): TriggerFeel | undefined {
    if (!value || typeof value !== "object") return undefined;
    switch (value.kind) {
        case "off":
            return { kind: "off" };
        case "resist":
            return {
                kind: "resist",
                from: unit(value.from, 0.2),
                strength: unit(value.strength, 0.5),
            };
        case "click": {
            const from = unit(value.from, 0.3);
            return {
                kind: "click",
                from,
                to: Math.max(from, unit(value.to, 0.6)),
                strength: unit(value.strength, 0.7),
            };
        }
        case "shake":
            return {
                kind: "shake",
                from: unit(value.from, 0.1),
                strength: unit(value.strength, 0.4),
                hz: Math.round(
                    1 + unit(Number(value.hz ?? 30) / 255, 0.1) * 254
                ),
            };
        default:
            return undefined;
    }
}

/** What a message may ask for, made safe. */
export function readPadEffects(value: unknown): PadEffects {
    const source = (value ?? {}) as Record<string, unknown>;
    const left = readFeel(source.left),
        right = readFeel(source.right);
    return {
        ...(left ? { left } : {}),
        ...(right ? { right } : {}),
        ...(typeof source.light === "string" &&
        /^#[0-9a-f]{6}$/i.test(source.light)
            ? { light: source.light }
            : {}),
    };
}

let last = "";
/**
 * Sets the trigger feel and light until the next call. Safe to call every
 * frame: only a change is sent. Leave out what should stay as it is.
 */
export function padEffects(effects: PadEffects, win: Window = window) {
    const clean = readPadEffects(effects);
    const text = JSON.stringify(clean);
    if (text === last || win.parent === win) return;
    last = text;
    win.parent.postMessage(
        { type: `${GAME_MESSAGE_PREFIX}pad-effects`, ...clean },
        "*"
    );
}
