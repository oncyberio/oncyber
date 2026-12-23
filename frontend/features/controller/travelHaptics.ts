import {
    TRAVEL_BLACK_AT_MS,
    TRAVEL_DISSOLVE_AT_MS,
} from "@features/lobby/worldTravelTiming";
import { rumble, type RumbleEffect } from "../../../games/runtime/src/rumble";

/**
 * What a trip feels like in the hands, on the trip's own clock: a pulse
 * that quickens and grows up to the clap, the clap itself, the world
 * falling away, and on the other side a soft swell and the feet landing.
 */
export type TravelCue = RumbleEffect & { at: number };

const BUILD_FROM_MS = 250;

/** Leaving, from the start of the trip to black. */
export const DEPARTURE_CUES: readonly TravelCue[] = (() => {
    const cues: TravelCue[] = [];
    // The gap between pulses shrinks from 260 ms to 90 ms.
    for (let at = BUILD_FROM_MS; at < TRAVEL_DISSOLVE_AT_MS - 90; ) {
        const mix =
            (at - BUILD_FROM_MS) / (TRAVEL_DISSOLVE_AT_MS - BUILD_FROM_MS);
        cues.push({
            at: Math.round(at),
            weak: 0.08 + 0.34 * mix * mix,
            strong: 0.18 * mix * mix,
            ms: 45,
            leftTrigger: 0.25 * mix,
            rightTrigger: 0.25 * mix,
        });
        at += 260 - 170 * mix;
    }
    cues.push({ at: TRAVEL_DISSOLVE_AT_MS, weak: 0.8, strong: 1, ms: 170 });
    const fall = TRAVEL_BLACK_AT_MS - TRAVEL_DISSOLVE_AT_MS;
    [0.32, 0.52, 0.72, 0.92].forEach((part, i) =>
        cues.push({
            at: Math.round(TRAVEL_DISSOLVE_AT_MS + fall * part),
            weak: 0.3 - i * 0.07,
            strong: 0.24 - i * 0.07,
            ms: Math.round(fall * 0.2),
        })
    );
    return cues;
})();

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
export function playArrival() {
    const player = createCuePlayer(ARRIVAL_CUES);
    const startedAt = performance.now();
    const last = ARRIVAL_CUES[ARRIVAL_CUES.length - 1].at;
    const tick = () => {
        const elapsed = performance.now() - startedAt;
        player(elapsed);
        if (elapsed <= last) requestAnimationFrame(tick);
    };
    tick();
}
