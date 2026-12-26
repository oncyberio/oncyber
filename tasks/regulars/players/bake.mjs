// The light of an avatar. The Regulars are drawn without any lamps: light,
// soft shadow and cloth are all painted on their sheet, here.
import {
    CLOTHES_BOX,
    DYES,
    RAMP,
    SHEET,
    calm,
    calmer,
    dyeClothes,
    hex,
    tone,
} from "./dye.mjs";
import { clamp, dice, mix, unit } from "./maths.mjs";

/** What can be dyed another colour later, and which light is kept of it. */
const KEPT = { shirt: 0, pants: 0, trim: 1, mark: 2 };

// ------------------------------------------------------------- shadow

/** Finds what a ray meets among a mesh's triangles. */
function scene(mesh) {
    const count = mesh.tris.length;
    const corner = new Float64Array(count * 9);
    const middle = new Float64Array(count * 3);
    mesh.tris.forEach((tri, t) => {
        tri.forEach((v, k) => {
            for (let a = 0; a < 3; a++) {
                corner[t * 9 + k * 3 + a] = mesh.p[v][a];
                middle[t * 3 + a] += mesh.p[v][a] / 3;
            }
        });
    });
    const order = Uint32Array.from({ length: count }, (_, i) => i);
    const boxes = [];
    const build = (from, to) => {
        const box = [
            Infinity,
            Infinity,
            Infinity,
            -Infinity,
            -Infinity,
            -Infinity,
            0,
            0,
            0,
        ];
        for (let i = from; i < to; i++)
            for (let k = 0; k < 9; k++) {
                const v = corner[order[i] * 9 + k];
                const a = k % 3;
                if (v < box[a]) box[a] = v;
                if (v > box[a + 3]) box[a + 3] = v;
            }
        const at = boxes.push(box) - 1;
        if (to - from <= 4) {
            box[6] = -1;
            box[7] = from;
            box[8] = to;
            return at;
        }
        const size = [0, 1, 2].map((a) => box[a + 3] - box[a]);
        const axis = size.indexOf(Math.max(...size));
        order
            .subarray(from, to)
            .sort((i, j) => middle[i * 3 + axis] - middle[j * 3 + axis]);
        const half = (from + to) >> 1;
        box[6] = build(from, half);
        box[7] = build(half, to);
        return at;
    };
    build(0, count);
    const tree = Float64Array.from(boxes.flat());
    const stack = new Int32Array(96);
    /** How far away the first thing in the way is, or `reach` if none. */
    return (px, py, pz, dx, dy, dz, reach) => {
        let best = reach;
        let top = 0;
        stack[top++] = 0;
        const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz];
        while (top) {
            const b = stack[--top] * 9;
            let near = 0;
            let far = best;
            let t1 = (tree[b] - px) * ix;
            let t2 = (tree[b + 3] - px) * ix;
            near = Math.max(near, Math.min(t1, t2));
            far = Math.min(far, Math.max(t1, t2));
            t1 = (tree[b + 1] - py) * iy;
            t2 = (tree[b + 4] - py) * iy;
            near = Math.max(near, Math.min(t1, t2));
            far = Math.min(far, Math.max(t1, t2));
            t1 = (tree[b + 2] - pz) * iz;
            t2 = (tree[b + 5] - pz) * iz;
            near = Math.max(near, Math.min(t1, t2));
            far = Math.min(far, Math.max(t1, t2));
            if (near > far) continue;
            if (tree[b + 6] >= 0) {
                stack[top++] = tree[b + 6];
                stack[top++] = tree[b + 7];
                continue;
            }
            for (let i = tree[b + 7]; i < tree[b + 8]; i++) {
                const c = order[i] * 9;
                const ax = corner[c];
                const ay = corner[c + 1];
                const az = corner[c + 2];
                const e1x = corner[c + 3] - ax;
                const e1y = corner[c + 4] - ay;
                const e1z = corner[c + 5] - az;
                const e2x = corner[c + 6] - ax;
                const e2y = corner[c + 7] - ay;
                const e2z = corner[c + 8] - az;
                const hx = dy * e2z - dz * e2y;
                const hy = dz * e2x - dx * e2z;
                const hz = dx * e2y - dy * e2x;
                const det = e1x * hx + e1y * hy + e1z * hz;
                if (det > -1e-14 && det < 1e-14) continue;
                const f = 1 / det;
                const sx = px - ax;
                const sy = py - ay;
                const sz = pz - az;
                const u = f * (sx * hx + sy * hy + sz * hz);
                if (u < 0 || u > 1) continue;
                const qx = sy * e1z - sz * e1y;
                const qy = sz * e1x - sx * e1z;
                const qz = sx * e1y - sy * e1x;
                const v = f * (dx * qx + dy * qy + dz * qz);
                if (v < 0 || u + v > 1) continue;
                const t = f * (e2x * qx + e2y * qy + e2z * qz);
                if (t > 1e-6 && t < best) best = t;
            }
        }
        return best;
    };
}

/** How open the sky is above a place, 0 to 1. */
function opener(mesh, { rays = 48, reach = 0.32 } = {}) {
    const meet = scene(mesh);
    const roll = dice(7);
    // Even over a half sphere, more of them straight up.
    const ways = Array.from({ length: rays }, (_, i) => {
        const r = Math.sqrt((i + 0.5) / rays);
        const a = i * 2.399963229728653;
        return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
    });
    return (p, n) => {
        const side = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const u = unit([
            side[1] * n[2] - side[2] * n[1],
            side[2] * n[0] - side[0] * n[2],
            side[0] * n[1] - side[1] * n[0],
        ]);
        const v = [
            n[1] * u[2] - n[2] * u[1],
            n[2] * u[0] - n[0] * u[2],
            n[0] * u[1] - n[1] * u[0],
        ];
        const turn = roll() * 6.283;
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        const [x, y, z] = p.map((q, i) => q + n[i] * 0.0035);
        let open = 0;
        for (const [a, b, w] of ways) {
            const [e, f] = [a * c - b * s, a * s + b * c];
            const d = meet(
                x,
                y,
                z,
                u[0] * e + v[0] * f + n[0] * w,
                u[1] * e + v[1] * f + n[1] * w,
                u[2] * e + v[2] * f + n[2] * w,
                reach
            );
            open += d >= reach ? 1 : (d / reach) ** 0.7;
        }
        return open / ways.length;
    };
}

// -------------------------------------------------------------- light

/** The main lamp: high, ahead, a little to the figure's right. */
const KEY = unit([0.5, 0.45, -0.74]);
/**
 * A soft studio: one large lamp, light from above, and light along both
 * edges, so a shape is round from every side it is looked at.
 */
export const studio =
    ({ base, key = 0, edge, up, down, sharp = 1.6 }) =>
    ([x, y, z]) => {
        // What faces up and what faces down pass softly into each other.
        const bend = Math.hypot(y, 0.22);
        const [over, under] = [(bend + y) / 2, (bend - y) / 2];
        const lamp = Math.max(0, x * KEY[0] + y * KEY[1] + z * KEY[2]);
        return (
            base +
            key * lamp * lamp * lamp +
            edge *
                (1 - z * z) ** sharp *
                (1 - under) *
                (x > 0 ? 1 : 1 + 0.3 * x) +
            up * over -
            down * under
        );
    };
export const SKIN = studio({
    base: 0.8,
    key: 0.2,
    edge: 0.2,
    up: 0.1,
    down: 0.2,
    sharp: 2.4,
});

// --------------------------------------------------------------- bake

/**
 * Lights a mesh. `dyes` are its colours by name, `painters` paint the parts
 * that are on the sheet: called for a texel with its place, direction,
 * openness and texel, they give a colour (`fine` ones four, for thin lines).
 * A colour is six numbers long: what it looks like, then the light that
 * cloth, cords and logo each give there, which is all `dyeClothes` needs.
 * With `clothes` they are dyed from another player's light instead. What
 * goes with the bone `loose` throws no shadow on the rest, which does not
 * turn with it.
 */
export function bake(
    mesh,
    { dyes, painters, clothes: worn, loose = null, rays = 48 }
) {
    const { width, height } = SHEET;
    const colours = DYES.map((name) => hex(dyes[name] ?? dyes.skin));
    const all = new Uint8Array(width * height * 6);
    const done = new Uint8Array(width * height);
    const open = opener(mesh, { rays });
    const hangs = mesh.skin.map((bones) =>
        bones.some(([name, much]) => name === loose && much > 0.5)
    );
    const still = loose && {
        p: mesh.p,
        tris: mesh.tris.filter((tri) => !tri.every((v) => hangs[v])),
    };
    const openStill = still ? opener(still, { rays }) : open;
    /** How open the sky is at a place that goes with a corner of the mesh. */
    const openAt = (v, p, n) => (hangs[v] ? open : openStill)(p, n);

    // Flat colours: find the shade, and with it the place on the ramp.
    const sheet = mesh.paint.map((paint, v) => {
        if (paint.at) return paint.at;
        const n = mesh.n[v];
        const light = paint.light || SKIN;
        const deep = paint.deep ?? 0.62;
        const shade =
            light(n, mesh.p[v]) *
            mix(1, openAt(v, mesh.p[v], n), deep) *
            (paint.much ?? 1);
        return [
            0.5 + ((RAMP.width - 1) * clamp(shade, 0, RAMP.most)) / RAMP.most,
            RAMP.top + (DYES.indexOf(paint.dye) + 0.5) * 4,
        ];
    });

    // Parts on the sheet: which triangle is where, then paint.
    const owner = new Int32Array(width * height).fill(-1);
    const inside = new Float32Array(width * height * 2);
    const slack = new Float32Array(width * height).fill(-1);
    mesh.tris.forEach((tri, t) => {
        if (!mesh.parts[t]) return;
        const [a, b, c] = tri.map((v) => sheet[v]);
        const area =
            (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-9) return;
        const xs = [a[0], b[0], c[0]];
        const ys = [a[1], b[1], c[1]];
        for (
            let y = Math.max(0, Math.floor(Math.min(...ys)) - 1);
            y <= Math.min(height - 1, Math.ceil(Math.max(...ys)) + 1);
            y++
        )
            for (
                let x = Math.max(0, Math.floor(Math.min(...xs)) - 1);
                x <= Math.min(width - 1, Math.ceil(Math.max(...xs)) + 1);
                x++
            ) {
                const [px, py] = [x + 0.5, y + 0.5];
                const v =
                    ((px - a[0]) * (c[1] - a[1]) -
                        (py - a[1]) * (c[0] - a[0])) /
                    area;
                const w =
                    ((b[0] - a[0]) * (py - a[1]) -
                        (b[1] - a[1]) * (px - a[0])) /
                    area;
                const u = 1 - v - w;
                // Texels just outside belong to the nearest triangle too.
                const size = Math.sqrt(Math.abs(area)) || 1;
                const least = Math.min(u, v, w) * size;
                if (least < -1.4) continue;
                const at = y * width + x;
                if (owner[at] >= 0 && slack[at] >= Math.min(least, 0)) continue;
                owner[at] = t;
                slack[at] = Math.min(least, 0);
                inside[at * 2] = v;
                inside[at * 2 + 1] = w;
            }
    });
    /** What is at a texel, or `dx` and `dy` texels from its middle. */
    const place = (at, dx = 0, dy = 0) => {
        const [a, b, c] = mesh.tris[owner[at]];
        let v = inside[at * 2];
        let w = inside[at * 2 + 1];
        if (dx || dy) {
            const [o, p, q] = [a, b, c].map((i) => sheet[i]);
            const [e, f] = [p, q].map((t) => [t[0] - o[0], t[1] - o[1]]);
            const area = e[0] * f[1] - e[1] * f[0];
            v += (dx * f[1] - dy * f[0]) / area;
            w += (e[0] * dy - e[1] * dx) / area;
        }
        // Just past the edge of a sliver is a place far away: stay on it.
        if (Math.min(v, w, 1 - v - w) < -0.4) {
            [v, w] = [clamp(v), clamp(w)];
            const over = Math.max(1, v + w);
            [v, w] = [v / over, w / over];
        }
        const u = 1 - v - w;
        const blend = (list) =>
            [0, 1, 2].map(
                (i) => list[a][i] * u + list[b][i] * v + list[c][i] * w
            );
        return { p: blend(mesh.p), n: unit(blend(mesh.n)) };
    };
    // Shadow is soft: one look in every four by four texels is plenty.
    const STEP = 4;
    const [cols, rows] = [width / STEP, height / STEP];
    const seen = new Float32Array(cols * rows).fill(-1);
    for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++)
            search: for (const least of [0, -Infinity])
                for (const [dx, dy] of NEAR) {
                    // Rather a place on the mesh than one just past its edge.
                    const at = (y * STEP + dy) * width + x * STEP + dx;
                    if (owner[at] < 0 || slack[at] < least) continue;
                    const { p, n } = place(at);
                    seen[y * cols + x] = openAt(mesh.tris[owner[at]][0], p, n);
                    break search;
                }
    const part = (x, y) => {
        const at =
            clamp(Math.round(y * STEP + 1.5), 0, height - 1) * width +
            clamp(Math.round(x * STEP + 1.5), 0, width - 1);
        return owner[at] < 0 ? null : mesh.parts[owner[at]];
    };
    const soft = seen.slice();
    for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
            if (seen[y * cols + x] < 0) continue;
            let [sum, much] = [0, 0];
            const own = part(x, y);
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const [i, j] = [x + dx, y + dy];
                    if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
                    const s = seen[j * cols + i];
                    if (s < 0 || (own && part(i, j) !== own)) continue;
                    const k = (2 - Math.abs(dx)) * (2 - Math.abs(dy));
                    sum += s * k;
                    much += k;
                }
            if (much) soft[y * cols + x] = sum / much;
        }
    const shadow = (x, y, own) => {
        const [fx, fy] = [(x - 1.5) / STEP, (y - 1.5) / STEP];
        const [i, j] = [Math.floor(fx), Math.floor(fy)];
        let [sum, much] = [0, 0];
        for (let dy = 0; dy <= 1; dy++)
            for (let dx = 0; dx <= 1; dx++) {
                const [a, b] = [i + dx, j + dy];
                if (a < 0 || b < 0 || a >= cols || b >= rows) continue;
                const s = soft[b * cols + a];
                if (s < 0 || (part(a, b) || own) !== own) continue;
                const k =
                    Math.abs(1 - dx - (fx - i)) * Math.abs(1 - dy - (fy - j)) +
                    1e-4;
                sum += s * k;
                much += k;
            }
        return much ? sum / much : 1;
    };
    const grain = dice(3);
    const dye = (name, shade) => {
        const colour = colours[DYES.indexOf(name)];
        const kept = KEPT[name];
        if (kept === undefined) return [...tone(colour, shade), 0, 0, 0];
        const light = clamp(shade, 0.01, RAMP.most);
        return [
            ...tone(colour, kept ? light : calm(light, calmer(colour))),
            ...[0, 1, 2].map((i) =>
                i === kept ? (light / RAMP.most) * 255 : 0
            ),
        ];
    };
    const put = (at, colour) => {
        for (let i = 0; i < 6; i++)
            all[at * 6 + i] = clamp(
                Math.floor(colour[i] + (i < 3 ? grain() : 0.5)),
                0,
                255
            );
        done[at] = 1;
    };
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const at = y * width + x;
            if (owner[at] < 0) continue;
            const painter = painters[mesh.parts[owner[at]]];
            const open = shadow(x, y, mesh.parts[owner[at]]);
            const looks = (painter.fine ? FOUR : ONE).map(([dx, dy]) =>
                painter({
                    ...place(at, dx, dy),
                    open,
                    x: x + dx,
                    y: y + dy,
                    dye,
                })
            );
            put(
                at,
                looks[0].map(
                    (_, i) =>
                        looks.reduce((sum, c) => sum + c[i], 0) / looks.length
                )
            );
        }
    // A few texels more around every part, so its edges never fray.
    for (let round = 0; round < 6; round++) {
        const last = done.slice();
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const at = y * width + x;
                if (last[at]) continue;
                for (const [dx, dy] of SIDES) {
                    const [i, j] = [x + dx, y + dy];
                    if (i < 0 || j < 0 || i >= width || j >= height) continue;
                    if (!last[j * width + i]) continue;
                    for (let k = 0; k < 6; k++)
                        all[at * 6 + k] = all[(j * width + i) * 6 + k];
                    done[at] = 1;
                    break;
                }
            }
    }
    const pixels = new Uint8Array(width * height * 3);
    for (let i = 0; i < pixels.length; i++)
        pixels[i] = all[((i / 3) | 0) * 6 + (i % 3)];
    if (worn) {
        const data = new Float32Array(width * height * 4);
        const each = (f) => {
            for (let i = 0; i < pixels.length; i++) f(i, ((i / 3) | 0) + i);
        };
        each((i, at) => (data[at] = pixels[i]));
        dyeClothes({ data, width }, worn, dyes);
        each((i, at) => (pixels[i] = Math.min(255, data[at] + grain())));
    }
    const box = CLOTHES_BOX;
    const clothes = new Uint8Array(box.width * box.height * 3);
    for (let i = 0; i < clothes.length; i++) {
        const [x, y] = [((i / 3) | 0) % box.width, (i / 3 / box.width) | 0];
        clothes[i] = all[(y * width + x) * 6 + 3 + (i % 3)];
    }
    for (let row = 0; row < height - RAMP.top; row++)
        for (let x = 0; x < RAMP.width; x++) {
            const colour = tone(
                colours[row >> 2],
                (x * RAMP.most) / (RAMP.width - 1)
            );
            const at = ((RAMP.top + row) * width + x) * 3;
            for (let i = 0; i < 3; i++) pixels[at + i] = Math.round(colour[i]);
        }
    return { sheet, pixels, clothes };
}
/** A texel is looked at in its middle, or for `fine` lines in four places. */
const ONE = [[0, 0]];
const FOUR = [
    [-0.25, -0.25],
    [0.25, -0.25],
    [-0.25, 0.25],
    [0.25, 0.25],
];
const SIDES = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
];
const NEAR = [1, 2, 0, 3].flatMap((dy) => [1, 2, 0, 3].map((dx) => [dx, dy]));
