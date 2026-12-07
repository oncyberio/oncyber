import { weldByPlace } from "./mesh";
import { fitSimilarity, randomWeights, shapePerson } from "./person";
import type { PersonData } from "./person";

describe("fitSimilarity", () => {
    it("finds the scale, turn and shift between two sets of points", () => {
        const from = new Float32Array([
            0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 5, 1, 1, 1,
        ]);
        // Turn a quarter about the up axis, grow by half, shift.
        const to = new Float32Array(from.length);
        for (let i = 0; i < from.length; i += 3) {
            to[i] = 1.5 * from[i + 2] + 10;
            to[i + 1] = 1.5 * from[i + 1] - 4;
            to[i + 2] = -1.5 * from[i] + 7;
        }
        const f = fitSimilarity(from, to, [0, 1, 2, 3, 4]);
        expect(f.scale).toBeCloseTo(1.5, 4);
        const expected = [0, 0, 1, 0, 1, 0, -1, 0, 0];
        f.turn.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 4));
        for (let i = 0; i < from.length; i += 3) {
            for (let c = 0; c < 3; c++) {
                let v = f.to[c];
                for (let k = 0; k < 3; k++)
                    v +=
                        f.scale * f.turn[c * 3 + k] * (from[i + k] - f.from[k]);
                expect(v).toBeCloseTo(to[i + c], 3);
            }
        }
    });
});

/**
 * Two head vertices over a body of four: the first head vertex is free,
 * the second rides on the body's first triangle. One head mode lifts
 * the head, one body mode lifts the whole body.
 */
function tiny(): PersonData {
    const neutral = new Float32Array([
        0, 10, 0, 0, 5, 0, -1, 0, -1, 1, 0, -1, 0, 0, 2, 0, 3, 0,
    ]);
    const lift = (count: number) => {
        const m = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) m[i * 3 + 1] = 1;
        return m;
    };
    return {
        meta: { nSrc: 6, nRender: 6, groups: [] },
        neutral,
        src: new Uint32Array([0, 1, 2, 3, 4, 5]),
        uv: new Float32Array(12),
        index: new Uint32Array([2, 3, 4]),
        weld: weldByPlace(neutral),
        nHead: 2,
        headIdentity: lift(2),
        bodyIdentity: lift(4),
        headModes: 1,
        bodyModes: 1,
        band: new Uint32Array([1, 2, 3, 4]),
        bandWeights: new Float32Array([0.25, 0.25, 0.5, 1]),
        anchors: new Uint32Array([2, 3, 4, 5]),
        regions: { names: [], values: new Float32Array(0) },
        eyes: { left: [0, 1], right: [1, 2] },
    };
}

describe("shapePerson", () => {
    it("rests the neck's skin on the body", () => {
        const p = shapePerson(tiny(), [], []);
        expect([...p.subarray(0, 3)]).toEqual([0, 10, 0]);
        // A quarter of each of two corners and half of the third.
        expect(p[3]).toBeCloseTo(0);
        expect(p[4]).toBeCloseTo(0);
        expect(p[5]).toBeCloseTo(0.5);
    });

    it("moves the head by its own modes", () => {
        const p = shapePerson(tiny(), [2], []);
        expect(p[1]).toBeCloseTo(12);
    });

    it("carries the head with the body", () => {
        const p = shapePerson(tiny(), [], [3]);
        expect(p[1]).toBeCloseTo(13);
        expect(p[4]).toBeCloseTo(3);
        expect(p[2 * 3 + 1]).toBeCloseTo(3);
    });
});

describe("randomWeights", () => {
    it("gives the same weights for the same seed", () => {
        expect(randomWeights(7, 5)).toEqual(randomWeights(7, 5));
        expect(randomWeights(7, 5)).not.toEqual(randomWeights(8, 5));
    });

    it("stays near the spread asked for", () => {
        const w = randomWeights(3, 4000, 0.5);
        const mean = w.reduce((t, v) => t + v, 0) / w.length;
        const sd = Math.sqrt(
            w.reduce((t, v) => t + (v - mean) ** 2, 0) / w.length
        );
        expect(mean).toBeCloseTo(0, 1);
        expect(sd).toBeCloseTo(0.5, 1);
    });
});
