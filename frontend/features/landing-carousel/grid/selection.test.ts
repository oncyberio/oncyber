import { cylinderMetrics } from "./layout";
import { framePath, stepFrame } from "./selection";

const card = { x: 0, y: 0, width: 400, height: 220 };

test("the frame glides to the next card and stops on it", () => {
    expect(stepFrame(null, card, 0.016)).toEqual({ box: card, moving: false });
    const next = { ...card, x: 420 };
    let step = stepFrame(card, next, 0.016);
    expect(step.moving).toBe(true);
    expect(step.box.x).toBeGreaterThan(0);
    expect(step.box.x).toBeLessThan(420);
    for (let i = 0; i < 60; i++) step = stepFrame(step.box, next, 0.016);
    expect(step).toEqual({ box: next, moving: false });
    // Reduced motion: straight there.
    expect(stepFrame(card, next, 0.016, true).box).toEqual(next);
});

test("the frame goes round the outside of the card", () => {
    const metrics = cylinderMetrics(1440, 460, 2, 2);
    const points = framePath(card, metrics, 4, 24)
        .slice(1, -1)
        .split("L")
        .map((pair) => pair.split(" ").map(Number));
    const xs = points.map(([x]) => x),
        ys = points.map(([, y]) => y);
    expect(points.flat().every(Number.isFinite)).toBe(true);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(400);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(220);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(232);
});
