import { activePad, type RawPad } from "./pad.ts";
import {
    MOTOR_STILL,
    motorTransition,
    type MotorPhase,
    type MotorState,
} from "./motorState.ts";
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
    /** Length in milliseconds, 1..2500. */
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

/** The longest one effect may be; longer is cut. */
export const MAX_EFFECT_MS = 2500;

const clamp01 = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value)
        ? Math.max(0, Math.min(1, value))
        : 0;

/** The effect as a browser takes it: magnitudes 0..1, a length 1..2500 ms. */
export function normalizeEffect(effect: RumbleEffect | HapticName) {
    const source: RumbleEffect =
        typeof effect === "string" ? HAPTICS[effect] ?? {} : effect ?? {};
    const ms =
        typeof source.ms === "number" && Number.isFinite(source.ms)
            ? Math.round(Math.max(1, Math.min(MAX_EFFECT_MS, source.ms)))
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
let blurred = false;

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
/** Moving focus to the game's iframe can blur its parent while the page
 * still has focus. A background window must stay quiet even if it renders. */
export const hapticsActive = () =>
    enabled && !paused && !hidden() && (!blurred || document.hasFocus?.());
const now = () =>
    typeof performance !== "undefined" ? performance.now() : Date.now();

/**
 * One pad that has vibrated: its limit (motorState.ts), the actuator that
 * played, and the timer that stops it once the effect is over. The
 * browser's own end of an effect is not trusted: the SDK sends its own stop.
 */
interface Motor {
    state: MotorState;
    actuator: any;
    timer?: ReturnType<typeof setTimeout>;
}
const motors = new Map<string, Motor>();
/** A stop sent after the effect's end, then once more a little later. */
const STOP_AFTER_MS = 40;
const STOP_AGAIN_MS = 250;

const motorKey = (pad: any) => `${pad?.index ?? 0}:${pad?.id ?? ""}`;

function resetActuator(actuator: any) {
    try {
        // Older pulse-only actuators have no reset method.
        const stop =
            typeof actuator?.reset === "function"
                ? actuator.reset()
                : actuator?.pulse?.(0, 0);
        Promise.resolve(stop).catch(() => undefined);
    } catch {
        // Gone with its pad.
    }
}

/** The second stop, in case the browser or the radio lost the first. */
function stopAgain(motor: Motor) {
    motor.timer = setTimeout(() => {
        motor.timer = undefined;
        if (motor.state.phase !== "playing") resetActuator(motor.actuator);
    }, STOP_AGAIN_MS);
}

function watchMotor(motor: Motor) {
    if (motor.timer) clearTimeout(motor.timer);
    motor.timer = undefined;
    if (motor.state.phase !== "playing") return;
    const at = motor.state.until;
    const check = () => {
        motor.timer = undefined;
        motor.state = motorTransition(motor.state, {
            type: "tick",
            now: now(),
        });
        if (motor.state.phase === "playing") return watchMotor(motor);
        resetActuator(motor.actuator);
        stopAgain(motor);
    };
    motor.timer = setTimeout(check, Math.max(0, at - now()) + STOP_AFTER_MS);
}

/**
 * Plays one effect on the visitor's pad. `rumble("hit")` uses a preset.
 * Resolves when it has finished or could not play; never rejects. A pad
 * that has vibrated too long rests: effects are cut short, then refused
 * until nobody has asked for a moment (motorState.ts).
 */
export function rumble(
    effect: RumbleEffect | HapticName,
    /** `player`: someone playing beside the visitor, by member id (players.ts). */
    options: { pad?: RawPad; player?: string } = {}
): Promise<void> {
    if (!hapticsActive()) return Promise.resolve();
    let pad: any;
    try {
        pad = options.pad ?? activePad(options.player);
    } catch {
        return Promise.resolve();
    }
    if (!pad || pad.connected === false) return Promise.resolve();
    const clean = normalizeEffect(effect);
    const requested = actuatorCall(pad, clean);
    if (!requested) return Promise.resolve();
    const key = motorKey(pad);
    const actuator =
        requested.kind === "effect"
            ? pad.vibrationActuator
            : pad.hapticActuators[0];
    const motor: Motor = motors.get(key) ?? {
        state: MOTOR_STILL,
        actuator,
    };
    motor.actuator = actuator;
    motors.set(key, motor);
    const was = motor.state.phase;
    motor.state = motorTransition(motor.state, {
        type: "play",
        now: now(),
        ms: clean.ms,
        level: Math.max(
            clean.weak,
            clean.strong,
            clean.leftTrigger,
            clean.rightTrigger
        ),
    });
    if (!motor.state.granted) {
        // Refused: whatever is still playing stops now, and once more after.
        // Later refusals leave that second stop alone.
        if (was === "playing") {
            if (motor.timer) clearTimeout(motor.timer);
            resetActuator(actuator);
            stopAgain(motor);
        }
        return Promise.resolve();
    }
    const call = actuatorCall(pad, { ...clean, ms: motor.state.granted });
    if (!call) return Promise.resolve();
    watchMotor(motor);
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

/** Where the pad stands: `still`, `playing` or `resting`. */
export function rumbleState(
    options: { pad?: RawPad; player?: string } = {}
): MotorPhase {
    let pad: any;
    try {
        pad = options.pad ?? activePad(options.player);
    } catch {
        return "still";
    }
    const motor = pad && motors.get(motorKey(pad));
    if (!motor) return "still";
    motor.state = motorTransition(motor.state, { type: "tick", now: now() });
    return motor.state.phase;
}

const timers = new Set<ReturnType<typeof setTimeout>>();
const patterns = new Set<{ stop(): void }>();
/** A looping pattern ends by itself after this long, unless told otherwise. */
export const PATTERN_MAX_MS = 10000;
const PATTERN_LONGEST_MS = 60000;

/**
 * Plays steps at their times. `loop` repeats it every `loop` ms until
 * stopped, and for at most `maxMs` (10 s unless set, at most 60 s).
 * Returns `stop()`, which ends it and the motors at once.
 */
export function rumblePattern(
    steps: readonly RumbleStep[],
    options: { loop?: number; player?: string; maxMs?: number } = {}
): { stop(): void } {
    if (!hapticsActive()) return { stop() {} };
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
    const maxMs =
        typeof options.maxMs === "number" && options.maxMs > 0
            ? Math.min(PATTERN_LONGEST_MS, options.maxMs)
            : PATTERN_MAX_MS;
    const later = (fn: () => void, ms: number) => {
        const timer = setTimeout(() => {
            own.delete(timer);
            timers.delete(timer);
            if (!stopped) fn();
        }, Math.max(0, ms));
        own.add(timer);
        timers.add(timer);
    };
    const schedule = (offset: number) => {
        for (const step of sorted)
            if (offset + step.at < maxMs)
                later(() => void rumble(step, { player }), offset + step.at);
        if (length && offset + length < maxMs)
            later(() => schedule(0), offset + length);
    };
    const handle = {
        stop() {
            if (stopped) return;
            stopped = true;
            patterns.delete(handle);
            for (const timer of own) {
                clearTimeout(timer);
                timers.delete(timer);
            }
            own.clear();
            resetMotors(player);
        },
    };
    patterns.add(handle);
    if (sorted.length) {
        schedule(0);
        // However it was written, it ends: the steps, or the time limit.
        const last = sorted[sorted.length - 1];
        const ends = length
            ? maxMs
            : Math.min(maxMs, last.at + normalizeEffect(last).ms);
        // Its last effect has a stop of its own: one here would cut short
        // what somebody else has just started.
        later(() => {
            stopped = true;
            patterns.delete(handle);
            for (const timer of own) {
                clearTimeout(timer);
                timers.delete(timer);
            }
            own.clear();
        }, ends);
    } else patterns.delete(handle);
    return handle;
}

function resetMotors(player?: string) {
    try {
        const pad: any = activePad(player);
        resetActuator(pad?.vibrationActuator);
        const motor = pad && motors.get(motorKey(pad));
        if (motor) stopMotor(motor);
    } catch {
        // Nothing to stop.
    }
}

function stopMotor(motor: Motor) {
    if (motor.timer) clearTimeout(motor.timer);
    motor.timer = undefined;
    motor.state = motorTransition(motor.state, { type: "stop", now: now() });
    resetActuator(motor.actuator);
}

/** Stops every pattern and the motors of every pad that played, now. */
export function stopRumble() {
    for (const pattern of [...patterns]) pattern.stop();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const motor of motors.values()) stopMotor(motor);
    resetMotors();
    for (const { id } of padPlayers()) resetMotors(id);
}

// A running pattern must not follow the visitor to a different window
// or switch to a second player's pad when the first one disconnects.
if (typeof window !== "undefined" && typeof document !== "undefined")
    try {
        window.addEventListener("pagehide", () => stopRumble());
        window.addEventListener("blur", () => {
            blurred = true;
            stopRumble();
        });
        window.addEventListener("focus", () => {
            blurred = false;
        });
        window.addEventListener("gamepaddisconnected", (event) => {
            stopRumble();
            if (event.gamepad) motors.delete(motorKey(event.gamepad));
        });
        document.addEventListener("visibilitychange", () => {
            if (hidden()) stopRumble();
        });
    } catch {
        // Not a real page.
    }

/** Messages of this area, after the prefix `oncyber:game:`. */
export const RUMBLE_MESSAGES = Object.freeze({
    /** page -> game: `{ enabled, invertLook }`, the visitor's settings. */
    haptics: "haptics",
});

/** For tests. */
export function resetRumbleState() {
    stopRumble();
    motors.clear();
    enabled = true;
    paused = false;
    blurred = false;
}
