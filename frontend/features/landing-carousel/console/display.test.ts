import { gameScreen, HOME_GAME_IDS } from "./catalog";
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
        "never stretches a cover one way at %d x %d",
        (w: number, h: number, mobile: boolean) => {
            for (const [x, y] of [
                [1280, 720],
                [1024, 420],
                [800, 800],
                [700, 1100],
                [2560, 720],
                [3456, 960],
            ]) {
                const focus = x === 3456 ? ([0.5, 0.36] as const) : undefined;
                const layout = displayGeometry(w, h, x, y, mobile, focus, h);
                const { texWidth, vSpan, x0, y0, height, mid, lens } = layout;
                const across = (texWidth * x) / ((w * layout.span) / lens);
                const down = (vSpan * y) / height;
                expect(across / down).toBeCloseTo(1, 5);
                // Fill the screen, or show at least this much of a tall cover.
                if (texWidth > 1.00001) expect(vSpan).toBeCloseTo(0.36, 5);
                else {
                    expect(x0).toBeGreaterThanOrEqual(-0.00001);
                    expect(x0 + texWidth).toBeLessThanOrEqual(1.00001);
                }
                expect(y0).toBeGreaterThanOrEqual(0);
                expect(y0 + vSpan).toBeLessThanOrEqual(1);
                const edge = height * 0.5 * Math.hypot(1, lens);
                expect(mid * h - edge).toBeGreaterThan(0);
                expect(mid * h + edge).toBeLessThan(0.72 * h);
                expect(
                    displayGeometry(w * 2, h * 2, x, y, mobile, focus, h)
                ).toMatchObject({ texWidth, vSpan, x0, y0, mid });
            }
        }
    );

    it.each([
        [390, 844],
        [1440, 900],
        [1728, 1000],
        [2560, 1440],
    ])("fills a %d x %d window with a game's or Studio's cover", (w, h) => {
        for (const [x, y] of [
            [1280, 720],
            [1024, 420],
        ]) {
            const layout = displayGeometry(w, h, x, y, w < h, undefined, h);
            expect(layout.x0).toBeGreaterThanOrEqual(0);
            expect(layout.texWidth).toBeLessThanOrEqual(1);
        }
    });

    it.each([
        [320, 568],
        [393, 852],
        [844, 390],
        [1440, 900],
        [1728, 1000],
        [3440, 1440],
    ])("keeps what a game's picture is about in view at %d x %d", (w, h) => {
        const subjects = {
            // The sign, and Joga3000's striker.
            "luna-luna-1987": [0.43, 0.57, 0.13, 0.24],
            hotfoot: [0.43, 0.53, 0.24, 0.66],
        };
        HOME_GAME_IDS.forEach((id) => {
            const screen = gameScreen("/games/" + id);
            if (!screen) return;
            const { focus } = screen;
            const [left, right, top, bottom] = subjects[id];
            const { x0, y0, texWidth, vSpan } = displayGeometry(
                w,
                h,
                3456,
                960,
                w < h,
                focus,
                h
            );
            expect(x0).toBeLessThan(left);
            expect(x0 + texWidth).toBeGreaterThan(right);
            expect(y0).toBeLessThan(top);
            expect(y0 + vSpan).toBeGreaterThan(bottom);
            // Clear of the avatar, who stands at the right of a phone.
            if (w < h) expect((focus[0] - x0) / texWidth).toBeLessThan(0.46);
        });
    });
});
