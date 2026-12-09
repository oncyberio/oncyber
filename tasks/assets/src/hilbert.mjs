// Metric depth as an RGB picture, and back.
//
// Nano Banana 3's metric depth map walks the RGB cube along seven edges,
// black (0 m) to white (infinitely far), in this order: black, red, yellow,
// green, cyan, blue, magenta, white. Where a pixel sits along that walk is
// f in [0, 1), and f is metric depth through Barron's power transform with
// lambda = -3 and c = 10/3, which is f = 1 - (1 + d / 10)^-2.
//
// Ported from hilbertmap by Massimiliano Viola (MIT licence,
// https://pypi.org/project/hilbertmap/, version 0.1.3): the vertex order,
// the edge projection and the transform are the same.

export const VERTICES = [
    [0, 0, 0], // black
    [1, 0, 0], // red
    [1, 1, 0], // yellow
    [0, 1, 0], // green
    [0, 1, 1], // cyan
    [0, 0, 1], // blue
    [1, 0, 1], // magenta
    [1, 1, 1], // white
];
export const SEGMENTS = VERTICES.length - 1;
export const LAMBDA = -3;
export const C = 10 / 3;

/** Metric depth (m) to position along the walk, in [0, 1). */
export function depthToF(d, lam = LAMBDA, c = C) {
    return 1 - Math.pow(1 - d / (lam * c), lam + 1);
}

/** Position along the walk to metric depth (m). f = 1 is infinitely far. */
export function fToDepth(f, lam = LAMBDA, c = C) {
    if (f >= 1) return Infinity;
    return lam * c * (1 - Math.pow(1 - f, 1 / (lam + 1)));
}

/** RGB in [0, 1] at position f along the walk. */
export function walk(f, out = [0, 0, 0]) {
    const s = Math.min(Math.max(f, 0), 1) * SEGMENTS;
    const k = Math.min(Math.floor(s), SEGMENTS - 1);
    const t = s - k;
    const a = VERTICES[k];
    const b = VERTICES[k + 1];
    out[0] = a[0] + t * (b[0] - a[0]);
    out[1] = a[1] + t * (b[1] - a[1]);
    out[2] = a[2] + t * (b[2] - a[2]);
    return out;
}

/**
 * The walk position nearest an RGB colour (each in [0, 1]), and how far the
 * colour is from the walk (0 on it; a blended edge pixel sits off it).
 */
export function project(r, g, b) {
    let best = Infinity;
    let bestF = 0;
    for (let k = 0; k < SEGMENTS; k++) {
        const a = VERTICES[k];
        const e = VERTICES[k + 1];
        // Every edge is one unit long along one axis.
        const ex = e[0] - a[0];
        const ey = e[1] - a[1];
        const ez = e[2] - a[2];
        let t = (r - a[0]) * ex + (g - a[1]) * ey + (b - a[2]) * ez;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = r - (a[0] + t * ex);
        const dy = g - (a[1] + t * ey);
        const dz = b - (a[2] + t * ez);
        const dist = dx * dx + dy * dy + dz * dz;
        if (dist < best) {
            best = dist;
            bestF = (k + t) / SEGMENTS;
        }
    }
    return { f: bestF, off: Math.sqrt(best) };
}

/** An 8-bit RGB(A) image to metric depth (m) and off-walk distance per pixel. */
export function decodeDepthImage({ data, width, height, channels }) {
    const n = width * height;
    const depth = new Float32Array(n);
    const off = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const o = i * channels;
        const p = project(data[o] / 255, data[o + 1] / 255, data[o + 2] / 255);
        depth[i] = fToDepth(p.f);
        off[i] = p.off;
    }
    return { depth, off, width, height };
}

/** Metric depth (m) to an 8-bit RGB image along the walk (for tests and previews). */
export function encodeDepthImage(depth, width, height) {
    const data = new Uint8Array(width * height * 3);
    const rgb = [0, 0, 0];
    for (let i = 0; i < width * height; i++) {
        walk(depthToF(depth[i]), rgb);
        data[i * 3] = Math.round(rgb[0] * 255);
        data[i * 3 + 1] = Math.round(rgb[1] * 255);
        data[i * 3 + 2] = Math.round(rgb[2] * 255);
    }
    return { data, width, height, channels: 3 };
}
