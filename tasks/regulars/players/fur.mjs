// Beards and hair: rows of places over a soft shape, with fur painted on it.
import { studio } from "./bake.mjs";
import { BANDS, STRIP } from "./head.mjs";
import { clamp, dice, mix, onto, slope, smooth } from "./maths.mjs";
import { sew } from "./sculpt.mjs";

const FUR = studio({
    base: 0.38,
    key: 0.2,
    edge: 0.8,
    up: 0.14,
    down: 0.2,
    sharp: 2.2,
});
/** Half the head is painted for both sides, so its light comes from both. */
export const even = (light, [x, y, z]) =>
    (light([x, y, z]) + light([-x, y, z])) / 2;

/**
 * Hair as it lies on a patch of the sheet: a great many short strokes, some
 * lighter, some darker. `long` and `thick` are their size in texels, `curl`
 * is how far one bends on its way.
 */
function strokes(width, height, { count, long, thick, curl }) {
    const FINE = 2;
    const [w, h] = [width * FINE, height * FINE];
    const sheet = new Float32Array(w * h);
    const roll = dice(5);
    for (let i = 0; i < count; i++) {
        let [x, y] = [roll() * w, roll() * h];
        // Mostly down, never quite.
        let way = Math.PI / 2 + (roll() - 0.5) * 2.6;
        const bend = ((roll() - 0.5) * 2 * curl) / (long * FINE);
        const much = (roll() < 0.62 ? 1 : -1) * mix(0.35, 1, roll());
        const size = long * FINE * mix(0.6, 1.3, roll());
        const r = thick * FINE;
        for (let far = 0; far < size; far += 0.7) {
            const end = Math.min(1, (size - far) / (size * 0.4));
            const reach = Math.ceil(r * 2);
            for (let dy = -reach; dy <= reach; dy++)
                for (let dx = -reach; dx <= reach; dx++) {
                    const [a, b] = [Math.round(x) + dx, Math.round(y) + dy];
                    if (a < 0 || b < 0 || a >= w || b >= h) continue;
                    const d = Math.hypot(a - x, b - y) / r;
                    const k = much * end * Math.exp(-d * d * 2);
                    const at = b * w + a;
                    if (Math.abs(k) > Math.abs(sheet[at]) || k * sheet[at] < 0)
                        sheet[at] = mix(sheet[at], k, 0.8);
                }
            x += Math.cos(way) * 0.7;
            y += Math.sin(way) * 0.7;
            way += bend * 0.7;
        }
    }
    // The two halves mirror each other: no lines where they meet.
    return (x, y) =>
        smooth(-1, 7, x) *
        sheet[
            clamp(Math.floor(y * FINE), 0, h - 1) * w +
                clamp(Math.floor(x * FINE), 0, w - 1)
        ];
}

/** How bright fur is at a texel, lit as the shape under it. */
export function furOf(band, look) {
    const { y: top, height } = BANDS[band];
    const lines = strokes(STRIP.width, height, look);
    return ({ n, open, x, y }) => {
        const k = lines(x - STRIP.x, (y - top + height * 4) % height);
        return (
            even(FUR, n) *
            mix(0.42, 1, open) *
            (1 + look.strong * k * (k > 0 ? 1.1 : 0.45))
        );
    };
}

/** What is seen of a shape at x and t, from ahead (-1) or behind (1). */
export function seen(shape, [x, t], from) {
    for (let z = 0.45 * from; z * from > -0.45; ) {
        const d = shape([x, t, z]);
        if (d < 1e-4) return [x, t, z];
        z -= from * Math.max(d * 0.4, 2e-4);
    }
    return onto(shape, [x, t, 0]);
}

/**
 * A skin over rows of places on a shape, from [row, row] pairs that are side
 * by side; the two can have different numbers of places. They are on one half
 * of the head, up to the middle, where their mirror image takes over.
 */
export function cover(mesh, place, shape, pairs, at, part) {
    for (const side of [1, -1]) {
        const start = mesh.tris.length;
        const own = new Map();
        const corner = (p) => {
            if (!own.has(p))
                own.set(
                    p,
                    place(p, slope(shape, p, 1e-3), side, { at: at(p) })
                );
            return own.get(p);
        };
        for (const [a, b] of pairs)
            sew(mesh, a.map(corner), b.map(corner), part);
        mesh.face(start);
    }
}
/** Rows that follow each other, as pairs. */
export const pairs = (rows) => rows.slice(1).map((row, i) => [rows[i], row]);
