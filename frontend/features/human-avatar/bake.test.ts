import { bakeFur, bakeLocks } from "./bake";
import { skinTone, toSrgb8 } from "./tone";

describe("skinTone", () => {
    it("darkens with melanin and reddens with blood", () => {
        const fair = skinTone(0.1, 0.4);
        const dark = skinTone(0.9, 0.4);
        expect(dark[0]).toBeLessThan(fair[0]);
        const flushed = skinTone(0.1, 0.9);
        expect(flushed[0] / flushed[1]).toBeGreaterThan(fair[0] / fair[1]);
    });

    it("stores linear values as picture steps", () => {
        expect(toSrgb8(0)).toBe(0);
        expect(toSrgb8(1)).toBe(255);
        expect(toSrgb8(0.2140411)).toBe(127);
    });
});

describe("bakeFur", () => {
    it("repeats: its edges meet", () => {
        const size = 64;
        const fur = bakeFur(false, size);
        expect(fur.length).toBe(size * size * 4);
        // Hair tips straddle the edge, so both sides hold tall and short.
        let solidLeft = 0;
        let solidRight = 0;
        for (let y = 0; y < size; y++) {
            if (fur[(y * size + 0) * 4 + 3] > 128) solidLeft++;
            if (fur[(y * size + size - 1) * 4 + 3] > 128) solidRight++;
        }
        expect(solidLeft).toBeGreaterThan(0);
        expect(solidRight).toBeGreaterThan(0);
        expect(Math.abs(solidLeft - solidRight)).toBeLessThan(size / 2);
    });
});

describe("bakeLocks", () => {
    it("is solid at the root and thin at the tip", () => {
        const width = 180;
        const height = 64;
        const locks = bakeLocks(width, height);
        const solid = (y: number) => {
            let n = 0;
            for (let x = 0; x < width; x++)
                if (locks[(y * width + x) * 4 + 3] > 128) n++;
            return n;
        };
        expect(solid(2)).toBeGreaterThan(solid(height - 2));
    });
});
