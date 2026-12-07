/**
 * What is worked out on a shaped head before it is drawn: where blood
 * shows, creases, the lips, where brows and scalp hair grow, the lids'
 * shadow on the eyes, and the lashes (hairs grown from the lids' edge).
 * All of it follows the head's shape: nothing is painted.
 */
import type { MeshData } from "./mesh";

export interface Regions {
    names: string[];
    values: Float32Array;
}

export interface FaceMaps {
    /** x bend (1/mm), y blood, z lips, w hollow (skin) or lid shadow (eyes). */
    zones: Float32Array;
    /** x along the brow (cm), y across it (cm), z brow strength, w scalp. */
    hairs: Float32Array;
    /** How much hair grows at a place on the head's outside, 0 to 1. */
    scalp: (x: number, y: number, z: number) => number;
    lashes: {
        position: Float32Array;
        normal: Float32Array;
        uv: Float32Array;
        index: Uint32Array;
        /** Two a lash vertex: the lid vertices its hair grows between. */
        roots: Uint32Array;
        /** One a lash vertex: how far from the first root to the second. */
        rootMix: Float32Array;
    };
}

interface Topology {
    neighbours: number[][];
}

function topology(data: MeshData): Topology {
    const sets: Set<number>[] = Array.from(
        { length: data.meta.nSrc },
        () => new Set()
    );
    const { index, src, weld } = data;
    for (let t = 0; t < index.length; t += 3) {
        const a = weld[src[index[t]]];
        const b = weld[src[index[t + 1]]];
        const c = weld[src[index[t + 2]]];
        sets[a].add(b).add(c);
        sets[b].add(a).add(c);
        sets[c].add(a).add(b);
    }
    return { neighbours: sets.map((s) => [...s]) };
}

function soften(
    data: MeshData,
    topo: Topology,
    m: Float32Array,
    rounds: number
) {
    const count = data.meta.nSrc;
    for (let round = 0; round < rounds; round++) {
        const next = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const nb = topo.neighbours[i];
            if (!nb.length) {
                next[i] = m[i];
                continue;
            }
            let s = 0;
            for (const j of nb) s += m[j];
            next[i] = 0.5 * m[i] + (0.5 * s) / nb.length;
        }
        m.set(next);
    }
    for (let i = 0; i < count; i++) m[i] = m[data.weld[i]];
}

/** Signed bend at each vertex in 1/mm: above zero a bump, below a crease. */
function bend(
    data: MeshData,
    topo: Topology,
    p: Float32Array,
    n: Float32Array
) {
    const count = data.meta.nSrc;
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        const nb = topo.neighbours[i];
        let s = 0;
        let c = 0;
        for (const j of nb) {
            const dx = p[j * 3] - p[i * 3];
            const dy = p[j * 3 + 1] - p[i * 3 + 1];
            const dz = p[j * 3 + 2] - p[i * 3 + 2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < 1e-10) continue;
            s +=
                ((n[j * 3] - n[i * 3]) * dx +
                    (n[j * 3 + 1] - n[i * 3 + 1]) * dy +
                    (n[j * 3 + 2] - n[i * 3 + 2]) * dz) /
                d2;
            c++;
        }
        out[i] = c ? s / c / 10 : 0;
    }
    for (let i = 0; i < count; i++) out[i] = out[data.weld[i]];
    return out;
}

const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/**
 * Where hair grows on a head, as a rule any place can be asked of: 1
 * well inside the hairline, 0 outside it.
 */
function scalpField(
    p: Float32Array,
    exterior: ArrayLike<number>,
    eyeLevel: number,
    half: number
) {
    let top = -1e9;
    let back = 1e9;
    let front = -1e9;
    // Measured on the skull and face alone: the neck's skin goes where
    // the body puts it, which says nothing about the head.
    for (let i = 0; i < exterior.length; i++) {
        if (!exterior[i] || p[i * 3 + 1] < eyeLevel - half * 2.2) continue;
        top = Math.max(top, p[i * 3 + 1]);
        front = Math.max(front, p[i * 3 + 2]);
        if (p[i * 3 + 1] > eyeLevel - half * 0.6)
            back = Math.min(back, p[i * 3 + 2]);
    }
    const height = top - eyeLevel; // eye to crown
    const depth = front - back;
    return (px: number, py: number, pz: number) => {
        const y = (py - eyeLevel) / height;
        const z = (pz - back) / depth; // 0 back, 1 front
        const side = Math.abs(px) / (half * 2.4);
        // The line's height at this depth.
        let line: number;
        if (z > 0.8)
            line =
                0.56 +
                0.05 * smooth(0.5, 1.0, side) -
                0.04 * smooth(0.35, 0, side);
        else if (z > 0.52)
            // Down past the temple to the ear's top.
            line =
                0.56 -
                (0.56 - 0.05) * smooth(0.8, 0.6, z) +
                0.05 * smooth(0.5, 1.0, side) * smooth(0.6, 0.8, z);
        else if (z > 0.34) line = 0.05 + 0.04 * smooth(0.52, 0.34, z);
        else line = 0.09 - 0.75 * smooth(0.34, 0.08, z);
        return smooth(line - 0.03, line + 0.05, y);
    };
}

export interface FaceOptions {
    /** Hair on the scalp: 0 none (shaved), 1 cropped. */
    scalp: number;
    /** Lashes' length, 1 as most people's. */
    lashes: number;
}

export function faceMaps(
    data: MeshData,
    regions: Regions,
    p: Float32Array,
    n: Float32Array,
    eyeRanges: { left: [number, number]; right: [number, number] },
    options: FaceOptions = { scalp: 1, lashes: 1 }
): FaceMaps {
    const count = data.meta.nSrc;
    const region = (name: string) => {
        const k = regions.names.indexOf(name);
        return regions.values.subarray(k * count, (k + 1) * count);
    };
    const topo = topology(data);
    const zones = new Float32Array(count * 4);
    const hairs = new Float32Array(count * 4);
    const skin = region("skin");
    const exterior = region("skin_exterior");

    // Bend and creases.
    const k = bend(data, topo, p, n);
    const hollow = new Float32Array(count);
    const round = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        round[i] = Math.abs(k[i]);
        hollow[i] = Math.min(1, Math.max(0, -k[i] * 6));
    }
    soften(data, topo, round, 2);
    soften(data, topo, hollow, 1);

    // Blood nearer the surface: cheeks, nose, ears, chin.
    const blood = new Float32Array(count);
    const add = (name: string, w: number) => {
        const r = region(name);
        for (let i = 0; i < count; i++) blood[i] += r[i] * w;
    };
    add("left_cheek_region", 0.5);
    add("right_cheek_region", 0.5);
    add("left_zygomatic_region", 0.7);
    add("right_zygomatic_region", 0.7);
    add("left_infraorbital_region", 0.35);
    add("right_infraorbital_region", 0.35);
    add("nose_region", 0.5);
    add("ears", 0.8);
    add("chin_region", 0.25);
    soften(data, topo, blood, 6);

    const lips = new Float32Array(count);
    const upper = region("upper_lip");
    const lower = region("lower_lip");
    for (let i = 0; i < count; i++) lips[i] = Math.max(upper[i], lower[i]);

    // The eyes' centres, from the eyeballs.
    const centre = (from: number, to: number) => {
        const c = [0, 0, 0];
        for (let i = from; i < to; i++)
            for (let a = 0; a < 3; a++) c[a] += p[i * 3 + a] / (to - from);
        return c;
    };
    const eyes = [centre(...eyeRanges.left), centre(...eyeRanges.right)];
    const eyeLevel = (eyes[0][1] + eyes[1][1]) / 2;
    const half = Math.abs(eyes[0][0] - eyes[1][0]) / 2; // half the distance between the eyes

    // Brows: a line over each eye, set by the eye and laid on the skin.
    // Points of the line as (out from the eye's centre, up from it), in
    // parts of half the distance between the eyes.
    const browLine: [number, number][] = [
        [-0.68, 0.5],
        [-0.3, 0.63],
        [0.15, 0.72],
        [0.55, 0.74],
        [0.9, 0.62],
        [1.12, 0.44],
    ];
    // Every vertex gets its place by the nearer brow, so the values run
    // smoothly over the whole head and nothing shows between vertices;
    // z fades the brows out behind the face.
    const browDistance = new Float32Array(count).fill(1e9);
    for (let e = 0; e < 2; e++) {
        const sign = eyes[e][0] > 0 ? 1 : -1;
        const pts = browLine.map(([x, y]) => [
            eyes[e][0] + sign * x * half,
            eyes[e][1] + y * half,
        ]);
        const lengths = [0];
        for (let s = 1; s < pts.length; s++)
            lengths.push(
                lengths[s - 1] +
                    Math.hypot(
                        pts[s][0] - pts[s - 1][0],
                        pts[s][1] - pts[s - 1][1]
                    )
            );
        for (let i = 0; i < count; i++) {
            const x = p[i * 3];
            const y = p[i * 3 + 1];
            // Nearest point of the line, seen from the front.
            let best = 1e9;
            let along = 0;
            let across = 0;
            for (let s = 0; s + 1 < pts.length; s++) {
                const ax = pts[s][0];
                const ay = pts[s][1];
                const bx = pts[s + 1][0] - ax;
                const by = pts[s + 1][1] - ay;
                const l2 = bx * bx + by * by;
                let t = ((x - ax) * bx + (y - ay) * by) / l2;
                // Past the ends the line goes on straight.
                if (s > 0) t = Math.max(0, t);
                if (s + 2 < pts.length) t = Math.min(1, t);
                const dx = x - (ax + bx * t);
                const dy = y - (ay + by * t);
                // Which brow and which stretch is nearest is judged on
                // the line itself, not on where it would go on to.
                const c = Math.min(1, Math.max(0, t));
                const d = Math.hypot(x - (ax + bx * c), y - (ay + by * c));
                if (d < best) {
                    best = d;
                    along = lengths[s] + t * Math.sqrt(l2);
                    across = (bx * dy - by * dx) / Math.sqrt(l2);
                }
            }
            if (best >= browDistance[i]) continue;
            browDistance[i] = best;
            hairs[i * 4] = along;
            hairs[i * 4 + 1] = across * sign;
            hairs[i * 4 + 2] =
                lengths[lengths.length - 1] *
                smooth(eyes[e][2] - 6, eyes[e][2] - 4, p[i * 3 + 2]);
        }
    }

    // Scalp: above a line that runs from the forehead's top down past
    // the temple, over the ear and down to the nape.
    const scalp = scalpField(p, exterior, eyeLevel, half);
    if (options.scalp > 0) {
        const ears = region("ears");
        for (let i = 0; i < count; i++) {
            if (!exterior[i] || ears[i] > 0) continue;
            hairs[i * 4 + 3] =
                scalp(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) * options.scalp;
        }
    }

    for (let i = 0; i < count; i++) {
        zones[i * 4] = round[i];
        zones[i * 4 + 1] = blood[i];
        zones[i * 4 + 2] = lips[i];
        zones[i * 4 + 3] = skin[i] ? hollow[i] : 0;
    }

    // Lids: the ring of skin that meets each eye's socket.
    const socket = region("eye_sockets");
    const rings: number[][] = [[], []];
    for (let i = 0; i < count; i++) {
        if (!skin[i] || socket[i] || data.weld[i] !== i) continue;
        if (topo.neighbours[i].some((j) => socket[j] > 0))
            rings[p[i * 3] > 0 === eyes[0][0] > 0 ? 0 : 1].push(i);
    }
    // The lids' edges are wet and in the lashes' shade.
    for (const ring of rings)
        for (const i of ring)
            zones[i * 4 + 3] = Math.max(zones[i * 4 + 3], 0.75);
    for (let i = 0; i < count; i++)
        zones[i * 4 + 3] = zones[data.weld[i] * 4 + 3];
    // The lids' shadow on each eyeball: darker close under the lid.
    const ranges = [eyeRanges.left, eyeRanges.right];
    for (let e = 0; e < 2; e++) {
        for (let i = ranges[e][0]; i < ranges[e][1]; i++) {
            let d = 1e9;
            let above = 0;
            for (const r of rings[e]) {
                const dd = Math.hypot(
                    p[r * 3] - p[i * 3],
                    p[r * 3 + 1] - p[i * 3 + 1],
                    p[r * 3 + 2] - p[i * 3 + 2]
                );
                if (dd < d) {
                    d = dd;
                    above = p[r * 3 + 1] - p[i * 3 + 1];
                }
            }
            // The upper lid shades further than the lower.
            const reach = above > 0 ? 0.42 : 0.2;
            zones[i * 4 + 3] = 1 - smooth(0, reach, d);
        }
    }

    // Lashes: hairs from the ring, out and curling up (upper) or down.
    const position: number[] = [];
    const normal: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    const roots: number[] = [];
    const rootMix: number[] = [];
    let seed = 12345;
    const random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    for (let e = 0; e < 2; e++) {
        const c = eyes[e];
        const ring = rings[e];
        if (ring.length < 8) continue;
        // In order round the eye.
        const angle = (i: number) =>
            Math.atan2(p[i * 3 + 1] - c[1], p[i * 3] - c[0]);
        ring.sort((a, b) => angle(a) - angle(b));
        let minX = 1e9;
        let maxX = -1e9;
        for (const i of ring) {
            minX = Math.min(minX, p[i * 3]);
            maxX = Math.max(maxX, p[i * 3]);
        }
        const inner = c[0] > 0 ? minX : maxX; // toward the nose
        const width = maxX - minX;
        for (let s = 0; s < ring.length; s++) {
            const a = ring[s];
            const b = ring[(s + 1) % ring.length];
            const mid = [0, 1, 2].map((k) => (p[a * 3 + k] + p[b * 3 + k]) / 2);
            const upperLid = mid[1] > c[1] + 0.02 * width;
            // None by the nose's corner; fewer and shorter below.
            const fromInner = Math.abs(mid[0] - inner) / width;
            const fromOuter = 1 - fromInner;
            if (fromInner < (upperLid ? 0.14 : 0.22) || fromOuter < 0.03)
                continue;
            const span = Math.hypot(
                p[b * 3] - p[a * 3],
                p[b * 3 + 1] - p[a * 3 + 1],
                p[b * 3 + 2] - p[a * 3 + 2]
            );
            const per = Math.max(1, Math.round(span * (upperLid ? 34 : 16)));
            for (let h = 0; h < per; h++) {
                const t = (h + random()) / per;
                const root = [0, 1, 2].map(
                    (k) => p[a * 3 + k] + (p[b * 3 + k] - p[a * 3 + k]) * t
                );
                const tangent = [0, 1, 2].map(
                    (k) => (p[b * 3 + k] - p[a * 3 + k]) / span
                );
                // Out from the eye, mostly forward.
                let out = [
                    root[0] - c[0],
                    root[1] - c[1],
                    root[2] - c[2] + 0.9,
                ];
                const ol = Math.hypot(out[0], out[1], out[2]);
                out = out.map((v) => v / ol);
                // Fan outward toward the outer corner.
                const fan = (fromInner - 0.45) * 0.9 * (c[0] > 0 ? 1 : -1);
                out[0] += fan + (random() - 0.5) * 0.25;
                const curl = upperLid ? 1 : -1;
                const longest = upperLid ? 0.95 : 0.55;
                const length =
                    options.lashes *
                    longest *
                    (0.55 +
                        0.45 *
                            Math.sin(Math.PI * Math.min(1, fromInner * 1.15))) *
                    (0.75 + 0.25 * random());
                const base = position.length / 3;
                const steps = 4;
                const half = 0.0075;
                for (let q = 0; q <= steps; q++) {
                    const u = q / steps;
                    // Out, then curling up (or down).
                    const reachOut = length * (u - 0.25 * u * u);
                    const lift = curl * length * (0.75 * u * u - 0.12 * u);
                    const at = [
                        root[0] + out[0] * reachOut,
                        root[1] + out[1] * reachOut + lift,
                        root[2] + out[2] * reachOut,
                    ];
                    const w = half * (1 - 0.85 * u);
                    position.push(
                        at[0] - tangent[0] * w,
                        at[1] - tangent[1] * w,
                        at[2] - tangent[2] * w
                    );
                    position.push(
                        at[0] + tangent[0] * w,
                        at[1] + tangent[1] * w,
                        at[2] + tangent[2] * w
                    );
                    roots.push(a, b, a, b);
                    rootMix.push(t, t);
                    normal.push(0, curl, 0.3, 0, curl, 0.3);
                    uvs.push(0, u, 1, u);
                    if (q < steps) {
                        const v = base + q * 2;
                        index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
                    }
                }
            }
        }
    }
    return {
        zones,
        hairs,
        scalp,
        lashes: {
            position: new Float32Array(position),
            normal: new Float32Array(normal),
            uv: new Float32Array(uvs),
            index: new Uint32Array(index),
            roots: new Uint32Array(roots),
            rootMix: new Float32Array(rootMix),
        },
    };
}
