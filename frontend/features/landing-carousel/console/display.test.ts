/** @jest-environment jsdom */
import { gameScreen, HOME_GAME_IDS } from "./catalog";
import { displayGeometry, drawScreen, screenSize } from "./display";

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
        "fills the screen and never stretches a cover one way at %d x %d",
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
                // As much of the cover as fits, and nothing beside it.
                expect(Math.max(texWidth, vSpan)).toBe(1);
                expect(x0).toBeGreaterThanOrEqual(0);
                expect(x0 + texWidth).toBeLessThanOrEqual(1);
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
        [320, 568],
        [393, 852],
        [844, 390],
        [1440, 900],
        [1728, 1000],
        [3440, 1440],
        [5120, 1440],
    ])("keeps what a game's picture is about in view at %d x %d", (w, h) => {
        const subjects = {
            // The sign.
            "luna-luna-1987": [0.43, 0.57, 0.13, 0.24],
            // The name on a board, and the striker with the ball.
            hotfoot: [0.354, 0.522, 0.36, 0.69],
            // The name on the mural, and the player who dunks beside it.
            hoop3000: [0.352, 0.632, 0.37, 0.72],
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

    it("comes closer only in windows that show nearly all of the picture", () => {
        const at = (w: number, h: number, closer?: number) => {
            const focus = [0.5, 0.47, closer] as const;
            return displayGeometry(w, h, 3456, 960, w < h, focus, h);
        };
        const near = at(1440, 900, 1.3);
        expect(near.texWidth).toBeCloseTo(at(1440, 900).texWidth / 1.3, 1);
        expect(near.vSpan / near.texWidth).toBeCloseTo(
            at(1440, 900).vSpan / at(1440, 900).texWidth,
            5
        );
        expect(at(393, 852, 1.3)).toEqual(at(393, 852));
        expect(at(5120, 1440, 1.3)).toEqual(at(5120, 1440));
    });
});

describe("a cover painted without 3D graphics", () => {
    afterEach(() => {
        jest.restoreAllMocks();
        Reflect.deleteProperty(globalThis, "Path2D");
        Reflect.deleteProperty(window, "matchMedia");
    });

    it.each([
        [500, 900],
        [1440, 900],
        [1920, 1080],
    ])("shows what the game is about at %d x %d", (w, h) => {
        const mobile = w < h;
        window.matchMedia = () => ({ matches: mobile } as MediaQueryList);
        const line = { lineTo: jest.fn(), closePath: jest.fn() };
        Object.assign(globalThis, { Path2D: jest.fn(() => line) });
        const drawn: { on: HTMLCanvasElement; args: unknown[] }[] = [];
        jest.spyOn(
            HTMLCanvasElement.prototype,
            "getContext"
        ).mockImplementation(function (this: HTMLCanvasElement) {
            const calls = {
                drawImage: (...args: unknown[]) =>
                    drawn.push({ on: this, args }),
                createLinearGradient: () => ({ addColorStop: jest.fn() }),
            };
            return new Proxy(calls, {
                get: (own, name) => own[name] ?? jest.fn(),
                set: () => true,
            }) as never;
        });
        const { src, focus } = gameScreen("/games/luna-luna-1987");
        const photo = document.createElement("img");
        photo.src = src;
        // The browser chose a file 2048 pixels wide for a slot of this many
        // CSS pixels, and gives the natural size in those.
        const slot = mobile ? w * 1.6 : w;
        Object.defineProperty(photo, "naturalWidth", { value: slot });
        Object.defineProperty(photo, "naturalHeight", { value: slot / 3.6 });
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        expect(drawScreen(canvas, photo, focus, h)).toBe(true);
        const shown = displayGeometry(w, h, 3456, 960, mobile, focus, h);
        const covers = drawn.filter(({ args }) => args[0] === photo);
        expect(covers.length).toBe(2);
        for (const { on, args } of covers) {
            // Whole, so no part of it is asked for in the wrong pixels.
            expect(args).toHaveLength(5);
            const [, x, y, across, down] = args as number[];
            expect(-x / across).toBeCloseTo(shown.x0, 3);
            expect(-y / down).toBeCloseTo(shown.y0, 3);
            expect(on.width / across).toBeCloseTo(shown.texWidth, 3);
            expect(on.height / down).toBeCloseTo(shown.vSpan, 3);
        }
    });
});
