// A full beard, grown out of the face under a line that is drawn on it.
import { cover, furOf, pairs, seen } from "./fur.mjs";
import { AHEAD, SKULL, onFace, onSkull, skull, texel } from "./head.mjs";
import { add, clamp, curve, lerp, melt, mix, path, smooth } from "./maths.mjs";

/** Two shapes, only where both are, with a round edge of size `k`. */
const both = (k, ...d) => -melt(k, ...d.map((v) => -v));

/**
 * `outline` is what is seen of it from ahead, as [x, t] places from the ear
 * down to the middle, with a fold at the ones that say so; `edge` is its line
 * on the face, `rear` how far behind it goes on the skull by height, `front`
 * and `back` how far it comes ahead and behind under it, `full` how square it
 * is seen from above.
 */
export function beardOf({
    outline,
    edge,
    rear,
    front,
    back,
    full,
    reach,
    ...look
}) {
    const line = curve(edge);
    const wide = curve(outline.map(([x, t]) => [t, x]));
    const tip = outline[outline.length - 1][1];
    /** How far inside its edge a place on the skull is. */
    const inside = ([x, t, z]) => Math.min(t - line(Math.abs(x)), rear(t) - z);
    const slice = (t) => {
        const at = Math.min(t, tip - 0.001);
        const [a, b] = [front(at), back(at)];
        return { w: Math.max(wide(at), 0.02), m: (a + b) / 2, d: (b - a) / 2 };
    };
    const plain = ([x, t, z]) => {
        const { w, m, d } = slice(t);
        const [u, v] = [Math.abs(x) / w, Math.abs(z - m) / d];
        const out =
            ((u ** full + v ** full) ** (1 / full) - 1) * Math.min(w, d);
        // Rounded where it ends below.
        return both(0.03, out, (t - tip) * 0.8);
    };
    // It grows out of the face: thin at its edge, which lies just under the
    // line that is painted there, and thicker further in.
    const LAP = 0.004;
    const shape = (p) => {
        const far = inside(p) - LAP;
        const deep = Math.max(far, 0);
        const grown = skull(p) - 0.0055 - (0.45 + 14 * deep) * deep;
        return both(0.012, plain(p), grown, -far * 0.9);
    };

    // Its lines on the skull, ahead and behind, from the ear to the middle.
    const face = path(
        edge
            .filter(([x]) => x < SKULL)
            .reverse()
            .map(([x, t]) => onFace(x, t + LAP))
    );
    const under = [0.262, 0.29, 0.32, 0.36, 0.39, 0.415].map((t) => {
        const z = rear(t);
        return [
            Math.sqrt(
                Math.max(0, SKULL ** 2 - (t - SKULL) ** 2 - (z - AHEAD) ** 2)
            ),
            t,
            z,
        ];
    });
    const throat = path([...under, onSkull([0, 1, rear(0.42) - 0.3])]);
    const sight = path(outline.map(([x, t]) => [x, t]));
    /** Its round end by the ear, just over the skin. */
    const top = (k) =>
        onSkull(
            add(lerp(face(0), throat(0), k), [
                0,
                -0.018 * Math.sin(k * Math.PI),
                0,
            ]),
            k % 1 ? -0.004 : 0.003
        );
    /** `count` places seen `far` out from a line on the skull. */
    const row = (count, from, far, k) =>
        Array.from({ length: count }, (_, i) => {
            if (!i) return top(k);
            const u = i / (count - 1);
            const p = (from < 0 ? face : throat)(u);
            if (!far) return onSkull(p, 0.003);
            const at = lerp(p, sight(u), far);
            if (i === count - 1) at[0] = 0;
            return seen(shape, at, from);
        });
    const rows = () => [
        row(11, -1, 0, 0),
        row(11, -1, 0.06, 0.1),
        row(10, -1, 0.2, 0.2),
        row(9, -1, 0.5, 0.3),
        row(10, -1, 0.87, 0.4),
        outline.map(([x, t], i) =>
            i
                ? [x, t, mix(0.012, slice(t).m, smooth(0.235, 0.31, t))]
                : top(0.5)
        ),
        row(9, 1, 0.86, 0.65),
        row(7, 1, 0.42, 0.8),
        row(6, 1, 0, 1),
    ];

    const at = (p) => {
        const { w, m, d } = slice(p[1]);
        const angle = Math.atan2(Math.abs(p[0]) / w, (m - p[2]) / d);
        // What lies inside its edge is laid out above it.
        const deep = Math.min(0, plain(p));
        const [from, to] = [0.2, tip + 0.012];
        return texel(
            "beard",
            angle / reach,
            (p[1] + deep * 0.6 - from) / (to - from)
        );
    };

    /** Folds run up into it from its outline, and get lost there. */
    const folds = outline.filter(([, , fold]) => fold);
    const fold = ([x, t, z]) => {
        let most = 0;
        for (const [a, b, deep] of folds) {
            const r = Math.hypot(a, b - 0.3);
            const [u, v] = [-a / r, (0.3 - b) / r];
            const [dx, dt] = [Math.abs(x) - a, t - b];
            const far = dx * u + dt * v;
            const off = Math.abs(dx * v - dt * u);
            const wide = mix(0.012, 0.03, clamp(far / 0.1));
            most = Math.max(
                most,
                deep * smooth(0.11, 0, far) * smooth(wide, 0, off)
            );
        }
        return most * smooth(0.06, 0, z - slice(t).m);
    };
    const fur = furOf("beard", look.fur);
    return {
        inside,
        soft: look.soft,
        fur,
        build(mesh, place) {
            const all = rows();
            const end = all.map((row) => row[0]);
            const lid = [onSkull(top(0.5), 0.006)];
            const sides = [...pairs(all), [end, lid]];
            cover(mesh, place, shape, sides, at, "beard");
        },
        painter: ({ p, dye, ...how }) =>
            dye("leaf", fur(how) * (1 - 0.3 * fold(p))),
    };
}

/** The line of a beard seen from ahead, from the middle out to the ear. */
export const LINE = [
    [0, 0.3256],
    [0.0195, 0.3263],
    [0.0404, 0.3293],
    [0.0629, 0.3346],
    [0.0853, 0.3383],
    [0.1078, 0.3398],
    [0.1302, 0.3368],
    [0.1519, 0.3286],
    [0.1722, 0.3159],
    [0.1886, 0.3009],
    [0.2006, 0.2859],
    [0.2096, 0.2725],
    [0.2156, 0.2545],
    [0.2192, 0.232],
    [0.224, 0.22],
];
