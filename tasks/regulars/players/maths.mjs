// Small shared maths for the player avatars: curves, vectors, soft shapes.

export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};
export const add = (a, b, t = 1) =>
    a.length === 3
        ? [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t]
        : a.map((v, i) => v + b[i] * t);
export const sub = (a, b) =>
    a.length === 3
        ? [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
        : a.map((v, i) => v - b[i]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];
export const length = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
export const unit = (v) => {
    const l = length(v) || 1;
    return v.map((x) => x / l);
};
export const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/**
 * A curve through [x, value] pairs that never swings past them (monotone
 * cubic), so a few numbers draw a clean outline.
 */
export function curve(points) {
    const x = points.map((p) => p[0]);
    const y = points.map((p) => p[1]);
    const n = x.length;
    const d = [];
    for (let i = 0; i < n - 1; i++)
        d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
    const m = y.map((_, i) => {
        if (i === 0) return d[0];
        if (i === n - 1) return d[n - 2];
        if (d[i - 1] * d[i] <= 0) return 0;
        const [a, b] = [x[i] - x[i - 1], x[i + 1] - x[i]];
        return (3 * (a + b)) / ((2 * b + a) / d[i - 1] + (b + 2 * a) / d[i]);
    });
    return (at) => {
        if (at <= x[0]) return y[0];
        if (at >= x[n - 1]) return y[n - 1];
        let i = 0;
        while (at > x[i + 1]) i++;
        const h = x[i + 1] - x[i];
        const t = (at - x[i]) / h;
        const [t2, t3] = [t * t, t * t * t];
        return (
            (2 * t3 - 3 * t2 + 1) * y[i] +
            (t3 - 2 * t2 + t) * h * m[i] +
            (3 * t2 - 2 * t3) * y[i + 1] +
            (t3 - t2) * h * m[i + 1]
        );
    };
}

/** A path through points in space or on a sheet, walked at an even pace. */
export function path(points, closed = false) {
    const n = points.length;
    const at = (i) =>
        closed ? points[(i + n) % n] : points[Math.min(n - 1, Math.max(0, i))];
    const fine = [];
    for (let i = 0; i < (closed ? n : n - 1); i++)
        for (let k = 0; k < 16; k++) {
            const t = k / 16;
            const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
            fine.push(
                b.map(
                    (_, m) =>
                        0.5 *
                        (2 * b[m] +
                            (c[m] - a[m]) * t +
                            (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t +
                            (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t)
                )
            );
        }
    fine.push(closed ? fine[0] : points[n - 1]);
    const far = [0];
    for (let i = 1; i < fine.length; i++)
        far.push(far[i - 1] + length(sub(fine[i], fine[i - 1])));
    const total = far[far.length - 1];
    const walk = (t) => {
        const want = clamp(t) * total;
        let i = 1;
        while (i < far.length - 1 && far[i] < want) i++;
        return lerp(
            fine[i - 1],
            fine[i],
            clamp((want - far[i - 1]) / (far[i] - far[i - 1] || 1))
        );
    };
    return walk;
}

/**
 * `count` places round a closed path, closer together where it bends: `much`
 * is how long a turn of one radian counts.
 */
export function bends(walk, count, much) {
    const many = 400;
    const p = Array.from({ length: many + 1 }, (_, i) => walk(i / many));
    const far = [0];
    for (let i = 1; i <= many; i++) {
        const [a, b, c] = [p[i - 1], p[i], p[(i + 1) % many]];
        const [u, v] = [sub(b, a), sub(c, b)];
        const turn = Math.abs(
            Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])
        );
        far.push(far[i - 1] + Math.hypot(...u) + much * turn);
    }
    return Array.from({ length: count }, (_, k) => {
        const want = (k / count) * far[many];
        return p[far.findIndex((d) => d >= want)];
    });
}

/** How far a point is from a line of points, and how far along it is. */
export function toLine(p, line) {
    let best = Infinity;
    let along = 0;
    for (let i = 0; i < line.length - 1; i++) {
        const [a, b] = [line[i], line[i + 1]];
        let ab = 0;
        let ap = 0;
        for (let k = 0; k < p.length; k++) {
            ab += (b[k] - a[k]) ** 2;
            ap += (p[k] - a[k]) * (b[k] - a[k]);
        }
        const t = clamp(ap / (ab || 1));
        let d = 0;
        for (let k = 0; k < p.length; k++)
            d += (p[k] - a[k] - (b[k] - a[k]) * t) ** 2;
        if (d < best) {
            best = d;
            along = (i + t) / (line.length - 1);
        }
    }
    return [Math.sqrt(best), along];
}

// Soft shapes: how far a point is outside of something, and what several of
// them look like melted together.

export const ball = (p, c, r) => {
    const q = [0, 1, 2].map((i) => (p[i] - c[i]) / r[i]);
    const k0 = length(q);
    const k1 = length(q.map((v, i) => v / r[i]));
    return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
};
export const limb = (p, a, b, ra, rb) => {
    const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [u, v, w] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const t = clamp((u * x + v * y + w * z) / (x * x + y * y + z * z));
    const [i, j, k] = [u - x * t, v - y * t, w - z * t];
    return Math.sqrt(i * i + j * j + k * k) - mix(ra, rb, t);
};
export const melt = (k, ...d) =>
    d.reduce((a, b) => {
        const h = Math.max(k - Math.abs(a - b), 0) / k;
        return Math.min(a, b) - (h * h * k) / 4;
    });
export const slope = (shape, p, e = 1e-4) =>
    unit(
        [0, 1, 2].map((i) => {
            const [a, b] = [p.slice(), p.slice()];
            a[i] += e;
            b[i] -= e;
            return shape(a) - shape(b);
        })
    );
/** Brings a point onto the surface of a shape. */
export function onto(shape, p, steps = 12) {
    let q = p.slice();
    for (let i = 0; i < steps; i++) q = add(q, slope(shape, q), -shape(q));
    return q;
}

/** The same pseudo-random numbers every time. */
export function dice(seed = 1) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
