// Soft shapes made into skin: first a fine, even mesh all over a shape, then
// only the triangles that keep it best. What a box cuts off stays open.
import { clamp, cross, dot, length, slope, sub, unit } from "./maths.mjs";

/** An even skin over `shape` between two corners, `step` apart. */
export function skinOf(shape, low, high, step) {
    const size = low.map((v, i) =>
        Math.max(2, Math.round((high[i] - v) / step))
    );
    const cell = low.map((v, i) => (high[i] - v) / size[i]);
    const [nx, ny, nz] = size.map((n) => n + 1);
    const at = (i, j, k) => (i * ny + j) * nz + k;
    const value = new Float32Array(nx * ny * nz);
    // Far from the shape one look is enough for a whole block.
    const BLOCK = 6;
    const far = (Math.hypot(...cell) * BLOCK) / 2;
    for (let i0 = 0; i0 < nx; i0 += BLOCK)
        for (let j0 = 0; j0 < ny; j0 += BLOCK)
            for (let k0 = 0; k0 < nz; k0 += BLOCK) {
                const d = shape([
                    low[0] + (i0 + BLOCK / 2) * cell[0],
                    low[1] + (j0 + BLOCK / 2) * cell[1],
                    low[2] + (k0 + BLOCK / 2) * cell[2],
                ]);
                const skip = Math.abs(d) > far * 1.8;
                for (let i = i0; i < Math.min(nx, i0 + BLOCK); i++)
                    for (let j = j0; j < Math.min(ny, j0 + BLOCK); j++)
                        for (let k = k0; k < Math.min(nz, k0 + BLOCK); k++)
                            value[at(i, j, k)] = skip
                                ? d
                                : shape([
                                      low[0] + i * cell[0],
                                      low[1] + j * cell[1],
                                      low[2] + k * cell[2],
                                  ]);
            }
    const p = [];
    const own = new Int32Array(size[0] * size[1] * size[2]).fill(-1);
    const room = (i, j, k) => (i * size[1] + j) * size[2] + k;
    for (let i = 0; i < size[0]; i++)
        for (let j = 0; j < size[1]; j++)
            for (let k = 0; k < size[2]; k++) {
                let inside = 0;
                for (let c = 0; c < 8; c++)
                    if (
                        value[
                            at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))
                        ] < 0
                    )
                        inside++;
                if (!inside || inside === 8) continue;
                const sum = [0, 0, 0];
                let count = 0;
                for (const [a, b] of EDGES) {
                    const [u, v] = [a, b].map(
                        (c) =>
                            value[
                                at(
                                    i + (c & 1),
                                    j + ((c >> 1) & 1),
                                    k + (c >> 2)
                                )
                            ]
                    );
                    if (u < 0 === v < 0) continue;
                    const t = u / (u - v);
                    for (let x = 0; x < 3; x++) {
                        const [s, e] = [(a >> x) & 1, (b >> x) & 1];
                        sum[x] += s + (e - s) * t;
                    }
                    count++;
                }
                const cellAt = [i, j, k];
                const edge = cellAt.map((c, x) =>
                    c === 0 ? low[x] : c === size[x] - 1 ? high[x] : null
                );
                let q = cellAt.map(
                    (c, x) => low[x] + (c + sum[x] / count) * cell[x]
                );
                const start = q;
                for (let turn = 0; turn < 4; turn++) {
                    q = q.map((v, x) => edge[x] ?? v);
                    const d = shape(q);
                    const n = slope(shape, q).map((v, x) =>
                        edge[x] == null ? v : 0
                    );
                    const l = dot(n, n) || 1;
                    q = q.map((v, x) =>
                        clamp(
                            v - (n[x] * d) / l,
                            start[x] - cell[x],
                            start[x] + cell[x]
                        )
                    );
                }
                own[room(i, j, k)] = p.push(q.map((v, x) => edge[x] ?? v)) - 1;
            }
    const tris = [];
    const quad = (cells, turn) => {
        const v = cells.map(([i, j, k]) =>
            i < 0 ||
            j < 0 ||
            k < 0 ||
            i >= size[0] ||
            j >= size[1] ||
            k >= size[2]
                ? -1
                : own[room(i, j, k)]
        );
        if (v.some((x) => x < 0)) return;
        const [a, b, c, d] = turn ? v : [v[3], v[2], v[1], v[0]];
        if (length(sub(p[a], p[c])) < length(sub(p[b], p[d])))
            tris.push([a, b, c], [a, c, d]);
        else tris.push([a, b, d], [b, c, d]);
    };
    for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++)
            for (let k = 0; k < nz; k++) {
                const here = value[at(i, j, k)] < 0;
                if (i < nx - 1 && here !== value[at(i + 1, j, k)] < 0)
                    quad(
                        [
                            [i, j - 1, k - 1],
                            [i, j, k - 1],
                            [i, j, k],
                            [i, j - 1, k],
                        ],
                        here
                    );
                if (j < ny - 1 && here !== value[at(i, j + 1, k)] < 0)
                    quad(
                        [
                            [i - 1, j, k - 1],
                            [i - 1, j, k],
                            [i, j, k],
                            [i, j, k - 1],
                        ],
                        here
                    );
                if (k < nz - 1 && here !== value[at(i, j, k + 1)] < 0)
                    quad(
                        [
                            [i - 1, j - 1, k],
                            [i, j - 1, k],
                            [i, j, k],
                            [i - 1, j, k],
                        ],
                        here
                    );
            }
    // Every triangle is turned to be seen from outside.
    let out = 0;
    for (const [a, b, c] of tris.slice(0, 400))
        out += dot(cross(sub(p[b], p[a]), sub(p[c], p[a])), slope(shape, p[a]));
    if (out < 0) tris.forEach((t) => t.reverse());
    return { p, tris, low, high };
}
const EDGES = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
];

/**
 * Takes a skin down to `want` triangles, each time the pair of places that
 * is missed least. `reach` is the longest an edge may be at a place, `along`
 * the same where the skin ends, and `matters` how much more than elsewhere
 * its shape is worth there.
 */
export function fewer(
    skin,
    want,
    { reach = () => Infinity, along = () => Infinity, matters = () => 1 } = {}
) {
    const p = skin.p.map((v) => v.slice());
    const tris = skin.tris.map((t) => t.slice());
    const own = p.map(() => new Set());
    tris.forEach((t, i) => t.forEach((v) => own[v].add(i)));
    // Every place remembers the planes it was on (a quadric).
    const Q = p.map(() => new Float64Array(10));
    const plane = (q, [a, b, c], d, w) => {
        const m = [
            a * a,
            a * b,
            a * c,
            a * d,
            b * b,
            b * c,
            b * d,
            c * c,
            c * d,
            d * d,
        ];
        for (let i = 0; i < 10; i++) q[i] += m[i] * w;
    };
    const facing = ([a, b, c]) => cross(sub(p[b], p[a]), sub(p[c], p[a]));
    const edges = new Map();
    const key = (a, b) => (a < b ? a * p.length + b : b * p.length + a);
    for (const t of tris) {
        const n = facing(t);
        const area = length(n) / 2;
        const u = unit(n);
        const worth = matters(p[t[0]]);
        for (const v of t) plane(Q[v], u, -dot(u, p[v]), (area / 3) * worth);
        for (let k = 0; k < 3; k++) {
            const [a, b] = [t[k], t[(k + 1) % 3]];
            const e = edges.get(key(a, b));
            if (e) e[2]++;
            else edges.set(key(a, b), [a, b, 1, u]);
        }
    }
    const rim = new Uint8Array(p.length);
    for (const [a, b, count, u] of edges.values()) {
        if (count !== 1) continue;
        rim[a] = rim[b] = 1;
        const way = sub(p[b], p[a]);
        const n = unit(cross(way, u));
        const w = dot(way, way) * 2;
        for (const v of [a, b]) plane(Q[v], n, -dot(n, p[v]), w);
    }
    // Where the box cut the skin, it stays on the cut.
    const sides = p.map((v) =>
        [0, 1, 2].map((x) =>
            v[x] === skin.low[x]
                ? skin.low[x]
                : v[x] === skin.high[x]
                ? skin.high[x]
                : null
        )
    );
    const missed = (q, [x, y, z]) =>
        q[0] * x * x +
        2 * q[1] * x * y +
        2 * q[2] * x * z +
        2 * q[3] * x +
        q[4] * y * y +
        2 * q[5] * y * z +
        2 * q[6] * y +
        q[7] * z * z +
        2 * q[8] * z +
        q[9];
    const best = (q) => {
        const [a, b, c, d, e, f, g, h, i] = q;
        const det =
            a * (e * h - f * f) - b * (b * h - f * c) + c * (b * f - e * c);
        const size = a + e + h;
        if (Math.abs(det) < 1e-4 * size * size * size) return null;
        return [
            -(d * (e * h - f * f) - b * (g * h - f * i) + c * (g * f - e * i)) /
                det,
            -(a * (g * h - f * i) - d * (b * h - f * c) + c * (b * i - g * c)) /
                det,
            -(a * (e * i - g * f) - b * (b * i - g * c) + d * (b * f - e * c)) /
                det,
        ];
    };
    const heap = [];
    const push = (item) => {
        let i = heap.push(item) - 1;
        while (i) {
            const up = (i - 1) >> 1;
            if (heap[up][0] <= heap[i][0]) break;
            [heap[up], heap[i]] = [heap[i], heap[up]];
            i = up;
        }
    };
    const pop = () => {
        const top = heap[0];
        const last = heap.pop();
        if (heap.length) {
            heap[0] = last;
            let i = 0;
            for (;;) {
                let m = i;
                for (const c of [i * 2 + 1, i * 2 + 2])
                    if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
                if (m === i) break;
                [heap[m], heap[i]] = [heap[i], heap[m]];
                i = m;
            }
        }
        return top;
    };
    const age = new Uint32Array(p.length);
    const consider = (a, b) => {
        const outer = rim[a] && rim[b] && edgeCount(a, b) === 1;
        if (rim[a] && rim[b] && !outer) return;
        const q = Q[a].map((v, i) => v + Q[b][i]);
        const choices = [];
        if (rim[a] && !rim[b]) choices.push(p[a]);
        else if (rim[b] && !rim[a]) choices.push(p[b]);
        else {
            const fixed = [0, 1, 2].map((x) => sides[a][x] ?? sides[b][x]);
            const kept = (v) =>
                fixed.every((f, x) => f === null || Math.abs(f - v[x]) < 1e-9);
            const middle = p[a].map((v, i) => (v + p[b][i]) / 2);
            const o = best(q);
            const l = length(sub(p[a], p[b]));
            if (o && length(sub(o, middle)) < l * 1.2)
                choices.push(o.map((v, x) => fixed[x] ?? v));
            choices.push(middle, p[a], p[b]);
            for (let i = choices.length - 1; i >= 0; i--)
                if (!kept(choices[i])) choices.splice(i, 1);
            if (!choices.length) return;
        }
        let pick = null;
        for (const c of choices) {
            const e = Math.max(missed(q, c), 0);
            if (!pick || e < pick[0]) pick = [e, c];
        }
        const l = length(sub(p[a], p[b]));
        push([pick[0] + 1e-10 * l * l, a, b, age[a], age[b], pick[1]]);
    };
    const edgeCount = (a, b) => {
        let count = 0;
        for (const t of own[a]) if (tris[t].includes(b)) count++;
        return count;
    };
    for (const [a, b] of edges.values()) consider(a, b);
    let left = tris.length;
    while (left > want && heap.length) {
        const [, a, b, ageA, ageB, to] = pop();
        if (age[a] !== ageA || age[b] !== ageB) continue;
        const shared = [...own[a]].filter((t) => tris[t].includes(b));
        // Only where the skin stays one sheet.
        const round = (v) => {
            const all = new Set();
            for (const t of own[v])
                for (const w of tris[t]) if (w !== v) all.add(w);
            return all;
        };
        const [near, other] = [round(a), round(b)];
        let common = 0;
        for (const v of near) if (other.has(v)) common++;
        if (common !== shared.length) continue;
        const [long, edge] = [reach(to), along(to)];
        let good = true;
        for (const v of [a, b]) {
            for (const t of own[v]) {
                if (shared.includes(t)) continue;
                const old = facing(tris[t]);
                const c = tris[t].map((w) => (w === v ? to : p[w]));
                const n = cross(sub(c[1], c[0]), sub(c[2], c[0]));
                const l = [0, 1, 2].map((k) =>
                    length(sub(c[k], c[(k + 1) % 3]))
                );
                const size = length(n);
                const fair =
                    (2 * Math.sqrt(3) * size) /
                    (l[0] ** 2 + l[1] ** 2 + l[2] ** 2);
                if (
                    dot(old, n) < 0.35 * length(old) * size ||
                    fair < 0.09 ||
                    l.some((x, k) => {
                        const [i, j] = [tris[t][k], tris[t][(k + 1) % 3]];
                        return x > (rim[i] && rim[j] ? edge : long);
                    })
                ) {
                    good = false;
                    break;
                }
            }
            if (!good) break;
        }
        if (!good) continue;
        for (const t of shared) {
            for (const v of tris[t]) own[v].delete(t);
            tris[t] = null;
            left--;
        }
        for (const t of own[b]) {
            tris[t] = tris[t].map((v) => (v === b ? a : v));
            own[a].add(t);
        }
        own[b].clear();
        p[a] = to.slice();
        for (let i = 0; i < 10; i++) Q[a][i] += Q[b][i];
        sides[a] = [0, 1, 2].map((x) => sides[a][x] ?? sides[b][x]);
        rim[a] |= rim[b];
        age[a]++;
        age[b]++;
        for (const v of round(a)) consider(a, v);
    }
    // Only what is left, counted anew.
    const name = new Map();
    const kept = [];
    for (const t of tris) {
        if (!t) continue;
        kept.push(
            t.map((v) => {
                if (!name.has(v)) name.set(v, name.size);
                return name.get(v);
            })
        );
    }
    return {
        p: [...name.keys()].map((v) => p[v]),
        tris: kept,
        low: skin.low,
        high: skin.high,
    };
}

/** The places of a skin on one of the cuts, in order round an axis. */
export function cutOf(skin, axis, at) {
    const [u, v] = [0, 1, 2].filter((x) => x !== axis);
    const list = [];
    skin.p.forEach((q, i) => {
        if (Math.abs(q[axis] - at) < 1e-9) list.push(i);
    });
    const middle = [u, v].map(
        (x) => list.reduce((s, i) => s + skin.p[i][x], 0) / list.length
    );
    const turn = (i) =>
        Math.atan2(skin.p[i][v] - middle[1], skin.p[i][u] - middle[0]);
    return list.sort((a, b) => turn(a) - turn(b));
}

/** Joins two rings of a mesh that have different numbers of places. */
export function zip(mesh, a, b, part = null) {
    // Start where the two are closest, then always take the shorter step.
    const far = (i, j) => length(sub(mesh.p[i], mesh.p[j]));
    let start = 0;
    b.forEach((v, j) => {
        if (far(a[0], v) < far(a[0], b[start])) start = j;
    });
    const way = (ring) => {
        const m = [0, 1, 2].map(
            (x) => ring.reduce((s, i) => s + mesh.p[i][x], 0) / ring.length
        );
        const n = [0, 0, 0];
        ring.forEach((v, i) => {
            const c = cross(
                sub(mesh.p[v], m),
                sub(mesh.p[ring[(i + 1) % ring.length]], m)
            );
            for (let x = 0; x < 3; x++) n[x] += c[x];
        });
        return n;
    };
    // Both rings must go round the same way.
    let other = b.map((_, j) => b[(start + j) % b.length]);
    if (dot(way(a), way(other)) < 0)
        other = [other[0], ...other.slice(1).reverse()];
    let [i, j] = [0, 0];
    while (i < a.length || j < other.length) {
        const [p, q] = [a[i % a.length], other[j % other.length]];
        const [r, s] = [a[(i + 1) % a.length], other[(j + 1) % other.length]];
        if (j >= other.length || (i < a.length && far(r, q) <= far(p, s))) {
            mesh.tri(p, r, q, part);
            i++;
        } else {
            mesh.tri(p, s, q, part);
            j++;
        }
    }
}

/** Joins two open rows of a mesh that have different numbers of places. */
export function sew(mesh, a, b, part = null) {
    const far = (i, j) => length(sub(mesh.p[i], mesh.p[j]));
    let [i, j] = [0, 0];
    while (i < a.length - 1 || j < b.length - 1) {
        const [p, q] = [a[i], b[j]];
        if (
            j >= b.length - 1 ||
            (i < a.length - 1 && far(a[i + 1], q) <= far(p, b[j + 1]))
        )
            mesh.tri(p, a[++i], q, part);
        else mesh.tri(p, b[++j], q, part);
    }
}
