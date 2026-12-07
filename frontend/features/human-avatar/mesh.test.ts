import { smoothNormals, weldByPlace } from "./mesh";
import type { MeshData } from "./mesh";

/** A square of two triangles lying flat, with one corner doubled. */
function square(): MeshData {
    const neutral = new Float32Array([
        0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1,
    ]);
    return {
        meta: {
            nSrc: 5,
            nRender: 5,
            groups: [{ name: "M_Face", start: 0, count: 6 }],
        },
        neutral,
        src: new Uint32Array([0, 1, 2, 3, 4]),
        uv: new Float32Array(10),
        index: new Uint32Array([0, 2, 1, 0, 3, 4]),
        weld: weldByPlace(neutral),
    };
}

describe("weldByPlace", () => {
    it("points vertices that rest at one place to the first of them", () => {
        expect([...square().weld]).toEqual([0, 1, 2, 3, 2]);
    });
});

describe("smoothNormals", () => {
    it("gives unit normals facing the way the triangles wind", () => {
        const data = square();
        const n = smoothNormals(data, data.neutral);
        for (let i = 0; i < 5; i++) {
            expect(n[i * 3]).toBeCloseTo(0);
            expect(n[i * 3 + 1]).toBeCloseTo(1);
            expect(n[i * 3 + 2]).toBeCloseTo(0);
        }
    });

    it("gives the two sides of a seam the same normal", () => {
        const data = square();
        const p = new Float32Array(data.neutral);
        // Fold the square along its diagonal: lift the far corner.
        p[3 * 3 + 1] = 1;
        const n = smoothNormals(data, p);
        expect([...n.subarray(6, 9)]).toEqual([...n.subarray(12, 15)]);
        expect(Math.hypot(n[6], n[7], n[8])).toBeCloseTo(1);
    });
});
