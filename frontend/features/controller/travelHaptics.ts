import { TRAVEL_DISSOLVE_AT_MS } from "@features/lobby/worldTravelTiming";
import { rumble, type RumbleEffect } from "../../../games/runtime/src/rumble";

/**
 * What a trip feels like in the hands, on the trip's own clock. The numbers
 * follow the travel clip's arms (their speed, frame by frame): a first wide
 * sweep, the hands circling to gather, the strike, the clap, and the body
 * dropping into its crouch. Then the light running round the circle
 * (`circleFeel`), and on the other side a soft swell and the feet landing.
 */
export type TravelCue = RumbleEffect & { at: number };

/** [ms, small motor, large motor, triggers], read as straight lines between. */
const DEPARTURE_SHAPE: readonly [number, number, number, number][] = [
    [620, 0.0, 0.0, 0.0],
    [760, 0.14, 0.02, 0.08],
    [910, 0.32, 0.1, 0.22], // the arms sweep wide
    [1070, 0.12, 0.03, 0.08],
    [1170, 0.2, 0.05, 0.14], // and come back
    [1300, 0.08, 0.02, 0.08],
    [1590, 0.16, 0.05, 0.16], // gathering
    [1740, 0.2, 0.08, 0.22],
    [1850, 0.42, 0.22, 0.45], // the strike
    [1960, 0.62, 0.5, 0.7],
];
const STEP_MS = 50;
/** The body drops after the clap: the clip's second peak. */
export const TRAVEL_DROP_AT_MS = TRAVEL_DISSOLVE_AT_MS + 280;

function shapeAt(at: number) {
    const next = DEPARTURE_SHAPE.findIndex(([time]) => time >= at);
    const b = DEPARTURE_SHAPE[Math.max(1, next)];
    const a = DEPARTURE_SHAPE[Math.max(1, next) - 1];
    const mix = Math.max(0, Math.min(1, (at - a[0]) / (b[0] - a[0])));
    return [1, 2, 3].map(
        (i) => Math.round((a[i] + (b[i] - a[i]) * mix) * 1000) / 1000
    );
}

/** Leaving, from the start of the trip to black. */
export const DEPARTURE_CUES: readonly TravelCue[] = (() => {
    const cues: TravelCue[] = [];
    const from = DEPARTURE_SHAPE[0][0] + STEP_MS;
    for (let at = from; at < TRAVEL_DISSOLVE_AT_MS - 40; at += STEP_MS) {
        const [weak, strong, trigger] = shapeAt(at);
        cues.push({
            at,
            weak,
            strong,
            // A little longer than the step, so it is one swell, not beats.
            ms: STEP_MS + 20,
            leftTrigger: trigger,
            rightTrigger: trigger,
        });
    }
    cues.push(
        { at: TRAVEL_DISSOLVE_AT_MS, weak: 0.85, strong: 1, ms: 130 },
        { at: TRAVEL_DISSOLVE_AT_MS + 130, weak: 0.3, strong: 0.25, ms: 90 },
        { at: TRAVEL_DROP_AT_MS, weak: 0.15, strong: 0.55, ms: 90 }
    );
    return cues;
})();

/** Half the width of the swell as the light passes in front, in radians. */
const FRONT_WIDTH = 0.5;
/** After this long on a slow load, only the passes in front are felt. */
const WHOOSH_FOR_MS = 3000;
const PASSES_FOR_MS = 15000;

/**
 * The light running round the travel circle: a faint whoosh that follows
 * its speed, a little stronger as it crosses in front of the avatar, and in
 * the triggers it moves from side to side with the light.
 * `away` is the light's angle from the front, in radians; `speed` its speed
 * against the average (0.4 to 1.6); `side` where it is on screen, -1 to 1.
 */
export function circleFeel(
    away: number,
    speed: number,
    side: number,
    elapsedMs: number
): RumbleEffect | null {
    if (elapsedMs > PASSES_FOR_MS) return null;
    const angle = Math.atan2(Math.sin(away), Math.cos(away));
    const front = Math.exp(-0.5 * (angle / FRONT_WIDTH) ** 2);
    const fading = Math.max(
        0,
        Math.min(1, 1 - (elapsedMs - WHOOSH_FOR_MS) / 1500)
    );
    const whoosh = (0.03 + 0.06 * speed) * fading;
    const weak = whoosh + 0.2 * front;
    if (weak < 0.02) return null;
    const trigger = (0.05 + 0.2 * front) * Math.max(fading, front);
    return {
        weak,
        strong: 0.16 * front * front,
        leftTrigger: trigger * Math.min(1, 1 - side),
        rightTrigger: trigger * Math.min(1, 1 + side),
        ms: 80,
    };
}

/** Plays `circleFeel` a few times a revolution, clear of the cues. */
export function createCirclePlayer(
    play: (effect: RumbleEffect) => void = (effect) => void rumble(effect)
) {
    let last = -Infinity;
    return (elapsedMs: number, feel: () => RumbleEffect | null) => {
        const sinceDrop = elapsedMs + TRAVEL_DISSOLVE_AT_MS - TRAVEL_DROP_AT_MS;
        if (sinceDrop < 90 || elapsedMs - last < 55) return;
        last = elapsedMs;
        const effect = feel();
        if (effect) play(effect);
    };
}

/** Arriving, from the moment the visitor starts to stand up. */
export const ARRIVAL_CUES: readonly TravelCue[] = [
    { at: 0, weak: 0.1, strong: 0.05, ms: 160 },
    { at: 180, weak: 0.18, strong: 0.1, ms: 160 },
    { at: 360, weak: 0.26, strong: 0.16, ms: 140 },
    { at: 560, weak: 0.12, strong: 0.45, ms: 90 },
];

/**
 * Plays cues as a clock passes them. Asked late (a tab that slept, a slow
 * frame), it plays only the newest one, never a burst of missed pulses.
 */
export function createCuePlayer(
    cues: readonly TravelCue[],
    play: (cue: TravelCue) => void = (cue) => void rumble(cue)
) {
    let next = 0;
    return (elapsedMs: number) => {
        let due: TravelCue | undefined;
        while (next < cues.length && cues[next].at <= elapsedMs)
            due = cues[next++];
        if (due && elapsedMs - due.at < 120) play(due);
    };
}

/** For an arrival with no clock of its own (a game drawing itself). */
export function playArrival(signal?: AbortSignal) {
    const player = createCuePlayer(ARRIVAL_CUES);
    const startedAt = performance.now();
    const last = ARRIVAL_CUES[ARRIVAL_CUES.length - 1].at;
    const tick = () => {
        if (signal?.aborted) return;
        const elapsed = performance.now() - startedAt;
        player(elapsed);
        if (elapsed <= last) requestAnimationFrame(tick);
    };
    tick();
}
