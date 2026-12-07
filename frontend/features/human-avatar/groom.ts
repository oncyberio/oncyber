/**
 * A groom: hair as strands, one a follicle, each a line of places from
 * its root on the scalp to its tip. This is how film and game digital
 * humans carry hair, in place of strips with a picture of strands.
 *
 * It is grown from the same few numbers as a style of strips:
 *
 * 1. Guides. Some hundreds of hairs leave the scalp the way the hair is
 *    combed, fall under their weight, wave, and stay outside the head
 *    and shoulders.
 * 2. Strands. Each of tens of thousands of hairs takes the shape of the
 *    guide nearest its root, drawn in toward it along its length (hair
 *    gathers into locks), with its own length, a little frizz, and now
 *    and then a hair that goes its own way.
 * 3. Light. How much of the hair lies between each place and the open
 *    air, from eight sides, so the hair shades itself as a volume.
 *
 * Every strand has the same number of places, so a place is found on
 * the graphics card by number alone, and strands are in no order of
 * place on the head, so the first `k` are an even thinning of the whole.
 */
import { barrier, height01, random, skull, unit } from "./hair";
import type { Body, HairStyle } from "./hair";
import type { PersonData } from "./person";

export interface Groom {
    /** How many strands. */
    count: number;
    /** How many places each strand has, root first. */
    points: number;
    /** `count * points` places, three numbers each (centimetres). */
    position: Float32Array;
    /**
     * `LIGHT_SIDES.length` numbers a place: how much light reaches it
     * from each of those sides (0 none, 1 all).
     */
    light: Float32Array;
    /**
     * One number a strand, 0 to 1: its shade. Strands of one lock are
     * near one shade, so locks show apart from each other.
     */
    shade: Float32Array;
    /** The middle of the head, which the hair's volume faces away from. */
    centre: [number, number, number];
}

/**
 * The sides a groom is lit from: above, each side, front and back, and
 * three between the front and above, where lights mostly are.
 */
export const LIGHT_SIDES: [number, number, number][] = [
    [0, 1, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    [0, 1, 1],
    [1, 1, 1],
    [-1, 1, 1],
];

/** How a style of strips is grown as strands. */
interface Strands {
    points: number;
    strands: number;
    guides: number;
    /** How far strands draw in toward their guide by the tip, 0 to 1. */
    clump: number;
    /** How unruly single hairs are, 0 to 1. */
    frizz: number;
}

function strandsOf(style: HairStyle): Strands {
    if (style.kind === "fur" && !style.curly)
        return style.length < 1
            ? { points: 4, strands: 70000, guides: 0, clump: 0, frizz: 0.25 }
            : { points: 7, strands: 60000, guides: 0, clump: 0, frizz: 0.5 };
    if (style.curly)
        return {
            points: 31,
            strands: 26000,
            guides: 2600,
            clump: 0.5,
            frizz: 0.7,
        };
    const long = style.length > 15;
    return {
        points: long ? 31 : 16,
        strands: long ? 52000 : 46000,
        guides: long ? 1100 : 1500,
        clump: long ? 0.72 : 0.6,
        frizz: (style.messy ?? 0.2) * 0.8 + 0.12,
    };
}

/**
 * Grows a style as strands on a shaped head. `hairs` is the face maps'
 * (its fourth number says how much hair grows at each vertex); `body` is
 * what long hair falls round; `grows` is the face maps' rule for how
 * much hair grows at a place, which draws the hairline finer than the
 * mesh can.
 */
export function growGroom(
    data: PersonData,
    p: Float32Array,
    n: Float32Array,
    hairs: Float32Array,
    style: HairStyle,
    seed = 1,
    body: Body = { p, n },
    amount = 1,
    grows?: (x: number, y: number, z: number) => number
): Groom {
    const next = random(seed * 6151 + 29);
    const s = skull(data, p, hairs);
    const { radius, centre } = s;
    const { outside, outward } = barrier(data, s, body);
    const how = strandsOf(style);
    const P = how.points;
    const N = Math.max(1, Math.round(how.strands * amount));

    // Where hair grows: the scalp's triangles, by area. How thickly it
    // grows at a place on them is asked of each follicle.
    const group = data.meta.groups[0];
    const tris: number[] = [];
    const sums: number[] = [];
    let total = 0;
    for (let t = group.start; t < group.start + group.count; t += 3) {
        const a = data.src[data.index[t]];
        const b = data.src[data.index[t + 1]];
        const c = data.src[data.index[t + 2]];
        if (a >= data.nHead || b >= data.nHead || c >= data.nHead) continue;
        if (Math.max(hairs[a * 4 + 3], hairs[b * 4 + 3], hairs[c * 4 + 3]) <= 0)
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
        sums.push(total);
    }
    const groom: Groom = {
        count: N,
        points: P,
        position: new Float32Array(N * P * 3),
        light: new Float32Array(N * P * LIGHT_SIDES.length).fill(1),
        shade: new Float32Array(N),
        centre: [centre[0], centre[1], centre[2]],
    };
    if (!tris.length) return groom;

    /**
     * A place on the scalp where a hair grows, its normal and how
     * thickly hair grows there. Toward the hairline fewer places are
     * taken, so the hair thins out to the line and does not end at one.
     */
    const follicle = () => {
        for (let tries = 0; ; tries++) {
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
            const a = tris[low * 3];
            const b = tris[low * 3 + 1];
            const c = tris[low * 3 + 2];
            const mix = (arr: Float32Array, k: number, step = 3) =>
                arr[a * step + k] * (1 - r1 - r2) +
                arr[b * step + k] * r1 +
                arr[c * step + k] * r2;
            const at = [mix(p, 0), mix(p, 1), mix(p, 2)];
            // The mesh says roughly where hair is (and keeps it off the
            // ears); the line itself is the rule's, asked a little off
            // the place so that it wanders as a real one does.
            const rough = mix(hairs, 3, 4);
            const wander =
                Math.sin(at[0] * 2.1 + 1.3) * Math.sin(at[2] * 1.7) * 0.2 +
                (next() - 0.5) * 0.5;
            const grown = grows
                ? rough > 0.01
                    ? grows(at[0], at[1] + wander, at[2])
                    : 0
                : Math.min(1, Math.max(0, (rough - 0.2) / 0.5));
            if (tries < 200 && next() >= grown) continue;
            return {
                at,
                up: unit([mix(n, 0), mix(n, 1), mix(n, 2)]),
                grown,
            };
        }
    };

    const crown = [centre[0], s.top - 0.5, centre[2] - radius[2] * 0.35];
    const partX = centre[0] + (style.parting ?? 0) * radius[0] * 0.75;
    const parted = style.parted ?? 0;
    const sweep = style.sweep ?? 0.5;
    const messy = style.messy ?? 0.2;
    const fall = style.fall ?? 0.6;

    /** A hair's length where it grows, and which way it leaves the skin. */
    const leaving = (at: number[], up: number[], grown: number) => {
        const high = height01(at[1], s);
        const length =
            (style.sides + (style.length - style.sides) * high * high) *
            (0.3 + 0.7 * grown);
        const fromCrown = [
            at[0] - crown[0],
            (at[1] - crown[1]) * 0.3,
            at[2] - crown[2],
        ];
        const side = at[0] > partX ? 1 : -1;
        const fromPart = [side, -0.3, -0.25];
        const front = Math.min(1, Math.max(0, (at[2] - centre[2]) / radius[2]));
        const comb =
            style.kind === "fur"
                ? [0, -0.5, -1]
                : [0, 1, 2].map(
                      (k) =>
                          fromCrown[k] * (1 - parted) + fromPart[k] * parted * 6
                  );
        if (style.kind !== "fur") {
            // The front falls forward unless it is swept back.
            comb[2] -= front * sweep * 10;
            comb[1] += front * sweep * 2;
        }
        const o = comb[0] * up[0] + comb[1] * up[1] + comb[2] * up[2];
        const flat = unit(comb.map((v, k) => v - o * up[k]));
        return {
            length,
            side,
            dir: unit(
                flat.map((v, k) => v * (1 - style.lift) + up[k] * style.lift)
            ),
        };
    };

    // 1. Guides.
    const G = how.guides;
    const guide = new Float32Array(G * P * 3);
    const guideSide = new Int8Array(G);
    const guideShade = new Float32Array(G);
    /** Guides by where their roots are, in boxes two centimetres wide. */
    const near = new Map<string, number[]>();
    const boxOf = (q: number[]) =>
        Math.floor(q[0] / 2) +
        "," +
        Math.floor(q[1] / 2) +
        "," +
        Math.floor(q[2] / 2);
    for (let g = 0; g < G; g++) {
        const { at, up, grown } = follicle();
        const start = leaving(at, up, grown);
        const length = start.length * (0.9 + 0.2 * next());
        let dir = unit(start.dir.map((v) => v + (next() - 0.5) * messy * 0.9));
        guideSide[g] = start.side;
        guideShade[g] = next();
        const step = length / (P - 1);
        const phase = next() * 6.283;
        const waveSize = (style.wave ?? 0) * (0.5 + next());
        const layer = next();
        // A coil turns round the way the hair grows.
        const turns = style.curly ? length / (1.9 + 0.8 * next()) : 0;
        const coil = style.curly ? 0.3 + 0.22 * next() : 0;
        // Two ways across the hair, for a coil to turn in.
        const e1 =
            Math.abs(dir[1]) < 0.9
                ? unit([-dir[2], 0, dir[0]])
                : unit([0, dir[2], -dir[1]]);
        const e2 = [
            dir[1] * e1[2] - dir[2] * e1[1],
            dir[2] * e1[0] - dir[0] * e1[2],
            dir[0] * e1[1] - dir[1] * e1[0],
        ];
        const q = [...at];
        for (let k = 0; k < P; k++) {
            const u = k / (P - 1);
            const o = (g * P + k) * 3;
            if (style.curly) {
                // Straight out, and round: a spring that widens from the root.
                const angle = phase + u * turns * 6.283;
                const wide = coil * Math.min(1, u * 5);
                for (let c = 0; c < 3; c++)
                    guide[o + c] =
                        at[c] +
                        dir[c] * length * u * 0.62 +
                        (e1[c] * Math.cos(angle) + e2[c] * Math.sin(angle)) *
                            wide;
                continue;
            }
            guide.set(q, o);
            const out = outward(q);
            let cross = unit([
                dir[1] * out[2] - dir[2] * out[1],
                dir[2] * out[0] - dir[0] * out[2],
                dir[0] * out[1] - dir[1] * out[0],
            ]);
            if (!isFinite(cross[0])) cross = [1, 0, 0];
            // On: weight pulls it down more the further along it is, waves
            // swing it, and it may not enter head or shoulders.
            const pull = fall * (0.45 + 0.55 * u) * 2.4 * (step / 3);
            const swing =
                Math.sin(phase + u * length * 0.5) *
                waveSize *
                0.5 *
                (step / 3);
            dir = unit([
                dir[0] + cross[0] * swing,
                dir[1] - pull + cross[1] * swing,
                dir[2] + cross[2] * swing,
            ]);
            q[0] += dir[0] * step;
            q[1] += dir[1] * step;
            q[2] += dir[2] * step;
            outside(q, 0.1 + layer * 0.8 + style.lift * Math.min(1, u * 3));
        }
        const key = boxOf(at);
        const list = near.get(key);
        if (list) list.push(g);
        else near.set(key, [g]);
    }
    /** The guide whose root is nearest, on the same side of a parting. */
    const nearest = (at: number[], side: number) => {
        let best = 1e9;
        let found = -1;
        const gx = Math.floor(at[0] / 2);
        const gy = Math.floor(at[1] / 2);
        const gz = Math.floor(at[2] / 2);
        for (let reach = 1; reach <= 3 && found < 0; reach++)
            for (let k = -reach; k <= reach; k++)
                for (let j = -reach; j <= reach; j++)
                    for (let i = -reach; i <= reach; i++) {
                        const list = near.get(
                            gx + i + "," + (gy + j) + "," + (gz + k)
                        );
                        if (!list) continue;
                        for (const g of list) {
                            if (parted > 0.5 && guideSide[g] !== side) continue;
                            const d = Math.hypot(
                                at[0] - guide[g * P * 3],
                                at[1] - guide[g * P * 3 + 1],
                                at[2] - guide[g * P * 3 + 2]
                            );
                            if (d < best) {
                                best = d;
                                found = g;
                            }
                        }
                    }
        return found;
    };

    // 2. Strands.
    const q = [0, 0, 0];
    for (let strand = 0; strand < N; strand++) {
        const { at, up, grown } = follicle();
        const start = leaving(at, up, grown);
        const base = strand * P * 3;
        const stray = next() < 0.035 ? 3.5 : 1;
        const frizz = how.frizz * stray * (0.6 + 0.8 * next());
        const waves = [0, 1, 2].map(() => ({
            often: 1.2 + 3.5 * next(),
            phase: next() * 6.283,
        }));
        const g = G ? nearest(at, start.side) : -1;
        groom.shade[strand] =
            g < 0 ? next() : guideShade[g] * 0.7 + next() * 0.3;
        if (g < 0) {
            // Short hair: straight out the way it is combed, bending over.
            const length = start.length * (0.7 + 0.45 * next());
            let dir = unit(
                start.dir.map((v) => v + (next() - 0.5) * (0.25 + frizz * 0.5))
            );
            q[0] = at[0];
            q[1] = at[1];
            q[2] = at[2];
            const step = length / (P - 1);
            for (let k = 0; k < P; k++) {
                groom.position.set(q, base + k * 3);
                dir = unit([dir[0], dir[1] - fall * 0.12 * step, dir[2]]);
                for (let c = 0; c < 3; c++) q[c] += dir[c] * step;
            }
            continue;
        }
        const reach = 0.72 + 0.33 * next();
        const clump = how.clump * (stray > 1 ? 0.25 : 0.75 + 0.25 * next());
        const off = [0, 1, 2].map((c) => at[c] - guide[g * P * 3 + c]);
        // A place of its own across the lock, so locks have body.
        const own = [0, 1, 2].map(() => (next() - 0.5) * 0.5);
        for (let k = 0; k < P; k++) {
            const u = k / (P - 1);
            // A shorter hair is its guide, less its end.
            const along = u * reach * (P - 1);
            const i = Math.min(P - 2, Math.floor(along));
            const f = along - i;
            const a = (g * P + i) * 3;
            const gathered = 1 - clump * Math.min(1, u * 1.6) ** 0.8;
            const loose = frizz * (0.04 + u) * 0.55;
            for (let c = 0; c < 3; c++)
                q[c] =
                    guide[a + c] * (1 - f) +
                    guide[a + 3 + c] * f +
                    off[c] * gathered +
                    own[c] * (0.3 + 0.7 * gathered) * Math.min(1, u * 6) +
                    Math.sin(waves[c].phase + u * waves[c].often * 6.283) *
                        loose;
            if (k && !style.curly) outside(q, 0.03);
            groom.position.set(q, base + k * 3);
        }
    }

    // Boxes small enough to tell short hair's roots from its tips.
    lightGroom(groom, s, Math.min(0.7, Math.max(0.2, style.length * 0.4)));
    return groom;
}

/**
 * How much light reaches each place of a groom from each of
 * `LIGHT_SIDES`. The hair is counted into small boxes; from a side, a
 * place is lit by what the boxes between it and the open air let
 * through. The skull lets nothing through.
 */
export function lightGroom(
    groom: Groom,
    head: { centre: number[]; radius: number[] },
    box = 0.7
) {
    const { count, points, position } = groom;
    const lo = [1e9, 1e9, 1e9];
    const hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < position.length; i += 3)
        for (let c = 0; c < 3; c++) {
            lo[c] = Math.min(lo[c], position[i + c]);
            hi[c] = Math.max(hi[c], position[i + c]);
        }
    const size = [0, 1, 2].map((c) =>
        Math.max(1, Math.ceil((hi[c] - lo[c]) / box) + 2)
    );
    const [sx, sy, sz] = size;
    const cell = (x: number, y: number, z: number) => (z * sy + y) * sx + x;
    const cellAt = (x: number, y: number, z: number) =>
        cell(
            Math.floor((x - lo[0]) / box) + 1,
            Math.floor((y - lo[1]) / box) + 1,
            Math.floor((z - lo[2]) / box) + 1
        );
    // How much hair is in each box: the length of strand in it, as the
    // part of the box's face it covers. A stretch longer than a box is
    // counted along its length, not all at its end.
    const thick = new Float32Array(sx * sy * sz);
    for (let strand = 0; strand < count; strand++)
        for (let k = 1; k < points; k++) {
            const i = (strand * points + k) * 3;
            const dx = position[i] - position[i - 3];
            const dy = position[i + 1] - position[i - 2];
            const dz = position[i + 2] - position[i - 1];
            const length = Math.hypot(dx, dy, dz);
            const parts = Math.max(1, Math.ceil(length / (box * 0.5)));
            for (let part = 0; part < parts; part++) {
                const back = (part + 0.5) / parts;
                // A hair a hundredth of a centimetre wide.
                thick[
                    cellAt(
                        position[i] - dx * back,
                        position[i + 1] - dy * back,
                        position[i + 2] - dz * back
                    )
                ] += ((length / parts) * 0.01) / (box * box);
            }
        }
    // The skull: boxes inside it let nothing through.
    for (let z = 0; z < sz; z++)
        for (let y = 0; y < sy; y++)
            for (let x = 0; x < sx; x++) {
                const dx =
                    (lo[0] + (x - 0.5) * box - head.centre[0]) /
                    (head.radius[0] * 0.92);
                const dy =
                    (lo[1] + (y - 0.5) * box - head.centre[1]) /
                    (head.radius[1] * 0.92);
                const dz =
                    (lo[2] + (z - 0.5) * box - head.centre[2]) /
                    (head.radius[2] * 0.92);
                if (dx * dx + (dy > 0 ? dy * dy : 0) + dz * dz < 1)
                    thick[cell(x, y, z)] = 50;
            }
    // From each side, what lies between a box and the open air.
    const order = (n: number, d: number) =>
        Array.from({ length: n }, (_, i) => (d > 0 ? n - 1 - i : i));
    const sum = new Float32Array(thick.length);
    const sides = LIGHT_SIDES.length;
    LIGHT_SIDES.forEach(([dx, dy, dz], side) => {
        // A slanting way through a box is longer than a straight one.
        const far = Math.hypot(dx, dy, dz);
        for (const z of order(sz, dz))
            for (const y of order(sy, dy))
                for (const x of order(sx, dx)) {
                    const fx = x + dx;
                    const fy = y + dy;
                    const fz = z + dz;
                    const open =
                        fx < 0 ||
                        fy < 0 ||
                        fz < 0 ||
                        fx >= sx ||
                        fy >= sy ||
                        fz >= sz;
                    sum[cell(x, y, z)] = open
                        ? 0
                        : sum[cell(fx, fy, fz)] + thick[cell(fx, fy, fz)] * far;
                }
        for (let i = 0; i < count * points; i++)
            groom.light[i * sides + side] = Math.exp(
                -sum[
                    cellAt(
                        position[i * 3],
                        position[i * 3 + 1],
                        position[i * 3 + 2]
                    )
                ] * 1.6
            );
    });
}
