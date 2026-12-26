import { displayGeometry, screenSize } from "./display";

describe("cylindrical preview", () => {
    it("matches device pixels without stretching the wall past the memory budget", () => {
        expect(screenSize(1512, 982, 2)).toEqual({ width: 3024, height: 1964 });
        expect(screenSize(393, 852, 3)).toEqual({ width: 1179, height: 2556 });
        expect(screenSize(1366, 768, 1.25)).toEqual({
            width: 1708,
            height: 960,
        });
        expect(screenSize(3840, 2160, 2)).toEqual({
            width: 3840,
            height: 2160,
        });
        expect(screenSize(5120, 1440, 2).width).toBe(4096);
    });

    it.each([
        [320, 568, true],
        [393, 852, true],
        [844, 390, false],
        [1024, 1366, true],
        [1600, 900, false],
        [3440, 1440, false],
        [3840, 2160, false],
        [5120, 1440, false],
    ])(
        "keeps photo coordinates and reflected floor in bounds at %d x %d",
        (w: number, h: number, mobile: boolean) => {
            for (const [x, y] of [
                [1280, 720],
                [700, 1100],
                [500, 500],
                [2560, 720],
            ]) {
                const layout = displayGeometry(
                    w,
                    h,
                    x,
                    y,
                    mobile,
                    x === 1280,
                    h
                );
                const { texWidth, vSpan, x0, y0, height, mid, lens } = layout;
                expect(x0).toBeGreaterThanOrEqual(0);
                expect(y0).toBeGreaterThanOrEqual(0);
                expect(vSpan).toBeGreaterThan(0);
                expect(texWidth).toBeGreaterThan(0);
                expect(x0 + texWidth).toBeLessThanOrEqual(1);
                expect(y0 + vSpan).toBeLessThanOrEqual(1);
                // Center projection must scale source pixels uniformly.
                // At the sides, only the intended cylindrical perspective
                // alters the proportions.
                const unrolledWidth = (w * Math.atan(lens)) / lens;
                expect((texWidth * x) / unrolledWidth).toBeCloseTo(
                    (vSpan * y) / height,
                    10
                );
                expect(Math.max(texWidth, vSpan)).toBe(1);
                const edge = height * 0.5 * Math.hypot(1, lens);
                expect(mid * h - edge).toBeGreaterThan(0);
                expect(mid * h + edge).toBeLessThan(0.72 * h);
                expect(
                    displayGeometry(w * 2, h * 2, x, y, mobile, x === 1280, h)
                ).toMatchObject({ texWidth, vSpan, x0, y0, mid });
            }
        }
    );
    it.each([
        [393, 852],
        [1440, 900],
        [3440, 1440],
        [5120, 1440],
    ])("keeps the Luna entrance sign in view at %d x %d", (w, h) => {
        const { x0, y0, texWidth, vSpan } = displayGeometry(
            w,
            h,
            1280,
            720,
            w < h,
            true,
            h
        );
        // The sign spans the middle third of the release thumbnail.
        expect(x0).toBeLessThan(0.34);
        expect(x0 + texWidth).toBeGreaterThan(0.66);
        expect(y0).toBeLessThan(0.16);
        // Keep the sign visible, even when an ultrawide wall needs to
        // crop the lower part of the gate rather than stretch the image.
        expect(y0 + vSpan).toBeGreaterThan(0.28);
        if (w / h <= 2.05) expect(y0 + vSpan).toBeGreaterThan(0.54);
        if (w < h) expect((0.5 - x0) / texWidth).toBeLessThan(0.46);
    });
});
