import { TRAVEL_DISSOLVE_AT_MS } from "@features/lobby/worldTravelTiming";
import {
    ARRIVAL_CUES,
    circleFeel,
    createCirclePlayer,
    createCuePlayer,
    DEPARTURE_CUES,
    TRAVEL_DROP_AT_MS,
} from "./travelHaptics";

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
