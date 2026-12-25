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
    /**
     * Shakes from `from` on, `hz` times a second: an engine, a drill. It
     * stops by itself after `ms` (default 2000, at most 5000): call again
     * to keep it going. The page cuts any shake that runs 6 s without a
     * break, so a forgotten one never stays on.
     */
    | {
          kind: "shake";
          from?: number;
          strength?: number;
          hz?: number;
          ms?: number;
      };
export interface PadEffects {
    left?: TriggerFeel;
    right?: TriggerFeel;
    /** The light bar, "#rrggbb". */
    light?: string;
}

/** How long a trigger shake lasts when not renewed. */
export const SHAKE_MS = 2000;
export const SHAKE_MIN_MS = 50;
export const SHAKE_MAX_MS = 5000;
/** A shake running this long without a break is cut by the page. */
export const SHAKE_LONGEST_MS = 6000;
/** And may start again after a break this long. */
export const SHAKE_BREAK_MS = 1000;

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
                ms: Math.round(
                    SHAKE_MIN_MS +
                        unit(
                            (Number(value.ms ?? SHAKE_MS) - SHAKE_MIN_MS) /
                                (SHAKE_MAX_MS - SHAKE_MIN_MS),
                            0
                        ) *
                            (SHAKE_MAX_MS - SHAKE_MIN_MS)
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

const shakeMs = (effects: PadEffects) =>
    Math.max(
        effects.left?.kind === "shake" ? effects.left.ms ?? SHAKE_MS : 0,
        effects.right?.kind === "shake" ? effects.right.ms ?? SHAKE_MS : 0
    );

let last = "";
let sentAt = 0;
/**
 * Sets the trigger feel and light until the next call; a shake ends by
 * itself after its `ms`. Safe to call every frame: only a change is sent,
 * and a shake is renewed while it is still asked for.
 */
export function padEffects(effects: PadEffects, win: Window = window) {
    const clean = readPadEffects(effects);
    const text = JSON.stringify(clean);
    if (win.parent === win) return;
    const at = Date.now();
    const shake = shakeMs(clean);
    if (text === last && !(shake && at - sentAt >= shake / 2)) return;
    last = text;
    sentAt = at;
    win.parent.postMessage(
        { type: `${GAME_MESSAGE_PREFIX}pad-effects`, ...clean },
        "*"
    );
}

/** Each trigger's shake: when it started without a break, when it ends. */
export type ShakeLease = Partial<
    Record<"left" | "right", { since: number; endsAt: number }>
>;

/**
 * The page's side of a shake (pure; the page owns the timers). A shake
 * ends at `endsAt`; one asked for again and again without a break of
 * `SHAKE_BREAK_MS` is cut after `SHAKE_LONGEST_MS`, and stays off while
 * the asking goes on. Returns the effects to send and the new lease.
 */
export function leaseTriggers(
    lease: ShakeLease,
    effects: PadEffects,
    now: number
): { lease: ShakeLease; effects: PadEffects } {
    const next: ShakeLease = { ...lease };
    const out: PadEffects = { ...effects };
    for (const side of ["left", "right"] as const) {
        const feel = effects[side];
        if (!feel) continue;
        if (feel.kind !== "shake") {
            delete next[side];
            continue;
        }
        const was = lease[side];
        const since =
            was && now - was.endsAt <= SHAKE_BREAK_MS ? was.since : now;
        const left = since + SHAKE_LONGEST_MS - now;
        if (left < SHAKE_MIN_MS) {
            out[side] = { kind: "off" };
            next[side] = { since, endsAt: now };
            continue;
        }
        next[side] = {
            since,
            endsAt: now + Math.min(feel.ms ?? SHAKE_MS, left),
        };
    }
    return { lease: next, effects: out };
}
