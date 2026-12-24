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
    ])(
        "keeps photo coordinates and reflected floor in bounds at %d x %d",
        (w: number, h: number, mobile: boolean) => {
            for (const [x, y] of [
                [1672, 941],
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
                    x === 1672,
                    h
                );
                const { texWidth, vSpan, x0, y0, height, mid, lens } = layout;
                expect(x0).toBeGreaterThanOrEqual(0);
                expect(y0).toBeGreaterThanOrEqual(0);
                expect(vSpan).toBeGreaterThan(0);
                expect(texWidth).toBeGreaterThan(0);
                expect(x0 + texWidth).toBeLessThanOrEqual(1);
                expect(y0 + vSpan).toBeLessThanOrEqual(1);
                const edge = height * 0.5 * Math.hypot(1, lens);
                expect(mid * h - edge).toBeGreaterThan(0);
                expect(mid * h + edge).toBeLessThan(0.72 * h);
                expect(
                    displayGeometry(w * 2, h * 2, x, y, mobile, x === 1672, h)
                ).toMatchObject({ texWidth, vSpan, x0, y0, mid });
            }
        }
    );
    it("frames the wheel away from the right-hand avatar on a phone", () => {
        const { x0, texWidth } = displayGeometry(
            393,
            852,
            1672,
            941,
            true,
            true,
            852
        );
        const wheel = (0.61 - x0) / texWidth;
        expect(wheel).toBeGreaterThan(0.25);
        expect(wheel).toBeLessThan(0.55);
    });
});
