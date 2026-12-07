/**
 * Hair grown on a shaped head, two ways. Short hair is fur: copies of
 * the scalp stacked outward, each showing the hairs that reach that
 * high (a picture of hair tips, cut out). Longer hair is locks: strips
 * that leave the scalp, follow the way the hair is combed, fall under
 * their weight and stay outside the head and shoulders, each drawn
 * with a picture of strands. A style is a few numbers; the same style
 * grows on any head.
 */
import type { PersonData } from "./person";

export interface HairStyle {
    kind: "fur" | "locks";
    /** A hair's length on top of the head, and at the sides and back (cm). */
    length: number;
    sides: number;
    /** How upright hair stands off the scalp: 0 flat, 1 upright. */
    lift: number;
    /** Fur: how many copies of the scalp, and curls in place of hairs. */
    layers?: number;
    curly?: boolean;
    /** Locks: how many, and a lock's width (cm). */
    locks?: number;
    width?: number;
    /** How strongly locks fall as they get longer, 0 to 1. */
    fall?: number;
    /** Combing: 0 out from the crown, 1 from a parting to each side. */
    parted?: number;
    /** Where the parting is across the head, -1 (right) to 1 (left). */
    parting?: number;
    /** How far the front is swept back instead of falling forward, 0 to 1. */
    sweep?: number;
    /** Waves along a lock, and how untidy locks are, 0 to 1. */
    wave?: number;
    messy?: number;
    /**
     * How much of the hair is made, 1 for all: less gives fewer copies of
     * the scalp, and fewer, wider, coarser locks, to draw in numbers.
     */
    detail?: number;
}

export const HAIR_STYLES: Record<string, HairStyle> = {
    buzz: { kind: "fur", length: 0.45, sides: 0.3, lift: 0.8, layers: 5 },
    crop: { kind: "fur", length: 1.5, sides: 0.5, lift: 0.75, layers: 9 },
    curls: {
        kind: "fur",
        length: 3.4,
        sides: 2,
        lift: 1,
        layers: 12,
        curly: true,
    },
    short: {
        kind: "locks",
        length: 7.5,
        sides: 3.2,
        lift: 0.12,
        locks: 620,
        width: 1.7,
        fall: 0.5,
        parted: 0.75,
        parting: 0.45,
        sweep: 0.8,
        wave: 0.2,
        messy: 0.25,
    },
    bob: {
        kind: "locks",
        length: 27,
        sides: 25,
        lift: 0.22,
        locks: 640,
        width: 2.1,
        fall: 0.85,
        parted: 1,
        parting: -0.25,
        sweep: 0.5,
        wave: 0.1,
        messy: 0.12,
    },
    long: {
        kind: "locks",
        length: 46,
        sides: 44,
        lift: 0.22,
        locks: 720,
        width: 2.3,
        fall: 0.9,
        parted: 1,
        parting: 0.1,
        sweep: 0.7,
        wave: 0.3,
        messy: 0.15,
    },
};

export interface Hair {
    kind: "fur" | "locks";
    position: Float32Array;
    normal: Float32Array;
    /** Into the hair's picture (see the baker's two hair pictures). */
    uv: Float32Array;
    /** Four a vertex: a shade, and how tall a hair must be to show. */
    colour: Float32Array;
    /** The scalp vertex each hair vertex is carried with. */
    root: Uint32Array;
    index: Uint32Array;
    /** Fur: how many copies of the scalp, one after another. */
    layers: number;
}

/**
 * The body long hair falls round: the person as hair will mostly be
 * seen, arms down. Hair shaped round arms held out stays flared.
 */
export interface Body {
    p: Float32Array;
    n: Float32Array;
}

export function random(seed: number) {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5;
        s >>>= 0;
        return s / 4294967296;
    };
}

export const unit = (v: number[]) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
};

/** The scalp's extent and the ball that stands in for the skull. */
export function skull(data: PersonData, p: Float32Array, hairs: Float32Array) {
    const lo = [1e9, 1e9, 1e9];
    const hi = [-1e9, -1e9, -1e9];
    for (let v = 0; v < data.nHead; v++) {
        if (hairs[v * 4 + 3] < 0.5) continue;
        for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], p[v * 3 + k]);
            hi[k] = Math.max(hi[k], p[v * 3 + k]);
        }
    }
    const radius = [(hi[0] - lo[0]) / 2, 0, (hi[2] - lo[2]) / 2];
    const centre = [(hi[0] + lo[0]) / 2, 0, (hi[2] + lo[2]) / 2];
    radius[1] = (radius[0] + radius[2]) / 2;
    centre[1] = hi[1] - radius[1];
    return { radius, centre, top: hi[1] };
}

/** How high on the head a place is: 1 on top, 0 low at the sides. */
export function height01(y: number, s: ReturnType<typeof skull>) {
    const h = (y - (s.centre[1] - s.radius[1] * 0.15)) / (s.radius[1] * 0.85);
    return Math.min(1, Math.max(0, h));
}

/**
 * Grows a style on a shaped head. `hairs` is the face maps' (its
 * fourth number says how much hair grows at each vertex).
 */
export function growHair(
    data: PersonData,
    p: Float32Array,
    n: Float32Array,
    hairs: Float32Array,
    style: HairStyle,
    seed = 1,
    body: Body = { p, n }
): Hair {
    return style.kind === "fur"
        ? growFur(data, p, n, hairs, style)
        : growLocks(data, p, n, hairs, style, seed, body);
}

function growFur(
    data: PersonData,
    p: Float32Array,
    n: Float32Array,
    hairs: Float32Array,
    style: HairStyle
): Hair {
    const s = skull(data, p, hairs);
    const group = data.meta.groups[0];
    // The scalp's part of the mesh, with the picture's coordinates.
    const used = new Map<number, number>();
    const verts: number[] = [];
    const tris: number[] = [];
    let cm = 0;
    let across = 0;
    for (let t = group.start; t < group.start + group.count; t += 3) {
        const r = [data.index[t], data.index[t + 1], data.index[t + 2]];
        const v = r.map((i) => data.src[i]);
        if (v.some((i) => i >= data.nHead)) continue;
        if (Math.max(...v.map((i) => hairs[i * 4 + 3])) < 0.15) continue;
        for (const i of r) {
            if (!used.has(i)) {
                used.set(i, verts.length);
                verts.push(i);
            }
            tris.push(used.get(i)!);
        }
        cm += Math.hypot(
            p[v[1] * 3] - p[v[0] * 3],
            p[v[1] * 3 + 1] - p[v[0] * 3 + 1],
            p[v[1] * 3 + 2] - p[v[0] * 3 + 2]
        );
        across += Math.hypot(
            data.uv[r[1] * 2] - data.uv[r[0] * 2],
            data.uv[r[1] * 2 + 1] - data.uv[r[0] * 2 + 1]
        );
    }
    // The picture repeats every so many centimetres of scalp.
    const repeat = cm / Math.max(across, 1e-9) / (style.curly ? 3.2 : 1.3);
    const layers = Math.max(
        2,
        Math.round((style.layers ?? 12) * (style.detail ?? 1))
    );
    const count = verts.length;
    const out: Hair = {
        kind: "fur",
        position: new Float32Array(count * layers * 3),
        normal: new Float32Array(count * layers * 3),
        uv: new Float32Array(count * layers * 2),
        colour: new Float32Array(count * layers * 4),
        root: new Uint32Array(count * layers),
        index: new Uint32Array(tris.length * layers),
        layers,
    };
    for (let i = 0; i < count; i++) {
        const v = data.src[verts[i]];
        const at = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
        const up = [n[v * 3], n[v * 3 + 1], n[v * 3 + 2]];
        // Combed back and down from the forehead.
        const comb = [0, -0.5, -1];
        const o = comb[0] * up[0] + comb[1] * up[1] + comb[2] * up[2];
        const flat = unit(comb.map((c, k) => c - o * up[k]));
        const dir = unit(
            up.map((c, k) => c * style.lift + flat[k] * (1 - style.lift))
        );
        const high = height01(at[1], s);
        const grown = Math.min(1, Math.max(0, (hairs[v * 4 + 3] - 0.2) / 0.5));
        const length =
            (style.sides + (style.length - style.sides) * high * high) *
            (0.35 + 0.65 * grown);
        for (let l = 0; l < layers; l++) {
            const t = (l + 1) / layers;
            const j = l * count + i;
            for (let k = 0; k < 3; k++) {
                out.position[j * 3 + k] = at[k] + dir[k] * length * t;
                out.normal[j * 3 + k] = up[k];
            }
            out.uv[j * 2] = data.uv[verts[i] * 2] * repeat;
            out.uv[j * 2 + 1] = data.uv[verts[i] * 2 + 1] * repeat;
            // Darker near the scalp; fewer hairs reach the higher copies,
            // and fewer still toward the hairline.
            const shade = 0.45 + 0.55 * t;
            out.colour.set(
                [shade, shade, shade, (1 - 0.48 * t) * (0.55 + 0.45 * grown)],
                j * 4
            );
            out.root[j] = v;
        }
    }
    for (let l = 0; l < layers; l++)
        for (let k = 0; k < tris.length; k++)
            out.index[l * tris.length + k] = tris[k] + l * count;
    return out;
}

/**
 * What long hair may not enter: the skull, as a ball, and the neck and
 * shoulders, as the body's own vertices near the head in a grid of
 * small boxes.
 */
export function barrier(
    data: PersonData,
    s: ReturnType<typeof skull>,
    body: Body
) {
    const { radius, centre } = s;
    const box = 3;
    const grid = new Map<string, number[]>();
    for (let v = data.nHead; v < data.meta.nSrc; v++) {
        if (body.p[v * 3 + 1] < s.top - 75 || Math.abs(body.p[v * 3]) > 32)
            continue;
        const key =
            Math.floor(body.p[v * 3] / box) +
            "," +
            Math.floor(body.p[v * 3 + 1] / box) +
            "," +
            Math.floor(body.p[v * 3 + 2] / box);
        const list = grid.get(key);
        if (list) list.push(v);
        else grid.set(key, [v]);
    }
    const chin = centre[1] - radius[1] * 1.25;

    /** Moves a point out of the head, neck and shoulders. */
    const outside = (q: number[], gap: number) => {
        if (q[1] > chin) {
            const dx = (q[0] - centre[0]) / (radius[0] + gap);
            const dz = (q[2] - centre[2]) / (radius[2] + gap);
            const dy =
                q[1] > centre[1] ? (q[1] - centre[1]) / (radius[1] + gap) : 0;
            const e = Math.hypot(dx, dy, dz);
            if (e < 1 && e > 1e-6) {
                q[0] = centre[0] + (q[0] - centre[0]) / e;
                q[2] = centre[2] + (q[2] - centre[2]) / e;
                if (q[1] > centre[1]) q[1] = centre[1] + (q[1] - centre[1]) / e;
            }
        }
        if (q[1] > centre[1]) return;
        let best = 1e9;
        let nearest = -1;
        const gx = Math.floor(q[0] / box);
        const gy = Math.floor(q[1] / box);
        const gz = Math.floor(q[2] / box);
        for (let k = -1; k <= 1; k++)
            for (let j = -1; j <= 1; j++)
                for (let i = -1; i <= 1; i++) {
                    const list = grid.get(
                        gx + i + "," + (gy + j) + "," + (gz + k)
                    );
                    if (!list) continue;
                    for (const v of list) {
                        const d = Math.hypot(
                            q[0] - body.p[v * 3],
                            q[1] - body.p[v * 3 + 1],
                            q[2] - body.p[v * 3 + 2]
                        );
                        if (d < best) {
                            best = d;
                            nearest = v;
                        }
                    }
                }
        if (nearest < 0) return;
        const v = nearest * 3;
        const off =
            (q[0] - body.p[v]) * body.n[v] +
            (q[1] - body.p[v + 1]) * body.n[v + 1] +
            (q[2] - body.p[v + 2]) * body.n[v + 2];
        const want = 0.5 + gap;
        if (off < want)
            for (let k = 0; k < 3; k++) q[k] += body.n[v + k] * (want - off);
    };
    const outward = (q: number[]) =>
        unit([
            (q[0] - centre[0]) / (radius[0] * radius[0]),
            q[1] > centre[1] ? (q[1] - centre[1]) / (radius[1] * radius[1]) : 0,
            (q[2] - centre[2]) / (radius[2] * radius[2]),
        ]);

    return { outside, outward };
}

function growLocks(
    data: PersonData,
    p: Float32Array,
    n: Float32Array,
    hairs: Float32Array,
    style: HairStyle,
    seed: number,
    body: Body
): Hair {
    const next = random(seed * 7919 + 13);
    const s = skull(data, p, hairs);
    const { radius, centre } = s;
    const group = data.meta.groups[0];
    const tris: number[] = [];
    const areas: number[] = [];
    let total = 0;
    for (let t = group.start; t < group.start + group.count; t += 3) {
        const a = data.src[data.index[t]];
        const b = data.src[data.index[t + 1]];
        const c = data.src[data.index[t + 2]];
        if (a >= data.nHead || b >= data.nHead || c >= data.nHead) continue;
        if ((hairs[a * 4 + 3] + hairs[b * 4 + 3] + hairs[c * 4 + 3]) / 3 < 0.5)
            continue;
        const ux = p[b * 3] - p[a * 3];
        const uy = p[b * 3 + 1] - p[a * 3 + 1];
        const uz = p[b * 3 + 2] - p[a * 3 + 2];
        const vx = p[c * 3] - p[a * 3];
        const vy = p[c * 3 + 1] - p[a * 3 + 1];
        const vz = p[c * 3 + 2] - p[a * 3 + 2];
        total +=
            Math.hypot(
                uy * vz - uz * vy,
                uz * vx - ux * vz,
                ux * vy - uy * vx
            ) / 2;
        tris.push(a, b, c);
        areas.push(total);
    }
    const position: number[] = [];
    const normal: number[] = [];
    const uv: number[] = [];
    const colour: number[] = [];
    const root: number[] = [];
    const index: number[] = [];
    const done = (): Hair => ({
        kind: "locks",
        position: new Float32Array(position),
        normal: new Float32Array(normal),
        uv: new Float32Array(uv),
        colour: new Float32Array(colour),
        root: new Uint32Array(root),
        index: new Uint32Array(index),
        layers: 1,
    });
    if (!tris.length) return done();

    const crown = [centre[0], s.top - 0.5, centre[2] - radius[2] * 0.35];
    const partX = centre[0] + (style.parting ?? 0) * radius[0] * 0.75;
    const { outside, outward } = barrier(data, s, body);

    const detail = style.detail ?? 1;
    const locks = Math.round((style.locks ?? 600) * detail);
    const fall = style.fall ?? 0.6;
    const parted = style.parted ?? 0;
    const sweep = style.sweep ?? 0.5;
    const messy = style.messy ?? 0.2;
    for (let lock = 0; lock < locks; lock++) {
        const pick = next() * total;
        let low = 0;
        let high = areas.length - 1;
        while (low < high) {
            const mid = (low + high) >> 1;
            if (areas[mid] < pick) low = mid + 1;
            else high = mid;
        }
        let r1 = next();
        let r2 = next();
        if (r1 + r2 > 1) {
            r1 = 1 - r1;
            r2 = 1 - r2;
        }
        const a = tris[low * 3];
        const b = tris[low * 3 + 1];
        const c = tris[low * 3 + 2];
        const at = (arr: Float32Array, k: number, step = 3) =>
            arr[a * step + k] * (1 - r1 - r2) +
            arr[b * step + k] * r1 +
            arr[c * step + k] * r2;
        const from = [at(p, 0), at(p, 1), at(p, 2)];
        const up = unit([at(n, 0), at(n, 1), at(n, 2)]);
        const high01 = height01(from[1], s);
        const length =
            (style.sides + (style.length - style.sides) * high01 * high01) *
            (0.8 + 0.4 * next());
        // The way it is combed where it leaves the skin.
        const fromCrown = [
            from[0] - crown[0],
            (from[1] - crown[1]) * 0.3,
            from[2] - crown[2],
        ];
        const side = from[0] > partX ? 1 : -1;
        const fromPart = [side, -0.3, -0.25];
        const front = Math.min(
            1,
            Math.max(0, (from[2] - centre[2]) / radius[2])
        );
        let comb = [0, 1, 2].map(
            (k) => fromCrown[k] * (1 - parted) + fromPart[k] * parted * 6
        );
        // The front falls forward unless it is swept back.
        comb[2] -= front * sweep * 10;
        comb[1] += front * sweep * 2;
        comb = comb.map((v) => v + (next() - 0.5) * messy * 6);
        const o = comb[0] * up[0] + comb[1] * up[1] + comb[2] * up[2];
        let dir = unit(comb.map((v, k) => v - o * up[k]));
        dir = unit(
            dir.map((v, k) => v * (1 - style.lift) + up[k] * style.lift)
        );
        const segments = Math.max(
            3,
            Math.round(
                Math.min(14, Math.round(length / 2.4) + 2) * Math.sqrt(detail)
            )
        );
        const step = length / segments;
        const variant = Math.floor(next() * 8);
        const shade = 0.8 + 0.35 * next();
        const phase = next() * 6.283;
        const waveSize = (style.wave ?? 0) * (0.5 + next());
        const half =
            (((style.width ?? 1.6) / 2) * (0.75 + 0.5 * next())) /
            Math.sqrt(detail);
        const layer = next();
        const q = [...from];
        const base = position.length / 3;
        for (let seg = 0; seg <= segments; seg++) {
            const u = seg / segments;
            const out = outward(q);
            let cross = unit([
                dir[1] * out[2] - dir[2] * out[1],
                dir[2] * out[0] - dir[0] * out[2],
                dir[0] * out[1] - dir[1] * out[0],
            ]);
            if (!isFinite(cross[0])) cross = [1, 0, 0];
            // Wide locks start narrow, or their roots show as blocks.
            const start = detail < 1 ? 0.2 : 0.55;
            const w = half * (start + (1 - start) * Math.min(1, u * 4));
            position.push(
                q[0] - cross[0] * w,
                q[1] - cross[1] * w,
                q[2] - cross[2] * w
            );
            position.push(
                q[0] + cross[0] * w,
                q[1] + cross[1] * w,
                q[2] + cross[2] * w
            );
            // Lit as a soft shell round the head, curved a little across
            // each lock so locks read as rounded bundles.
            for (const sideways of [-1, 1]) {
                const lit = unit(
                    out.map((v, k) => v + cross[k] * sideways * 0.14)
                );
                normal.push(lit[0], lit[1], lit[2]);
                uv.push(
                    (variant + 0.06 + 0.88 * (sideways > 0 ? 1 : 0)) / 9,
                    0.02 + 0.96 * u
                );
                colour.push(shade, shade, shade, 1);
                root.push(a);
            }
            if (seg < segments) {
                const v = base + seg * 2;
                index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
            }
            // On: weight pulls it down more the further along it is,
            // waves swing it, and it may not enter head or shoulders.
            const pull = fall * (0.3 + 0.7 * u) * 0.9;
            const swing = Math.sin(phase + u * length * 0.5) * waveSize * 0.5;
            dir = unit([
                dir[0] + cross[0] * swing,
                dir[1] - pull + cross[1] * swing,
                dir[2] + cross[2] * swing,
            ]);
            q[0] += dir[0] * step;
            q[1] += dir[1] * step;
            q[2] += dir[2] * step;
            outside(q, 0.15 + layer * 0.9 + style.lift * Math.min(1, u * 3));
        }
    }
    return done();
}
