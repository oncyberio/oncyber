import { TRAVEL_DISSOLVE_AT_MS } from "@features/lobby/worldTravelTiming";
import { ARRIVAL_CUES, createCuePlayer, DEPARTURE_CUES } from "./travelHaptics";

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
