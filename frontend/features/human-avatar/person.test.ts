import { weldByPlace } from "./mesh";
import {
    fitSimilarity,
    loadPerson,
    placeJoints,
    randomWeights,
    sampleBody,
    sampleHead,
    shapePerson,
} from "./person";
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
        headIdentity: new Int16Array(lift(2)),
        headIdentityScale: new Float32Array([1]),
        bodyIdentity: lift(4),
        headModes: 1,
        bodyModes: 1,
        band: new Uint32Array([1, 2, 3, 4]),
        bandWeights: new Float32Array([0.25, 0.25, 0.5, 1]),
        anchors: new Uint32Array([2, 3, 4, 5]),
        regions: { names: [], values: new Float32Array(0) },
        eyes: { left: [0, 1], right: [1, 2] },
        joints: [{ name: "root", parent: -1, at: [0, 0, 0] }],
        skinJoints: new Uint8Array(24),
        skinWeights: new Float32Array(24),
        expressions: {
            names: ["aa"],
            moves: new Float32Array([0, 0, 1, 0, 0, 0]),
        },
        // One layer of three inputs (one random number, two labels) to
        // one output: the output is the first label.
        identityDecoder: {
            latent: 1,
            genders: ["female"],
            ancestries: ["asian"],
            layers: [[3, 1]],
            weights: new Float32Array([0, 2, 0, 0.5]),
        },
        hairTile: [0, 0, 1, 1],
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

describe("shapePerson with an expression", () => {
    it("adds the expression's move to the head", () => {
        const p = shapePerson(tiny(), [], [], { aa: 0.5 });
        expect(p[2]).toBeCloseTo(0.5);
        expect(p[1]).toBeCloseTo(10);
    });
});

describe("sampleHead", () => {
    it("runs the labels through the network", () => {
        const w = sampleHead(tiny(), {
            gender: "female",
            ancestry: "asian",
            seed: 4,
            // The weight at which the slimming of the first mode is nil.
            weight: 1.2,
        });
        expect(w.length).toBe(1);
        expect(w[0]).toBeCloseTo(2.5, 5);
    });

    it("slims the first mode for a lean head", () => {
        const kind = { gender: "female", ancestry: "asian", seed: 4 } as const;
        const lean = sampleHead(tiny(), { ...kind, weight: -1 });
        const heavy = sampleHead(tiny(), { ...kind, weight: 1 });
        expect(lean[0]).toBeGreaterThan(heavy[0]);
    });
});

describe("sampleBody", () => {
    it("sets weight, sex and muscle on the first three modes", () => {
        const man = sampleBody({ gender: "male", weight: 1, muscle: 1 });
        const woman = sampleBody({ gender: "female", weight: -1, muscle: 0 });
        expect(man[0]).toBeGreaterThan(woman[0]);
        expect(man[1]).toBeLessThan(0);
        expect(woman[1]).toBeGreaterThan(0);
        expect(man[2]).toBeLessThan(woman[2]);
        expect(sampleBody({ gender: "male", seed: 3 })).toEqual(
            sampleBody({ gender: "male", seed: 3 })
        );
    });
});

describe("placeJoints", () => {
    it("moves a joint with the skin round it", () => {
        const data = tiny();
        // Every vertex is carried by the one joint.
        data.skinWeights.fill(0);
        for (let v = 0; v < 6; v++) data.skinWeights[v * 4] = 1;
        data.joints = [
            { name: "root", parent: -1, at: [0, 0, 0] },
            { name: "tip", parent: 0, at: [0, 4, 0] },
        ];
        const moved = new Float32Array(data.neutral);
        for (let v = 0; v < 6; v++) moved[v * 3 + 1] += 2;
        const at = placeJoints(data, moved);
        expect(at[4]).toBeCloseTo(6);
        expect(at[3]).toBeCloseTo(0);
    });
});

describe("loadPerson", () => {
    it("gives the head-to-body strip texels of its own", async () => {
        const files: Record<string, ArrayBufferView> = {
            "neutral.bin": new Float32Array(12),
            "src.bin": new Uint32Array([0, 1, 2, 3]),
            "uv.bin": new Float32Array([
                0.6, 0.1, 0.6, 0.2, 0.1, 0.9, 0.2, 0.9,
            ]),
            // One triangle with corners on both sides of the join.
            "index.bin": new Uint32Array([0, 2, 3]),
        };
        const meta = {
            nSrc: 4,
            nRender: 4,
            nHead: 2,
            groups: [{ name: "M_Face", start: 0, count: 3 }],
            identities: { head: 0, body: 0 },
            regions: [],
            eyes: { left: [0, 1], right: [1, 2] },
            joints: [],
            expressions: [],
            identityDecoder: {
                latent: 0,
                genders: [],
                ancestries: [],
                layers: [],
            },
            hairTile: [0, 0, 0, 0],
            stripTile: [0, 0, 0.2, 0.2],
        };
        const data = await loadPerson(async (name) => {
            const file =
                name === "meta.json"
                    ? new TextEncoder().encode(JSON.stringify(meta))
                    : files[name];
            const copy = new ArrayBuffer(file?.byteLength ?? 0);
            if (file)
                new Uint8Array(copy).set(
                    new Uint8Array(
                        file.buffer,
                        file.byteOffset,
                        file.byteLength
                    )
                );
            return copy;
        });
        expect(data.meta.nRender).toBe(7);
        expect([...data.index]).toEqual([4, 5, 6]);
        expect([...data.src.subarray(4)]).toEqual([0, 2, 3]);
        for (const c of data.uv.subarray(8)) {
            expect(c).toBeGreaterThanOrEqual(0);
            expect(c).toBeLessThanOrEqual(0.2);
        }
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
