/**
 * The vibration limit: one machine per pad, so no game, page or lost timer
 * can leave a controller vibrating. Pure: no timers, no browser. rumble.ts
 * owns the timers and the actuators and asks this file before every effect.
 *
 * States:
 * - `still`: the motors are off.
 * - `playing`: an effect is on until `until`.
 * - `resting`: the pad vibrated too long; every ask is refused until
 *   nobody has asked for `REST_MS`. A caller stuck in a loop (every frame,
 *   a pattern nobody stops) therefore stays silent until it stops asking.
 *
 * Playing spends a budget of `BUDGET_MS`, charged at
 * `0.35 + 0.65 x the strongest motor` per millisecond: about 4 s of full
 * strength or 11 s of a light buzz. Quiet time earns it back at the same
 * speed. Each effect is cut to the budget left before it reaches the
 * browser, so the limit holds even if every timer of the page dies.
 *
 * See docs/state-machines.md.
 */

export const BUDGET_MS = 4000;
export const REST_MS = 600;
/** Shorter than this is not worth starting. */
export const MIN_EFFECT_MS = 12;

export type MotorPhase = "still" | "playing" | "resting";

export interface MotorState {
    phase: MotorPhase;
    /** Budget spent, 0..BUDGET_MS. */
    spent: number;
    /** Time of the last update. */
    at: number;
    /** While playing: when the current effect ends. */
    until: number;
    /** While playing: what each millisecond of it costs. */
    weight: number;
    /** While resting: the last refused ask. */
    askedAt: number;
    /** Milliseconds the last `play` was granted; 0 when refused. */
    granted: number;
}

export type MotorEvent =
    /** Asks for an effect of `ms` at the strongest motor `level` (0..1). */
    | { type: "play"; now: number; ms: number; level: number }
    /** Time passed: ends an effect that is over, ends a rest. */
    | { type: "tick"; now: number }
    /** The motors were stopped. */
    | { type: "stop"; now: number };

export const MOTOR_STILL: MotorState = Object.freeze({
    phase: "still",
    spent: 0,
    at: 0,
    until: 0,
    weight: 0,
    askedAt: 0,
    granted: 0,
});

const weightOf = (level: number) =>
    0.35 + 0.65 * Math.max(0, Math.min(1, Number(level) || 0));

/** Moves the clock to `now`: quiet time earns budget back. */
function advance(state: MotorState, now: number): MotorState {
    if (!(now > state.at)) return state;
    const quietFrom =
        state.phase === "playing" ? Math.max(state.at, state.until) : state.at;
    const quiet = Math.max(0, now - quietFrom);
    let next: MotorState = {
        ...state,
        at: now,
        spent: Math.max(0, state.spent - quiet),
    };
    if (next.phase === "playing" && now >= next.until)
        next = { ...next, phase: "still", until: 0, weight: 0 };
    if (next.phase === "resting" && now - next.askedAt >= REST_MS)
        next = { ...next, phase: "still" };
    return next;
}

export function motorTransition(
    state: MotorState,
    event: MotorEvent
): MotorState {
    const now = Number(event.now);
    if (!Number.isFinite(now)) return state;
    switch (event.type) {
        case "tick": {
            const next = advance(state, now);
            return next.phase === state.phase && next.spent === state.spent
                ? state
                : next;
        }
        case "stop": {
            let next = advance(state, now);
            if (next.phase === "playing")
                // What was not played is given back.
                next = {
                    ...next,
                    spent: Math.max(
                        0,
                        next.spent - (next.until - now) * next.weight
                    ),
                    phase: "still",
                    until: 0,
                    weight: 0,
                };
            return next === state ? state : { ...next, granted: 0 };
        }
        case "play": {
            let next = advance(state, now);
            const wanted = Math.max(0, Number(event.ms) || 0);
            // Asks for nothing: nothing changes.
            if (wanted < MIN_EFFECT_MS)
                return next === state ? state : { ...next, granted: 0 };
            if (next.phase === "resting")
                return { ...next, askedAt: now, granted: 0 };
            // A new effect replaces the one playing: refund its rest.
            if (next.phase === "playing")
                next = {
                    ...next,
                    spent: Math.max(
                        0,
                        next.spent - (next.until - now) * next.weight
                    ),
                };
            const weight = weightOf(event.level);
            const room = (BUDGET_MS - next.spent) / weight;
            const granted = Math.floor(Math.min(wanted, room));
            if (granted < MIN_EFFECT_MS)
                return {
                    ...next,
                    phase: "resting",
                    until: 0,
                    weight: 0,
                    askedAt: now,
                    granted: 0,
                };
            return {
                ...next,
                phase: "playing",
                until: now + granted,
                weight,
                spent: next.spent + granted * weight,
                granted,
            };
        }
        default:
            return state;
    }
}
