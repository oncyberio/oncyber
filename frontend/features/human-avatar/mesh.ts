/**
 * The mesh a person is drawn from and the arithmetic on it. Lengths are
 * centimetres. A "source" vertex is one place on the body; a "render"
 * vertex is a source vertex with one texture coordinate, so a seam has
 * two render vertices over one source vertex.
 */
export interface MeshMeta {
    nSrc: number;
    nRender: number;
    /** Runs of the index drawn with one material each. */
    groups: { name: string; start: number; count: number }[];
}

export interface MeshData {
    meta: MeshMeta;
    /** Rest positions, three a source vertex. */
    neutral: Float32Array;
    /** For each render vertex, its source vertex. */
    src: Uint32Array;
    uv: Float32Array;
    index: Uint32Array;
    /** For each source vertex, the first source vertex at its place. */
    weld: Uint32Array;
}

/** For each source vertex, the first one that rests at the same place. */
export function weldByPlace(neutral: Float32Array): Uint32Array {
    const count = neutral.length / 3;
    const weld = new Uint32Array(count);
    const seen = new Map<string, number>();
    for (let i = 0; i < count; i++) {
        const key =
            Math.round(neutral[i * 3] * 2000) +
            "," +
            Math.round(neutral[i * 3 + 1] * 2000) +
            "," +
            Math.round(neutral[i * 3 + 2] * 2000);
        const first = seen.get(key);
        if (first === undefined) {
            seen.set(key, i);
            weld[i] = i;
        } else weld[i] = first;
    }
    return weld;
}

/** Smooth normals a source vertex, the same on both sides of a seam. */
export function smoothNormals(data: MeshData, p: Float32Array): Float32Array {
    const n = new Float32Array(p.length);
    const { index, src, weld } = data;
    for (let t = 0; t < index.length; t += 3) {
        const a = src[index[t]] * 3;
        const b = src[index[t + 1]] * 3;
        const c = src[index[t + 2]] * 3;
        const ux = p[b] - p[a];
        const uy = p[b + 1] - p[a + 1];
        const uz = p[b + 2] - p[a + 2];
        const vx = p[c] - p[a];
        const vy = p[c + 1] - p[a + 1];
        const vz = p[c + 2] - p[a + 2];
        const x = uy * vz - uz * vy;
        const y = uz * vx - ux * vz;
        const z = ux * vy - uy * vx;
        for (const v of [a, b, c]) {
            const w = weld[v / 3] * 3;
            n[w] += x;
            n[w + 1] += y;
            n[w + 2] += z;
        }
    }
    for (let i = 0; i < n.length; i += 3) {
        const w = weld[i / 3] * 3;
        const l = Math.hypot(n[w], n[w + 1], n[w + 2]) || 1;
        if (w === i) {
            n[i] /= l;
            n[i + 1] /= l;
            n[i + 2] /= l;
        }
    }
    for (let i = 0; i < n.length; i += 3) {
        const w = weld[i / 3] * 3;
        if (w !== i) {
            n[i] = n[w];
            n[i + 1] = n[w + 1];
            n[i + 2] = n[w + 2];
        }
    }
    return n;
}
