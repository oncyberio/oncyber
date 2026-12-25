import { activePad, type RawPad } from "./pad.ts";
import { padPlayers } from "./players.ts";

/**
 * Rumble: controller vibration for games and for the Oncyber page. One
 * call, safe everywhere: with no pad, no support, the visitor's
 * "Controller vibration" setting off, paused input or a hidden tab it does
 * nothing and never throws. See docs/games/controllers.md.
 *
 * Browsers: Chrome and Edge play `dual-rumble` on PlayStation and Xbox
 * pads and `trigger-rumble` on Xbox pads that have trigger motors; Safari
 * on Mac plays `dual-rumble`; Firefox and iPhone play nothing.
 */

export interface RumbleEffect {
    /** The small, fast motor (right side), 0..1. */
    weak?: number;
    /** The large, slow motor (left side), 0..1. */
    strong?: number;
    /** Length in milliseconds, 1..5000. */
    ms?: number;
    /** Trigger motors, 0..1, where the pad has them. */
    leftTrigger?: number;
    rightTrigger?: number;
}
export interface RumbleStep extends RumbleEffect {
    /** Start, in milliseconds from the start of the pattern. */
    at: number;
}

/**
 * Oncyber's haptic vocabulary. Pages and games use the same names so the
 * same moment feels the same everywhere: a menu move is always `tap`.
 */
export const HAPTICS = Object.freeze({
    /** Focus moved to the next item. */
    tap: { weak: 0.18, strong: 0, ms: 22 },
    /** Pressed, opened, picked. */
    select: { weak: 0.35, strong: 0.12, ms: 45 },
    /** Closed, went back. */
    back: { weak: 0.12, strong: 0.2, ms: 40 },
    /** Not possible here. */
    deny: { weak: 0.3, strong: 0.3, ms: 70 },
    /** Feet back on the ground after a jump. */
    land: { weak: 0.1, strong: 0.32, ms: 60 },
    /** Jumped. */
    jump: { weak: 0.22, strong: 0.05, ms: 30 },
    /** A contact: a kick, a catch, a bump. */
    hit: { weak: 0.55, strong: 0.35, ms: 70 },
    /** A big impact. */
    heavy: { weak: 0.7, strong: 1, ms: 180 },
    /** Building up power (loop it with rumblePattern). */
    charge: { weak: 0.25, strong: 0.1, ms: 90, rightTrigger: 0.25 },
    /** A goal, a win. */
    goal: { weak: 0.8, strong: 0.9, ms: 320 },
} satisfies Record<string, RumbleEffect>);
export type HapticName = keyof typeof HAPTICS;

const clamp01 = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value)
        ? Math.max(0, Math.min(1, value))
        : 0;

/** The effect as a browser takes it: magnitudes 0..1, a length 1..5000 ms. */
export function normalizeEffect(effect: RumbleEffect | HapticName) {
    const source: RumbleEffect =
        typeof effect === "string" ? HAPTICS[effect] ?? {} : effect ?? {};
    const ms =
        typeof source.ms === "number" && Number.isFinite(source.ms)
            ? Math.round(Math.max(1, Math.min(5000, source.ms)))
            : 60;
    return {
        weak: clamp01(source.weak),
        strong: clamp01(source.strong),
        ms,
        leftTrigger: clamp01(source.leftTrigger),
        rightTrigger: clamp01(source.rightTrigger),
    };
}

/** How a browser actuator is driven for one effect, or null when it can't be. */
export function actuatorCall(
    pad: RawPad & { vibrationActuator?: any; hapticActuators?: any[] },
    effect: ReturnType<typeof normalizeEffect>
):
    | {
          kind: "effect";
          type: "dual-rumble" | "trigger-rumble";
          params: Record<string, number>;
      }
    | { kind: "pulse"; value: number; ms: number }
    | null {
    const silent =
        !effect.weak &&
        !effect.strong &&
        !effect.leftTrigger &&
        !effect.rightTrigger;
    if (silent) return null;
    const actuator = pad.vibrationActuator;
    if (actuator && typeof actuator.playEffect === "function") {
        const effects: unknown = actuator.effects;
        // Safari has no `effects` list and plays dual-rumble.
        const triggers =
            (effect.leftTrigger || effect.rightTrigger) &&
            Array.isArray(effects) &&
            effects.includes("trigger-rumble");
        const params: Record<string, number> = {
            startDelay: 0,
            duration: effect.ms,
            weakMagnitude: effect.weak,
            strongMagnitude: effect.strong,
        };
        if (triggers) {
            params.leftTrigger = effect.leftTrigger;
            params.rightTrigger = effect.rightTrigger;
        }
        if (!effect.weak && !effect.strong && !triggers) return null;
        return {
            kind: "effect",
            type: triggers ? "trigger-rumble" : "dual-rumble",
            params,
        };
    }
    // Older WebXR and Firefox-style actuators.
    const pulse = pad.hapticActuators?.[0];
    if (pulse && typeof pulse.pulse === "function") {
        const value = Math.max(effect.weak, effect.strong);
        return value ? { kind: "pulse", value, ms: effect.ms } : null;
    }
    return null;
}

// ------------------------------------------------------------- browser

const STORAGE_KEY = "oncyber:haptics";
let enabled = readStored();
let paused = false;

function readStored() {
    try {
        return globalThis.localStorage?.getItem(STORAGE_KEY) !== "off";
    } catch {
        return true;
    }
}

/** The visitor's "Controller vibration" setting. On unless turned off. */
export function hapticsEnabled() {
    return enabled;
}
/** Turns controller vibration on or off; the page remembers it. */
export function setHapticsEnabled(on: boolean, remember = true) {
    enabled = !!on;
    if (remember)
        try {
            globalThis.localStorage?.setItem(STORAGE_KEY, on ? "on" : "off");
        } catch {
            // Private mode: keep it for this visit.
        }
    if (!enabled) stopRumble();
}
/** While paused (a page menu open, the game suspended), nothing plays. */
export function pauseRumble(on: boolean) {
    paused = !!on;
    if (paused) stopRumble();
}

const hidden = () =>
    typeof document !== "undefined" && document.visibilityState === "hidden";

/**
 * Plays one effect on the visitor's pad. `rumble("hit")` uses a preset.
 * Resolves when it has finished or could not play; never rejects.
 */
export function rumble(
    effect: RumbleEffect | HapticName,
    /** `player`: someone playing beside the visitor, by member id (players.ts). */
    options: { pad?: RawPad; player?: string } = {}
): Promise<void> {
    if (!enabled || paused || hidden()) return Promise.resolve();
    let pad: any;
    try {
        pad = options.pad ?? activePad(options.player);
    } catch {
        return Promise.resolve();
    }
    if (!pad) return Promise.resolve();
    const call = actuatorCall(pad, normalizeEffect(effect));
    if (!call) return Promise.resolve();
    try {
        const done =
            call.kind === "effect"
                ? pad.vibrationActuator.playEffect(call.type, call.params)
                : pad.hapticActuators[0].pulse(call.value, call.ms);
        return Promise.resolve(done).then(
            () => undefined,
            () => undefined
        );
    } catch {
        return Promise.resolve();
    }
}

const timers = new Set<ReturnType<typeof setTimeout>>();

/**
 * Plays steps at their times. `loop` repeats it every `loop` ms until
 * stopped. Returns `stop()`, which ends it and the motors at once.
 */
export function rumblePattern(
    steps: readonly RumbleStep[],
    options: { loop?: number; player?: string } = {}
): { stop(): void } {
    const { player } = options;
    const own = new Set<ReturnType<typeof setTimeout>>();
    let stopped = false;
    const sorted = [...(steps ?? [])]
        .filter((step) => step && Number.isFinite(step.at))
        .sort((a, b) => a.at - b.at)
        .slice(0, 64);
    const length =
        typeof options.loop === "number" && options.loop >= 50
            ? options.loop
            : 0;
    const schedule = (offset: number) => {
        for (const step of sorted) {
            const timer = setTimeout(() => {
                own.delete(timer);
                timers.delete(timer);
                if (!stopped) void rumble(step, { player });
            }, Math.max(0, offset + step.at));
            own.add(timer);
            timers.add(timer);
        }
        if (length) {
            const timer = setTimeout(() => {
                own.delete(timer);
                timers.delete(timer);
                if (!stopped) schedule(0);
            }, offset + length);
            own.add(timer);
            timers.add(timer);
        }
    };
    if (sorted.length) schedule(0);
    return {
        stop() {
            if (stopped) return;
            stopped = true;
            for (const timer of own) {
                clearTimeout(timer);
                timers.delete(timer);
            }
            own.clear();
            resetMotors(player);
        },
    };
}

function resetMotors(player?: string) {
    try {
        const pad: any = activePad(player);
        const reset = pad?.vibrationActuator?.reset;
        if (typeof reset === "function")
            Promise.resolve(reset.call(pad.vibrationActuator)).catch(
                () => undefined
            );
    } catch {
        // Nothing to stop.
    }
}

/** Stops every pattern and the motors now. */
export function stopRumble() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    resetMotors();
    for (const { id } of padPlayers()) resetMotors(id);
}

/** Messages of this area, after the prefix `oncyber:game:`. */
export const RUMBLE_MESSAGES = Object.freeze({
    /** page -> game: `{ enabled, invertLook }`, the visitor's settings. */
    haptics: "haptics",
});

/** For tests. */
export function resetRumbleState() {
    stopRumble();
    enabled = true;
    paused = false;
}
