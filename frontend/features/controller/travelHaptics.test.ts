import { TRAVEL_DISSOLVE_AT_MS } from "@features/lobby/worldTravelTiming";
import {
    ARRIVAL_CUES,
    circleFeel,
    createCirclePlayer,
    createCuePlayer,
    DEPARTURE_CUES,
    TRAVEL_DROP_AT_MS,
} from "./travelHaptics";
import {
    MOTOR_STILL,
    motorTransition,
    type MotorState,
} from "../../../games/runtime/src/motorState";

const play = (state: MotorState, now: number, ms: number, level: number) =>
    motorTransition(state, { type: "play", now, ms, level });

test("the strongest moment of a trip is the clap", () => {
    const top = DEPARTURE_CUES.reduce((a, b) =>
        (b.strong ?? 0) > (a.strong ?? 0) ? b : a
    );
    expect(top.at).toBe(TRAVEL_DISSOLVE_AT_MS);
    for (const cues of [DEPARTURE_CUES, ARRIVAL_CUES])
        expect([...cues].sort((a, b) => a.at - b.at)).toEqual(cues);
});

test("each cue plays once, and missed ones are not caught up", () => {
    const played: number[] = [];
    const step = createCuePlayer(
        [{ at: 0 }, { at: 100 }, { at: 200 }, { at: 1000 }],
        (cue) => played.push(cue.at)
    );
    step(0);
    step(16);
    step(210);
    step(3000);
    expect(played).toEqual([0, 200]);
});

test("the circle whooshes, strongest as the light passes in front", () => {
    const front = circleFeel(0, 1, 0, 500);
    const side = circleFeel(Math.PI / 2, 1, 1, 500);
    const back = circleFeel(Math.PI, 1, 0, 500);
    expect(front.weak).toBeGreaterThan(side.weak);
    expect(back.weak).toBeGreaterThan(0);
    expect(back.weak).toBeLessThan(0.12);
    // Never as strong as the clap, and on the light's side in the triggers.
    expect(front.weak).toBeLessThan(0.4);
    expect(side.rightTrigger).toBeGreaterThan(side.leftTrigger);
    expect(circleFeel(Math.PI * 2, 1, 0, 500).weak).toBeCloseTo(front.weak);
});

test("on a slow load the whoosh fades, then the passes stop too", () => {
    expect(circleFeel(Math.PI, 1, 0, 6000)).toBeNull();
    expect(circleFeel(0, 1, 0, 6000).weak).toBeGreaterThan(0.15);
    expect(circleFeel(0, 1, 0, 20000)).toBeNull();
});

test("the circle waits for the body to land", () => {
    const played: number[] = [];
    const circle = createCirclePlayer(() => played.push(1));
    const feel = () => ({ weak: 0.1 });
    circle(100, feel);
    expect(played).toHaveLength(0);
    const after = TRAVEL_DROP_AT_MS - TRAVEL_DISSOLVE_AT_MS + 100;
    circle(after, feel);
    circle(after + 16, feel);
    circle(after + 70, feel);
    expect(played).toHaveLength(2);
});

// The SDK's vibration limit (motorState.ts) leaves the trip alone.
test("Oncyber's own travel feel is never cut", () => {
    let state: MotorState = MOTOR_STILL;
    let t0 = 0;
    for (const cue of DEPARTURE_CUES) {
        const level = Math.max(
            cue.weak ?? 0,
            cue.strong ?? 0,
            cue.leftTrigger ?? 0
        );
        state = play(state, t0 + cue.at, cue.ms, level);
        expect(state.granted).toBe(cue.ms);
    }
    // The light running round the circle, a slow load of 15 s.
    const start = t0 + DEPARTURE_CUES[DEPARTURE_CUES.length - 1].at + 100;
    for (let e = 0; e < 15_000; e += 55) {
        const feel = circleFeel(e / 300, 1.2, Math.sin(e / 300), e);
        if (!feel) continue;
        const level = Math.max(
            feel.weak,
            feel.strong,
            feel.leftTrigger,
            feel.rightTrigger
        );
        state = play(state, start + e, feel.ms, level);
        expect(state.granted).toBe(feel.ms);
    }
    t0 = start + 15_000;
    for (const cue of ARRIVAL_CUES) {
        state = play(
            state,
            t0 + cue.at,
            cue.ms,
            Math.max(cue.weak ?? 0, cue.strong ?? 0)
        );
        expect(state.granted).toBe(cue.ms);
    }
});
