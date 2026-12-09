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
                n.map((c) => c * n[1]),
            ),
        );
    else
        v = unit(
            sub(
                [0, 0, -1],
                n.map((c) => c * -n[2]),
            ),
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
 * Hotspot UVs for a flat triangle list. Each island is measured in its own
 * frame and given the atlas rectangle that fits it best: aspect first (a
 * face may turn 90 degrees to fit), then size against `texelsPerMeter`.
 * Equal fits are chosen between at random (seeded), so repeated pieces
 * don't all show the same patch. Returns uvs (per vertex) and, per island,
 * which rectangle it took and how much it is stretched.
 */
export function hotspotUvs(
    positions,
    { seed = 1, texelsPerMeter = 256, atlasSize = 2048, inset = 8 } = {},
) {
    const rnd = random(seed);
    const uvs = new Float32Array((positions.length / 3) * 2);
    const cell = atlasSize / CELLS;
    const report = [];
    for (const island of islands(positions)) {
        const { u, v } = alignedBasis(positions, island);
        let min = [Infinity, Infinity];
        let max = [-Infinity, -Infinity];
        const coords = [];
        for (const t of island.triangles) {
            for (let k = 0; k < 3; k++) {
                const i = t * 3 + k;
                const p = [
                    positions[i * 3],
                    positions[i * 3 + 1],
                    positions[i * 3 + 2],
                ];
                const c = [dot(p, u), dot(p, v)];
                coords.push([i, c]);
                min = [Math.min(min[0], c[0]), Math.min(min[1], c[1])];
                max = [Math.max(max[0], c[0]), Math.max(max[1], c[1])];
            }
        }
        const w = Math.max(1e-4, max[0] - min[0]);
        const h = Math.max(1e-4, max[1] - min[1]);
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
                    Math.log(Math.sqrt((rw * rh) / (fw * fh))),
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
        let x0 = (rx * cell + inset) / atlasSize;
        let y0 = (ry * cell + inset) / atlasSize;
        let x1 = ((rx + rw) * cell - inset) / atlasSize;
        let y1 = ((ry + rh) * cell - inset) / atlasSize;
        // A face much smaller than every rectangle (a slot's side, a
        // bevel's end) takes a window of its own size at true texel
        // density, somewhere inside the rectangle, instead of the whole
        // rectangle squeezed onto it.
        // Per axis: a face much thinner than its rectangle (a bevel strip
        // on a long trim) takes a band of the rectangle as thin as it is.
        let windowed = false;
        if (pick.rw > pick.fw * 1.5) {
            const ww = (pick.fw * texelsPerMeter) / atlasSize;
            x0 += rnd() * (x1 - x0 - ww);
            x1 = x0 + ww;
            windowed = true;
        }
        if (pick.rh > pick.fh * 1.5) {
            const wh = (pick.fh * texelsPerMeter) / atlasSize;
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
            let s = (c[0] - min[0]) / w;
            let t = (c[1] - min[1]) / h;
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
            stretch: Number(stretch.toFixed(2)),
        });
    }
    return { uvs, islands: report };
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
