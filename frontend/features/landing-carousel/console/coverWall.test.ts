/** @jest-environment jsdom */
import { displayGeometry } from "./display";
import { createCoverWall, pixelGrid } from "./coverWall";

function screen(width: number, height: number, ratio: number) {
    const w = width * ratio,
        h = height * ratio;
    const mobile = width < height;
    const geometry = displayGeometry(
        w,
        h,
        1280,
        720,
        mobile,
        undefined,
        height
    );
    const { cols, rows } = pixelGrid({
        w,
        h,
        ratio,
        geometry,
        pixelated: true,
    });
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
])(
    "draws square pixels, large enough to be sharp, at %d x %d",
    (w, h, ratio) => {
        const { cols, rows, pitch, geometry, w: width } = screen(w, h, ratio);
        const across = (width * geometry.span) / geometry.lens / cols;
        expect(across / pitch).toBeCloseTo(1, 1);
        expect(pitch).toBeGreaterThanOrEqual(1.95);
        // Enough of them for a cover to stay readable, and few enough to be
        // seen as pixels.
        expect(cols).toBeGreaterThan(200);
        expect(rows).toBeGreaterThan(80);
        expect(rows).toBeLessThan(180);
    }
);

it("has the same pixels whatever the density of the display", () => {
    const { cols, rows } = screen(1440, 900, 2);
    expect(screen(1440, 900, 3)).toMatchObject({ cols, rows });
});

it("has no wall without WebGL", () => {
    const canvas = document.createElement("canvas");
    jest.spyOn(canvas, "getContext").mockReturnValue(null);
    expect(createCoverWall(canvas, 1000)).toBeNull();
});
