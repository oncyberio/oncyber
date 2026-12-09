// Hotspot texturing: one square atlas of rectangles ("hotspots"), each a
// finished patch of material with its own edges and wear, and every flat
// face of every piece mapped onto the rectangle whose shape and size fit
// it best. Pieces share one material and one set of maps, so a whole kit
// draws in one call, and a new piece needs no new texture.
//
// The atlas is a grid of 8 x 8 cells; at the default 2048 px and 256 px a
// metre, one cell is a metre.

/** Rectangles in cells: [x, y, w, h], y down (image rows). */
export const LAYOUT = [
    [0, 0, 4, 4], // big square: floors, large walls
    [4, 0, 4, 2], // wide panels
    [4, 2, 4, 2],
    [0, 4, 2, 2], // squares
    [2, 4, 2, 2],
    [4, 4, 2, 2],
    [6, 4, 2, 2],
    [0, 6, 8, 1], // long trim
    [0, 7, 1, 1], // small squares: caps, ends
    [1, 7, 1, 1],
    [2, 7, 1, 1],
    [3, 7, 1, 1],
    [4, 7, 4, 0.5], // thin trims and bevels
    [4, 7.5, 4, 0.5],
];
export const CELLS = 8;

/**
 * The layout as an SVG: each hotspot a flat grey (a little different from
 * its neighbours, so the image model keeps them apart) inside black
 * gutters. Rasterised with sharp before it goes to the model.
 */
export function layoutSvg(size = 2048, gutter = 12) {
    const cell = size / CELLS;
    const rects = LAYOUT.map(([x, y, w, h], i) => {
        const g = 200 + ((i * 37) % 50);
        return `<rect x="${x * cell + gutter / 2}" y="${
            y * cell + gutter / 2
        }" width="${w * cell - gutter}" height="${
            h * cell - gutter
        }" fill="rgb(${g},${g},${g})"/>`;
    }).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="black"/>${rects}</svg>`;
}

/** Seeded random in [0, 1) (mulberry32). */
export function random(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((v) => v / l);
};

/**
 * Groups a flat triangle list into islands: triangles that share an edge
 * and face the same way (within `angle` degrees). Positions are compared
 * rounded to 0.1 mm, so an unwelded list works.
 */
export function islands(positions, angle = 2) {
    const count = positions.length / 9;
    const P = (t, k) => [
        positions[t * 9 + k * 3],
        positions[t * 9 + k * 3 + 1],
        positions[t * 9 + k * 3 + 2],
    ];
    const normals = [];
    for (let t = 0; t < count; t++)
        normals.push(unit(cross(sub(P(t, 1), P(t, 0)), sub(P(t, 2), P(t, 0)))));
    const keyOf = (p) => p.map((v) => Math.round(v * 1e4)).join(",");
    const edges = new Map();
    for (let t = 0; t < count; t++) {
        for (let k = 0; k < 3; k++) {
            const a = keyOf(P(t, k));
            const b = keyOf(P(t, (k + 1) % 3));
            const key = a < b ? `${a}|${b}` : `${b}|${a}`;
            if (!edges.has(key)) edges.set(key, []);
            edges.get(key).push(t);
        }
    }
    const cos = Math.cos((angle * Math.PI) / 180);
    const group = new Int32Array(count).fill(-1);
    const out = [];
    for (let t = 0; t < count; t++) {
        if (group[t] >= 0) continue;
        const id = out.length;
        const members = [t];
        group[t] = id;
        for (let q = 0; q < members.length; q++) {
            const s = members[q];
            for (let k = 0; k < 3; k++) {
                const a = keyOf(P(s, k));
                const b = keyOf(P(s, (k + 1) % 3));
                for (const o of edges.get(a < b ? `${a}|${b}` : `${b}|${a}`)) {
                    if (group[o] < 0 && dot(normals[o], normals[t]) > cos) {
                        group[o] = id;
                        members.push(o);
                    }
                }
            }
        }
        out.push({ triangles: members, normal: normals[t] });
    }
    return out;
}

/**
 * The 2D frame a face is textured in: v runs up walls (world up projected
 * on the face), floors and ceilings run along x and z.
 */
export function faceBasis(n) {
    let v;
    if (Math.abs(n[1]) < 0.7)
        v = unit(
            sub(
                [0, 1, 0],
                n.map((c) => c * n[1])
            )
        );
    else
        v = unit(
            sub(
                [0, 0, -1],
                n.map((c) => c * -n[2])
            )
        );
    const u = unit(cross(v, n));
    return { u, v };
}

/**
 * The face's frame, turned to its own long side when the face sits at an
 * angle in the world frame (a diagonal brace, a tilted slat): the turn that
 * gives the smallest bounding rectangle wins, but only when it beats the
 * upright frame by more than 10%, so walls and floors keep their grain
 * level.
 */
export function alignedBasis(positions, island) {
    const { u, v } = faceBasis(island.normal);
    const pts = [];
    for (const t of island.triangles)
        for (let k = 0; k < 3; k++) {
            const i = (t * 3 + k) * 3;
            const p = [positions[i], positions[i + 1], positions[i + 2]];
            pts.push([dot(p, u), dot(p, v)]);
        }
    const area = (a) => {
        const [c, s] = [Math.cos(a), Math.sin(a)];
        let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
        for (const [x, y] of pts) {
            const px = c * x + s * y;
            const py = -s * x + c * y;
            x0 = Math.min(x0, px);
            x1 = Math.max(x1, px);
            y0 = Math.min(y0, py);
            y1 = Math.max(y1, py);
        }
        return (x1 - x0) * (y1 - y0);
    };
    const upright = area(0);
    let best = { a: 0, area: upright };
    for (let d = 1; d < 90; d++) {
        const a = (d * Math.PI) / 180;
        const value = area(a);
        if (value < best.area) best = { a, area: value };
    }
    if (best.area > upright * 0.9) return { u, v };
    const [c, s] = [Math.cos(best.a), Math.sin(best.a)];
    return {
        u: u.map((x, k) => c * x + s * v[k]),
        v: v.map((x, k) => -s * u[k] + c * x),
    };
}

/**
 * Triangles tagged smooth, grouped where neighbours meet at less than
 * their crease angle. Only groups that really curve are returned (a flat
 * cap is left to the flat-face path): each is one surface to wrap one
 * rectangle around, such as a cone, a tube or a ring of a turned profile.
 */
export function curvedGroups(positions, smooth) {
    const count = positions.length / 9;
    if (!smooth) return [];
    const P = (t, k) => [
        positions[t * 9 + k * 3],
        positions[t * 9 + k * 3 + 1],
        positions[t * 9 + k * 3 + 2],
    ];
    const normals = [];
    for (let t = 0; t < count; t++)
        normals.push(unit(cross(sub(P(t, 1), P(t, 0)), sub(P(t, 2), P(t, 0)))));
    const keyOf = (p) => p.map((v) => Math.round(v * 1e4)).join(",");
    const edges = new Map();
    const edgeKeys = (t) =>
        [0, 1, 2].map((k) => {
            const a = keyOf(P(t, k));
            const b = keyOf(P(t, (k + 1) % 3));
            return a < b ? `${a}|${b}` : `${b}|${a}`;
        });
    for (let t = 0; t < count; t++) {
        if (!(smooth[t * 3] > 0)) continue;
        for (const key of edgeKeys(t)) {
            if (!edges.has(key)) edges.set(key, []);
            edges.get(key).push(t);
        }
    }
    const seen = new Uint8Array(count);
    const out = [];
    for (let t = 0; t < count; t++) {
        if (seen[t] || !(smooth[t * 3] > 0)) continue;
        const members = [t];
        seen[t] = 1;
        let curved = false;
        for (let q = 0; q < members.length; q++) {
            const s = members[q];
            const cos = Math.cos((smooth[s * 3] * Math.PI) / 180);
            for (const key of edgeKeys(s)) {
                for (const o of edges.get(key)) {
                    if (seen[o]) continue;
                    const d = dot(normals[o], normals[s]);
                    if (d > cos) {
                        seen[o] = 1;
                        members.push(o);
                        if (dot(normals[o], normals[t]) < 0.9994) curved = true;
                    }
                }
            }
        }
        if (curved) out.push({ triangles: members });
    }
    return out;
}

/**
 * How long one unit of u and one unit of v are on the surface, in metres
 * (area-weighted over the triangles): what a wrapped surface measures
 * around and along.
 */
function metricPerUv(positions, sourceUvs, triangles) {
    let [su, sv, total] = [0, 0, 0];
    for (const t of triangles) {
        const p = [0, 1, 2].map((k) => [
            positions[t * 9 + k * 3],
            positions[t * 9 + k * 3 + 1],
            positions[t * 9 + k * 3 + 2],
        ]);
        const q = [0, 1, 2].map((k) => [
            sourceUvs[(t * 3 + k) * 2],
            sourceUvs[(t * 3 + k) * 2 + 1],
        ]);
        const e1 = sub(p[1], p[0]);
        const e2 = sub(p[2], p[0]);
        const [du1, dv1] = [q[1][0] - q[0][0], q[1][1] - q[0][1]];
        const [du2, dv2] = [q[2][0] - q[0][0], q[2][1] - q[0][1]];
        const det = du1 * dv2 - du2 * dv1;
        if (Math.abs(det) < 1e-9) continue;
        const dPdu = e1.map((v, k) => (v * dv2 - e2[k] * dv1) / det);
        const dPdv = e2.map((v, k) => (v * du1 - e1[k] * du2) / det);
        const area = Math.hypot(...cross(e1, e2)) / 2;
        su += Math.hypot(...dPdu) * area;
        sv += Math.hypot(...dPdv) * area;
        total += area;
    }
    return total ? [su / total, sv / total] : null;
}

/**
 * Hotspot UVs for a flat triangle list. Each flat face is measured in its
 * own frame and given the atlas rectangle that fits it best: aspect first
 * (a face may turn 90 degrees to fit), then size against `texelsPerMeter`.
 * Equal fits are chosen between at random (seeded), so repeated pieces
 * don't all show the same patch.
 *
 * With `smooth` (a crease angle per vertex, 0 for flat) and `sourceUvs`
 * (the surface's own around-and-along coordinates), each curved surface
 * takes one rectangle wrapped around it instead of one per facet, kept
 * clear of the rectangle's worn border.
 *
 * Returns uvs (per vertex) and, per island, which rectangle it took and
 * how much it is stretched.
 */
export function hotspotUvs(
    positions,
    {
        seed = 1,
        texelsPerMeter = 256,
        atlasSize = 2048,
        inset = 8,
        smooth = null,
        sourceUvs = null,
    } = {}
) {
    const rnd = random(seed);
    const uvs = new Float32Array((positions.length / 3) * 2);
    const cell = atlasSize / CELLS;
    const report = [];
    // Gives an island of metric size w x h, with its vertices at (s, t) in
    // 0..1, its rectangle (or a window of one) and writes the UVs.
    const place = (coords, w, h, { margin = inset, wrapped = false } = {}) => {
        const scored = [];
        LAYOUT.forEach((r, index) => {
            const rw = (r[2] * cell) / texelsPerMeter;
            const rh = (r[3] * cell) / texelsPerMeter;
            for (const turned of [false, true]) {
                // A square turned is the same fit with the grain sideways.
                if (turned && r[2] === r[3]) continue;
                const [fw, fh] = turned ? [h, w] : [w, h];
                const aspect = Math.abs(Math.log(rw / rh / (fw / fh)));
                const size = Math.abs(
                    Math.log(Math.sqrt((rw * rh) / (fw * fh)))
                );
                scored.push({
                    index,
                    turned,
                    score: aspect * 2 + size + (turned ? 0.05 : 0),
                    rw,
                    rh,
                    fw,
                    fh,
                });
            }
        });
        scored.sort((a, b) => a.score - b.score);
        const close = scored.filter((s) => s.score <= scored[0].score + 0.15);
        const pick = close[Math.floor(rnd() * close.length)];
        const [rx, ry, rw, rh] = LAYOUT[pick.index];
        let x0 = (rx * cell + margin) / atlasSize;
        let y0 = (ry * cell + margin) / atlasSize;
        let x1 = ((rx + rw) * cell - margin) / atlasSize;
        let y1 = ((ry + rh) * cell - margin) / atlasSize;
        // A face much smaller than every rectangle (a slot's side, a
        // bevel's end) takes a window of its own size at true texel
        // density, somewhere inside the rectangle, instead of the whole
        // rectangle squeezed onto it.
        // Per axis: a face much thinner than its rectangle (a bevel strip
        // on a long trim) takes a band of the rectangle as thin as it is.
        let windowed = false;
        if (pick.rw > pick.fw * 1.5) {
            const ww = Math.min(
                x1 - x0,
                (pick.fw * texelsPerMeter) / atlasSize
            );
            x0 += rnd() * (x1 - x0 - ww);
            x1 = x0 + ww;
            windowed = true;
        }
        if (pick.rh > pick.fh * 1.5) {
            const wh = Math.min(
                y1 - y0,
                (pick.fh * texelsPerMeter) / atlasSize
            );
            y0 += rnd() * (y1 - y0 - wh);
            y1 = y0 + wh;
            windowed = true;
        }
        // How much bigger the texture is drawn than it was painted (1 is
        // true density), on the geometric mean of the two axes.
        const sx = pick.rw > pick.fw * 1.5 ? 1 : pick.rw / pick.fw;
        const sy = pick.rh > pick.fh * 1.5 ? 1 : pick.rh / pick.fh;
        const stretch = Math.sqrt(sx * sy);
        const flipU = rnd() < 0.5;
        for (const [i, c] of coords) {
            let [s, t] = c;
            if (pick.turned) [s, t] = [t, 1 - s];
            if (flipU && !pick.turned) s = 1 - s;
            // Image rows run down; t = 1 (the top of a wall) is the
            // rectangle's top row.
            uvs[i * 2] = x0 + s * (x1 - x0);
            uvs[i * 2 + 1] = y0 + (1 - t) * (y1 - y0);
        }
        report.push({
            rect: pick.index,
            turned: pick.turned,
            size: [Number(w.toFixed(3)), Number(h.toFixed(3))],
            windowed,
            ...(wrapped ? { wrapped } : {}),
            stretch: Number(stretch.toFixed(2)),
        });
    };

    // Curved surfaces first: one rectangle each, by their own coordinates.
    const taken = new Uint8Array(positions.length / 9);
    if (smooth && sourceUvs) {
        for (const group of curvedGroups(positions, smooth)) {
            const scale = metricPerUv(positions, sourceUvs, group.triangles);
            if (!scale) continue;
            let min = [Infinity, Infinity];
            let max = [-Infinity, -Infinity];
            for (const t of group.triangles)
                for (let k = 0; k < 3; k++) {
                    const i = t * 3 + k;
                    const c = [sourceUvs[i * 2], sourceUvs[i * 2 + 1]];
                    min = [Math.min(min[0], c[0]), Math.min(min[1], c[1])];
                    max = [Math.max(max[0], c[0]), Math.max(max[1], c[1])];
                }
            const du = Math.max(1e-6, max[0] - min[0]);
            const dv = Math.max(1e-6, max[1] - min[1]);
            const coords = [];
            for (const t of group.triangles) {
                taken[t] = 1;
                for (let k = 0; k < 3; k++) {
                    const i = t * 3 + k;
                    coords.push([
                        i,
                        [
                            (sourceUvs[i * 2] - min[0]) / du,
                            (sourceUvs[i * 2 + 1] - min[1]) / dv,
                        ],
                    ]);
                }
            }
            place(
                coords,
                Math.max(1e-4, scale[0] * du),
                Math.max(1e-4, scale[1] * dv),
                { margin: Math.max(inset, cell * 0.09), wrapped: true }
            );
        }
    }

    // Then the flat faces, among the triangles left.
    const rest = [];
    for (let t = 0; t < taken.length; t++) if (!taken[t]) rest.push(t);
    const flat = new Float32Array(rest.length * 9);
    rest.forEach((t, n) =>
        flat.set(positions.subarray(t * 9, t * 9 + 9), n * 9)
    );
    for (const island of islands(flat)) {
        const { u, v } = alignedBasis(flat, island);
        let min = [Infinity, Infinity];
        let max = [-Infinity, -Infinity];
        const raw = [];
        for (const t of island.triangles) {
            for (let k = 0; k < 3; k++) {
                const i = t * 3 + k;
                const p = [flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]];
                const c = [dot(p, u), dot(p, v)];
                raw.push([rest[t] * 3 + k, c]);
                min = [Math.min(min[0], c[0]), Math.min(min[1], c[1])];
                max = [Math.max(max[0], c[0]), Math.max(max[1], c[1])];
            }
        }
        const w = Math.max(1e-4, max[0] - min[0]);
        const h = Math.max(1e-4, max[1] - min[1]);
        place(
            raw.map(([i, c]) => [
                i,
                [(c[0] - min[0]) / w, (c[1] - min[1]) / h],
            ]),
            w,
            h
        );
    }
    return { uvs, islands: report };
}

/**
 * Normals for a flat triangle list: flat, except where `smooth` gives a
 * crease angle (degrees, per vertex), where a vertex takes the average of
 * the faces around it that meet its own face at less than that angle.
 */
export function shadedNormals(positions, smooth = null) {
    const out = flatNormals(positions);
    if (!smooth) return out;
    const count = positions.length / 9;
    const keyOf = (i) =>
        `${Math.round(positions[i * 3] * 1e4)},${Math.round(
            positions[i * 3 + 1] * 1e4
        )},${Math.round(positions[i * 3 + 2] * 1e4)}`;
    const area = new Float32Array(count);
    for (let t = 0; t < count; t++) {
        const p = (k) => [
            positions[t * 9 + k * 3],
            positions[t * 9 + k * 3 + 1],
            positions[t * 9 + k * 3 + 2],
        ];
        area[t] = Math.hypot(...cross(sub(p(1), p(0)), sub(p(2), p(0)))) / 2;
    }
    const around = new Map();
    for (let i = 0; i < count * 3; i++) {
        if (!(smooth[i] > 0)) continue;
        const key = keyOf(i);
        if (!around.has(key)) around.set(key, []);
        around.get(key).push(Math.floor(i / 3));
    }
    const flat = out.slice();
    for (let i = 0; i < count * 3; i++) {
        if (!(smooth[i] > 0)) continue;
        const t = Math.floor(i / 3);
        const own = [flat[t * 9], flat[t * 9 + 1], flat[t * 9 + 2]];
        const cos = Math.cos((smooth[i] * Math.PI) / 180);
        const sum = [0, 0, 0];
        for (const o of around.get(keyOf(i))) {
            const n = [flat[o * 9], flat[o * 9 + 1], flat[o * 9 + 2]];
            if (dot(n, own) < cos) continue;
            for (let k = 0; k < 3; k++) sum[k] += n[k] * area[o];
        }
        out.set(unit(sum), i * 3);
    }
    return out;
}

/** Flat normals for a flat triangle list. */
export function flatNormals(positions) {
    const out = new Float32Array(positions.length);
    for (let t = 0; t < positions.length / 9; t++) {
        const p = (k) => [
            positions[t * 9 + k * 3],
            positions[t * 9 + k * 3 + 1],
            positions[t * 9 + k * 3 + 2],
        ];
        const n = unit(cross(sub(p(1), p(0)), sub(p(2), p(0))));
        for (let k = 0; k < 3; k++) out.set(n, t * 9 + k * 3);
    }
    return out;
}
