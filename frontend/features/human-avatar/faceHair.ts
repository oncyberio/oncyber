/**
 * The face's own hair as strands: brows and lashes. Each brow hair has a
 * root on the skin of the brow and lies nearly flat, upright by the nose
 * and turned outward toward the temple, the upper hairs leaning down
 * and the lower ones up so they meet along the brow's ridge. Lashes are
 * the hairs the face maps grow from the lids' edges.
 */
import type { FaceMaps } from "./face";
import { LIGHT_SIDES } from "./groom";
import type { Groom } from "./groom";
import { random, unit } from "./hair";
import type { PersonData } from "./person";

/** How many places a hair of the face has, root first. */
export const FACE_HAIR_POINTS = 5;

const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/**
 * How thickly the brow grows at a place, 0 to 1: `along` and `across`
 * in centimetres from the brow's inner end and its middle line, `length`
 * the brow's whole length (0 off the face). The skin's shader paints
 * the same shape under the hairs.
 */
export function browGrowth(along: number, across: number, length: number) {
    if (length < 0.001) return 0;
    const s = along / length;
    const thick =
        (0.42 + (0.12 - 0.42) * smooth(0.35, 1, s)) *
        (0.6 + 0.4 * smooth(0, 0.2, s));
    return (
        (1 - smooth(thick * 0.45, thick, Math.abs(across + 0.02))) *
        smooth(-0.02, 0.1, s) *
        (1 - smooth(0.9, 1.02, s))
    );
}

export interface FaceHairOptions {
    /** How full the brows are, 0 to 1. */
    brows: number;
    /** Brow hairs in a full brow. */
    browHairs: number;
    seed: number;
}

/**
 * Brows and lashes for a shaped head, a groom each. `maps` is the face
 * maps made for the same shape.
 */
export function growFaceHair(
    data: PersonData,
    p: Float32Array,
    n: Float32Array,
    maps: FaceMaps,
    options: Partial<FaceHairOptions> = {}
): { brows: Groom; lashes: Groom } {
    const o = { brows: 0.8, browHairs: 800, seed: 1, ...options };
    const next = random(o.seed * 7919 + 3);
    const P = FACE_HAIR_POINTS;
    const hairs = maps.hairs;
    const places: number[] = [];

    // Brows. Triangles the brow crosses, by how much of it they hold.
    const group = data.meta.groups[0];
    const tris: number[] = [];
    const sums: number[] = [];
    let total = 0;
    const grows = (v: number) =>
        browGrowth(hairs[v * 4], hairs[v * 4 + 1], hairs[v * 4 + 2]);
    for (let t = group.start; t < group.start + group.count; t += 3) {
        const a = data.src[data.index[t]];
        const b = data.src[data.index[t + 1]];
        const c = data.src[data.index[t + 2]];
        if (a >= data.nHead || b >= data.nHead || c >= data.nHead) continue;
        // A triangle that reaches from one brow to the other holds none.
        if (
            Math.abs(hairs[a * 4] - hairs[b * 4]) > 1.5 ||
            Math.abs(hairs[a * 4] - hairs[c * 4]) > 1.5
        )
            continue;
        const most = Math.max(grows(a), grows(b), grows(c));
        if (most <= 0) continue;
        const e1 = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]);
        const e2 = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
        const area =
            Math.hypot(
                e1[1] * e2[2] - e1[2] * e2[1],
                e1[2] * e2[0] - e1[0] * e2[2],
                e1[0] * e2[1] - e1[1] * e2[0]
            ) / 2;
        total += area * most;
        tris.push(a, b, c, most);
        sums.push(total);
    }
    // Both brows together cover about three square centimetres each.
    const wanted = tris.length ? Math.round(o.browHairs * 2 * o.brows) : 0;
    for (
        let made = 0, tries = 0;
        made < wanted && tries < wanted * 40;
        tries++
    ) {
        const pick = next() * total;
        let low = 0;
        let high = sums.length - 1;
        while (low < high) {
            const mid = (low + high) >> 1;
            if (sums[mid] < pick) low = mid + 1;
            else high = mid;
        }
        let r1 = next();
        let r2 = next();
        if (r1 + r2 > 1) {
            r1 = 1 - r1;
            r2 = 1 - r2;
        }
        const a = tris[low * 4];
        const b = tris[low * 4 + 1];
        const c = tris[low * 4 + 2];
        const mix = (arr: Float32Array, k: number, step = 3) =>
            arr[a * step + k] * (1 - r1 - r2) +
            arr[b * step + k] * r1 +
            arr[c * step + k] * r2;
        const along = mix(hairs, 0, 4);
        const across = mix(hairs, 1, 4);
        const length = mix(hairs, 2, 4);
        const growth = browGrowth(along, across, length);
        // The triangle was counted at its fullest corner.
        if (next() * tris[low * 4 + 3] > growth) continue;
        made++;
        const at = [mix(p, 0), mix(p, 1), mix(p, 2)];
        const up = unit([mix(n, 0), mix(n, 1), mix(n, 2)]);
        // Which way along the brow and across it lie on the skin here.
        const e1 = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]);
        const e2 = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
        const normal = [
            e1[1] * e2[2] - e1[2] * e2[1],
            e1[2] * e2[0] - e1[0] * e2[2],
            e1[0] * e2[1] - e1[1] * e2[0],
        ];
        const cross = (u: number[], v: number[]) => [
            u[1] * v[2] - u[2] * v[1],
            u[2] * v[0] - u[0] * v[2],
            u[0] * v[1] - u[1] * v[0],
        ];
        const g1 = cross(e2, normal);
        const g2 = cross(normal, e1);
        const slope = (k: number) => {
            const fb = hairs[b * 4 + k] - hairs[a * 4 + k];
            const fc = hairs[c * 4 + k] - hairs[a * 4 + k];
            return unit([0, 1, 2].map((i) => g1[i] * fb + g2[i] * fc));
        };
        const alongWay = slope(0);
        const acrossWay = slope(1);
        const s = along / length;
        const thick = 0.42 + (0.12 - 0.42) * smooth(0.35, 1, s);
        // Upright by the nose, laid along the brow further out; hairs
        // above the ridge lean down to it and hairs below lean up.
        const lean =
            1.05 +
            (-0.1 - 1.05) * smooth(0, 0.5, s) -
            (across / thick) * 0.45 * smooth(0.15, 0.5, s) +
            (next() - 0.5) * 0.22;
        const flat = [0, 1, 2].map(
            (k) => alongWay[k] * Math.cos(lean) + acrossWay[k] * Math.sin(lean)
        );
        let dir = unit(flat.map((v, k) => v * 0.95 + up[k] * 0.3));
        // Shorter at both ends of the brow.
        const size =
            (0.38 + 0.42 * next()) *
            (0.75 + 0.25 * growth) *
            (0.55 + 0.45 * smooth(0, 0.3, s)) *
            (1 - 0.35 * smooth(0.6, 1, s));
        const step = size / (P - 1);
        const q = [...at];
        for (let k = 0; k < P; k++) {
            places.push(q[0], q[1], q[2]);
            // It leaves the skin and bends back to lie over it.
            dir = unit(dir.map((v, i) => v + flat[i] * 0.25 - up[i] * 0.14));
            for (let i = 0; i < 3; i++) q[i] += dir[i] * step;
        }
    }

    // Lashes: the middle line of each lash the face maps made.
    const lashes: number[] = [];
    const lash = maps.lashes.position;
    const each = P * 2 * 3;
    for (let at = 0; at + each <= lash.length; at += each) {
        const root = [0, 1, 2].map(
            (c) => (lash[at + c] + lash[at + 3 + c]) / 2
        );
        const tip = at + (P - 1) * 6;
        // Drawn as hairs they read longer than as strips, and those
        // of the lower lid (which curl down) longer still.
        const size = lash[tip + 1] > root[1] ? 0.8 : 0.55;
        for (let k = 0; k < P; k++) {
            const i = at + k * 6;
            for (let c = 0; c < 3; c++)
                lashes.push(
                    root[c] +
                        ((lash[i + c] + lash[i + 3 + c]) / 2 - root[c]) * size
                );
        }
    }

    const groomOf = (at: number[]): Groom => {
        const count = at.length / (P * 3);
        // What the hairs face away from: a place well behind the face.
        const centre: [number, number, number] = [0, 0, 0];
        for (let i = 0; i < at.length; i++)
            centre[i % 3] += at[i] / (count * P);
        centre[2] -= 9;
        const shade = new Float32Array(count);
        for (let i = 0; i < count; i++) shade[i] = next();
        return {
            count,
            points: P,
            position: new Float32Array(at),
            light: new Float32Array(count * P * LIGHT_SIDES.length).fill(1),
            shade,
            centre: count ? centre : [0, 0, 0],
        };
    };
    return { brows: groomOf(places), lashes: groomOf(lashes) };
}
