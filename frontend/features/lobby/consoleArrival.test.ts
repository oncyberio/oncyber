import { consoleArrival } from "./consoleArrival";

it.each([
    [1.8, 52, false, 0.66],
    [0.75, 60, true, 0.61],
    [3.7, 45, true, 0.61],
] as const)(
    "keeps a %sm avatar aligned at %s degrees in portrait=%s",
    (height, fov, portrait, fraction) => {
        const { blend, distance, focus } = consoleArrival(
            0,
            height,
            fov,
            portrait
        );
        const span = 2 * distance * Math.tan((fov * Math.PI) / 360);
        expect(blend).toBe(1);
        expect(height / span).toBeCloseTo(fraction);
        expect(0.5 + focus / span).toBeCloseTo(0.82);
    }
);
it("eases into the usual follow camera without overshoot", () => {
    const sample = (time: number) => consoleArrival(time, 1.8, 52, false).blend;
    expect(sample(-1)).toBe(1);
    expect(sample(0.59)).toBeCloseTo(0.5);
    expect(sample(1.18)).toBe(0);
    expect(sample(10)).toBe(0);
    for (let ms = 0; ms < 1180; ms += 10)
        expect(sample((ms + 10) / 1000)).toBeLessThan(sample(ms / 1000));
});
