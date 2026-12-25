/** @jest-environment jsdom */
import { displayGeometry } from "./display";
import { createLedWall, lampGrid } from "./ledWall";

function lamps(width: number, height: number, ratio: number) {
    const w = width * ratio,
        h = height * ratio;
    const mobile = width < height;
    const geometry = displayGeometry(w, h, 1280, 720, mobile, false, height);
    const { cols, rows } = lampGrid({ w, h, ratio, geometry });
    return { cols, rows, pitch: geometry.height / rows, geometry, w };
}

it.each([
    [320, 568, 2],
    [390, 844, 3],
    [844, 390, 3],
    [1024, 768, 1],
    [1440, 900, 2],
    [2560, 1440, 1],
    [3440, 1440, 1],
])("draws square lamps, large enough to see, at %d x %d", (w, h, ratio) => {
    const { cols, rows, pitch, geometry, w: width } = lamps(w, h, ratio);
    const across = (width * geometry.span) / geometry.lens / cols;
    expect(across / pitch).toBeCloseTo(1, 1);
    expect(pitch).toBeGreaterThanOrEqual(4.9);
    // Enough of them for a cover to stay readable.
    expect(cols).toBeGreaterThan(100);
    expect(rows).toBeGreaterThan(40);
});

it("keeps the same lamps whatever the density of the display", () => {
    const { cols, rows } = lamps(1440, 900, 2);
    expect(lamps(1440, 900, 3)).toMatchObject({ cols, rows });
});

it("has no wall without WebGL", () => {
    const canvas = document.createElement("canvas");
    jest.spyOn(canvas, "getContext").mockReturnValue(null);
    expect(createLedWall(canvas, 1000)).toBeNull();
});
