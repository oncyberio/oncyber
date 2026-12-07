/** @jest-environment node */
import { buildNeonCity, seeded } from "./neonCity";

const OPTIONS = {
    centre: { x: 0, z: 0 },
    radius: 900,
    waterLevel: -2,
};

test("the same seed builds the same city", () => {
    const a = buildNeonCity(OPTIONS);
    const b = buildNeonCity(OPTIONS);
    expect(a.towers).toBe(b.towers);
    expect(a.geometry.getAttribute("position").array).toEqual(
        b.geometry.getAttribute("position").array
    );
    expect(seeded(7)()).toBe(seeded(7)());
    expect(buildNeonCity({ ...OPTIONS, seed: 3 }).towers).not.toBe(a.towers);
});

test("the city stands on the shore, none of it in the bay", () => {
    const { geometry, towers } = buildNeonCity(OPTIONS);
    expect(towers).toBeGreaterThan(400);
    const points = geometry.getAttribute("position");
    let tallest = 0;
    for (let i = 0; i < points.count; i++) {
        const out = Math.hypot(points.getX(i), points.getZ(i));
        expect(out).toBeGreaterThan(899.9);
        tallest = Math.max(tallest, points.getY(i));
    }
    // a skyline: the back rows rise well above the quay
    expect(tallest).toBeGreaterThan(300);
    // small enough to make on a phone while the world loads
    expect(geometry.getIndex()!.count / 3).toBeLessThan(20000);
});

test("a channel of markers leads from the pier to the quay", () => {
    const plain = buildNeonCity(OPTIONS).geometry.getAttribute("position");
    const marked = buildNeonCity({ ...OPTIONS, channelFrom: [0, 58] });
    const points = marked.geometry.getAttribute("position");
    expect(points.count).toBeGreaterThan(plain.count);
    let inBay = 0;
    for (let i = 0; i < points.count; i++) {
        const x = points.getX(i);
        const z = points.getZ(i);
        if (Math.hypot(x, z) > 899.9) continue;
        inBay++;
        // either side of the line from the pier straight out
        expect(Math.abs(Math.abs(x) - 16)).toBeLessThan(1);
        expect(z).toBeGreaterThan(100);
        expect(z).toBeLessThan(875);
    }
    expect(inBay).toBeGreaterThan(100);
});

test("phones get a lighter city", () => {
    const full = buildNeonCity(OPTIONS);
    const light = buildNeonCity({ ...OPTIONS, mobile: true });
    expect(light.towers).toBeLessThan(full.towers * 0.6);
});
