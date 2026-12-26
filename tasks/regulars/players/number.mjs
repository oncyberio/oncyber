// A number on the left leg of the trousers, just above the hem. Its digits
// are strips of cloth in the colour of the logo, so they change with it.
import { add, cross, dot, mix, sub, unit } from "./maths.mjs";

/** The way a pen goes for each digit, across and up, from 0 to 1. */
const STROKES = {
    0: [
        [
            [0, 0.2],
            [0, 0.8],
            [0.25, 1],
            [0.75, 1],
            [1, 0.8],
            [1, 0.2],
            [0.75, 0],
            [0.25, 0],
            [0, 0.2],
        ],
    ],
    1: [
        [
            [0.12, 0.74],
            [0.56, 1],
            [0.56, 0],
        ],
        [
            [0.1, 0],
            [1, 0],
        ],
    ],
    2: [
        [
            [0, 0.72],
            [0.06, 0.88],
            [0.28, 1],
            [0.72, 1],
            [0.96, 0.86],
            [0.98, 0.66],
            [0.08, 0.06],
        ],
        [
            [0, 0],
            [1, 0],
        ],
    ],
    3: [
        [
            [0.02, 0.82],
            [0.28, 1],
            [0.72, 1],
            [0.96, 0.86],
            [0.96, 0.66],
            [0.7, 0.53],
            [0.36, 0.53],
        ],
        [
            [0.7, 0.53],
            [1, 0.36],
            [1, 0.16],
            [0.72, 0],
            [0.26, 0],
            [0, 0.18],
        ],
    ],
    4: [
        [
            [0.76, 0],
            [0.76, 1],
        ],
        [
            [0.72, 1],
            [0, 0.3],
        ],
        [
            [0, 0.27],
            [1, 0.27],
        ],
    ],
};

/**
 * Two digits, one on each side of an edge of the leg: each lies flat on one
 * face of it. `on` gives places of that leg by the angle round it (see
 * `buildTrousers`). The digits are this `high`, start this far (`low`) above
 * the hem, are this `wide` for their height, and can `lean`.
 */
export function buildNumber(
    mesh,
    { on, faces, hem },
    {
        text,
        high: HIGH = 0.041,
        low: LOW = 0.0405,
        wide: broad = 0.55,
        lean = 0,
    }
) {
    const [WIDE, THICK] = [HIGH * broad, HIGH * 0.1025];
    const GAP = HIGH * 0.1415;
    const start = mesh.tris.length;
    [...text].forEach((digit, i) => {
        // The face it lies on, and the ways right and up on it as it is seen.
        const [a, b] = faces[i];
        const y = hem + LOW;
        const from = on(a, y);
        const right = unit(sub(on(b, y).p, from.p));
        const up = unit(sub(on(a, y + 0.02).p, from.p));
        let out = unit(cross(right, up));
        if (dot(out, from.n) < 0) out = out.map((v) => -v);
        const wide = Math.hypot(...sub(on(b, y).p, from.p));
        /** On the paper of the digit: across from its middle, and up. */
        const place = ([u, v]) => {
            // The first digit ends near the edge, the second starts there.
            const middle = i ? WIDE * 0.5 + GAP : wide - WIDE * 0.5 - GAP;
            const across = middle + u + lean * (v - HIGH / 2);
            const at = on(mix(a, b, across / wide), y + v);
            return mesh.vertex(add(at.p, out, 0.0012), out, at.bones, {
                dye: "mark",
                light: () => 0.9 + 0.08 * (v / HIGH),
                deep: 0.2,
            });
        };
        for (const stroke of STROKES[digit]) {
            const line = stroke.map(([u, v]) => [(u - 0.5) * WIDE, v * HIGH]);
            const sides = line.map((p, k) => {
                const before = line[Math.max(0, k - 1)];
                const after = line[Math.min(line.length - 1, k + 1)];
                const way = (q, r) => {
                    const d = [r[0] - q[0], r[1] - q[1]];
                    const l = Math.hypot(...d) || 1;
                    return [d[0] / l, d[1] / l];
                };
                const [one, two] = [
                    way(k ? before : p, k ? p : after),
                    way(k < line.length - 1 ? p : before, after),
                ];
                const n = [-one[1] - two[1], one[0] + two[0]];
                const l = Math.hypot(...n) || 1;
                const cos = Math.max(0.5, (-one[1] * n[0] + one[0] * n[1]) / l);
                const off = THICK / l / cos;
                // The ends reach a little further than the way of the pen.
                const end =
                    k === 0
                        ? one.map((x) => -x * THICK)
                        : k === line.length - 1
                        ? two.map((x) => x * THICK)
                        : [0, 0];
                return [1, -1].map((s) => [
                    p[0] + n[0] * off * s + end[0],
                    p[1] + n[1] * off * s + end[1],
                ]);
            });
            mesh.strip(
                sides.map(([p]) => place(p)),
                sides.map(([, q]) => place(q))
            );
        }
    });
    mesh.face(start);
}
