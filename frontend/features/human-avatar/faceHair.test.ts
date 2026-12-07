import type { FaceMaps } from "./face";
import { FACE_HAIR_POINTS, browGrowth, growFaceHair } from "./faceHair";
import type { PersonData } from "./person";

describe("browGrowth", () => {
    it("is full along the brow's middle and nothing off it", () => {
        expect(browGrowth(2, 0, 4)).toBeCloseTo(1);
        expect(browGrowth(2, 1, 4)).toBe(0);
        expect(browGrowth(-0.5, 0, 4)).toBe(0);
        expect(browGrowth(4.5, 0, 4)).toBe(0);
        // Off the face there is no brow at all.
        expect(browGrowth(2, 0, 0)).toBe(0);
    });

    it("narrows toward the tail", () => {
        expect(browGrowth(1.2, 0.25, 4)).toBeGreaterThan(
            browGrowth(3.6, 0.25, 4)
        );
    });
});

/**
 * A flat piece of skin facing forward, a brow four centimetres long
 * laid along x from x = 0, its middle line at y = 0.
 */
function patch() {
    const across = 21;
    const up = 9;
    const p: number[] = [];
    const n: number[] = [];
    const hairs: number[] = [];
    for (let j = 0; j < up; j++)
        for (let i = 0; i < across; i++) {
            const x = -0.5 + (i / (across - 1)) * 5;
            const y = -1 + (j / (up - 1)) * 2;
            p.push(x, y, 0);
            n.push(0, 0, 1);
            hairs.push(x, y, 4, 0);
        }
    const index: number[] = [];
    for (let j = 0; j + 1 < up; j++)
        for (let i = 0; i + 1 < across; i++) {
            const a = j * across + i;
            index.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
        }
    const count = p.length / 3;
    const data = {
        meta: {
            nSrc: count,
            nRender: count,
            groups: [{ name: "M_Face", start: 0, count: index.length }],
        },
        nHead: count,
        src: Uint32Array.from({ length: count }, (_, i) => i),
        index: new Uint32Array(index),
    } as unknown as PersonData;
    return { data, p: new Float32Array(p), n: new Float32Array(n), hairs };
}

/** One lash as the face maps make it: five pairs, out along z, rising. */
function lash() {
    const position: number[] = [];
    for (let k = 0; k < FACE_HAIR_POINTS; k++)
        position.push(-0.01, k * 0.1, k * 0.2, 0.01, k * 0.1, k * 0.2);
    return new Float32Array(position);
}

describe("growFaceHair", () => {
    const { data, p, n, hairs } = patch();
    const maps = {
        hairs: new Float32Array(hairs),
        lashes: { position: lash() },
    } as unknown as FaceMaps;
    const { brows, lashes } = growFaceHair(data, p, n, maps, {
        brows: 0.5,
        browHairs: 200,
    });
    const P = FACE_HAIR_POINTS;

    it("roots every brow hair on the skin of the brow", () => {
        expect(brows.count).toBe(200);
        expect(brows.points).toBe(P);
        for (let s = 0; s < brows.count; s++) {
            const o = s * P * 3;
            expect(brows.position[o + 2]).toBeCloseTo(0);
            expect(
                browGrowth(brows.position[o], brows.position[o + 1], 4)
            ).toBeGreaterThan(0);
        }
    });

    it("stands hairs up by the nose and lays them along the tail", () => {
        const lean = (from: number, to: number) => {
            let sum = 0;
            let count = 0;
            for (let s = 0; s < brows.count; s++) {
                const o = s * P * 3;
                const x = brows.position[o];
                if (x < from || x > to) continue;
                const tip = o + (P - 1) * 3;
                sum += Math.atan2(
                    brows.position[tip + 1] - brows.position[o + 1],
                    brows.position[tip] - x
                );
                count++;
            }
            return sum / count;
        };
        expect(lean(0, 0.6)).toBeGreaterThan(0.6);
        expect(Math.abs(lean(2.4, 4))).toBeLessThan(0.3);
    });

    it("keeps hairs close over the skin", () => {
        for (let i = 2; i < brows.position.length; i += 3) {
            expect(brows.position[i]).toBeGreaterThan(-0.05);
            expect(brows.position[i]).toBeLessThan(0.4);
        }
    });

    it("makes each lash a hair along its strip's middle", () => {
        expect(lashes.count).toBe(1);
        expect(lashes.position[0]).toBeCloseTo(0);
        const tip = (P - 1) * 3;
        // An upper lash, drawn a little shorter than its strip.
        expect(lashes.position[tip + 1]).toBeCloseTo((P - 1) * 0.1 * 0.8);
        expect(lashes.position[tip + 2]).toBeCloseTo((P - 1) * 0.2 * 0.8);
    });
});
