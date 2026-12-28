// A snake on two legs: how its head, its neck, its eyes, its tongue and its
// tail are built and laid out on the sheet. What one of them looks like, its
// shape, its colours and its measures, is in a file of its own: reed.mjs,
// onyx.mjs. On the head, `t` is how far down from its top a place is, and z
// how far behind the middle of the neck; all in units of the avatar files.
import { studio } from "./bake.mjs";
import { goesWith } from "./figure.mjs";
import { cutOf, fewer, sew, skinOf, zip } from "./sculpt.mjs";
import {
    add,
    bends,
    clamp,
    cross,
    curve,
    dot,
    length,
    mix,
    path,
    slope,
    smooth,
    sub,
    toLine,
    unit,
} from "./maths.mjs";

/**
 * A skull: half its width, its top line and its under line from the snout to
 * the crown, round at both ends. It is `full` at the jaw and at the crown: 2
 * is an ellipse, less is boxier.
 */
export const skullOf =
    ({ wide, high, low, front, rear, full: [jaw, crown] }) =>
    ([x, t, z]) => {
        const w = wide(z);
        const [a, b] = [high(z), low(z)];
        const h = (b - a) / 2;
        const u = Math.abs(x) / w;
        const v = (t - (a + b) / 2) / h;
        const end =
            z < front.z
                ? (front.z - z) / front.reach
                : z > rear.z
                ? (z - rear.z) / rear.reach
                : 0;
        const full = mix(jaw, crown, smooth(0.5, -0.5, v));
        const round = (u ** full + Math.abs(v) ** full) ** (2 / full);
        return (Math.sqrt(round + end * end) - 1) * Math.min(w, h);
    };
/** Moves a place onto the skin of a shape. */
export const settle = (shape, p) => {
    let q = p;
    for (let i = 0; i < 16; i++) q = add(q, slope(shape, q), -shape(q));
    return q;
};
export const within = ([x, y], list) => {
    let inside = false;
    for (let i = 0, j = list.length - 1; i < list.length; j = i++) {
        const [a, b] = [list[i], list[j]];
        if (
            a[1] > y !== b[1] > y &&
            x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
        )
            inside = !inside;
    }
    return inside;
};

// Half the head is painted, for both sides. Rows go from the snout along the
// head, turn down round the throat, and end in the collar; columns go round
// it, from the middle of the top to the middle of the underside. The tip of
// the nose, seen aslant from ahead, and the eyes lie under the trousers.
const HEAD = { x: 707, y: 4, width: 312, height: 474 };
const NOSE = { x: 106, y: 839, width: 300, height: 54, z: -0.306 };
const EYES = { x: 420, y: 839, width: 274, height: 54 };

export function snake({ look, shape, lay, eye, paintOf, split, tail }) {
    /** Everything above the collar, and the neck alone, in [x, t, z]. */
    const { above, throat, middle: MIDDLE } = shape;
    const { start: START, bend: BEND, jaw: JAW, root: ROOT } = lay;
    /** The neck for the body to grow out of, on a head with its top there. */
    const neckOf = (top) => {
        const around = ([x, y, z]) => throat([x, top - y, z]);
        return { shape: around, ends: top - ROOT };
    };

    // ------------------------------------------ where it is on the sheet

    /** How long the outline is from the bend on, by how far it has turned. */
    const TURNED = (() => {
        const at = (turn) => {
            const way = [0, -Math.cos(turn), Math.sin(turn)];
            let far = 0.6;
            for (let i = 0; i < 60; i++)
                far -= 0.8 * above(add([0, BEND.t, BEND.z], way, far));
            return add([0, BEND.t, BEND.z], way, far);
        };
        const list = [[0, 0]];
        let last = at(0);
        for (let i = 1; i <= 60; i++) {
            const turn = (i / 60) * (Math.PI / 2);
            const next = at(turn);
            list.push([turn, list[i - 1][1] + length(sub(next, last))]);
            last = next;
        }
        return curve(list);
    })();
    const ROWS = {
        nose: 0.025,
        face: BEND.z - START,
        crown: TURNED(Math.PI / 2),
        neck: 0.1,
    };
    const TOTAL = ROWS.nose + ROWS.face + ROWS.crown + ROWS.neck;
    /** How far along the head a place is, and how far round it. */
    const along = ([x, t, z]) => {
        const wide = Math.abs(x);
        if (t > BEND.t) {
            const far = (t - BEND.t) / (lay.collar - BEND.t);
            return [TOTAL - ROWS.neck * (1 - far), Math.atan2(wide, z)];
        }
        if (z > BEND.z) {
            const turn = Math.atan2(z - BEND.z, BEND.t - t);
            const far = Math.hypot(z - BEND.z, BEND.t - t);
            const middle = mix(...lay.heart, smooth(0, Math.PI / 2, turn));
            return [
                ROWS.nose + ROWS.face + TURNED(turn),
                Math.atan2(wide, far - middle),
            ];
        }
        const high = mix(...lay.core, clamp((z - START) / ROWS.face)) - t;
        return [ROWS.nose + z - START, Math.atan2(wide, high)];
    };
    const texel = (p) => {
        const [row, round] = along(p);
        return [
            HEAD.x + (round / Math.PI) * HEAD.width,
            HEAD.y + (row / TOTAL) * HEAD.height,
        ];
    };
    const noseTexel = ([x, t, z]) => [
        NOSE.x + ((t - lay.nose.t) / lay.nose.size[0]) * NOSE.width,
        NOSE.y +
            ((Math.abs(x) + z - lay.nose.edge) / lay.nose.size[1]) *
                NOSE.height,
    ];
    // An eye lies along its patch, turned by `lean` and moved to its middle.
    const [LEAN, TILT] = [Math.cos(eye.lean), Math.sin(eye.lean)];
    const eyeTexel = ([a, b]) => {
        const u = a * LEAN + b * TILT - eye.middle[0];
        const v = b * LEAN - a * TILT - eye.middle[1];
        return [
            EYES.x + (u / eye.size[0] + 0.5) * EYES.width,
            EYES.y + (0.5 - v / eye.size[1]) * EYES.height,
        ];
    };

    // ---------------------------------------------------------- eyes

    // An eye is measured as it is seen from ahead and `turn` to its side: its
    // outline goes right and up from its middle.
    const ACROSS = [-Math.cos(eye.turn), 0, Math.sin(eye.turn)];
    const OUT = [-Math.sin(eye.turn), 0, -Math.cos(eye.turn)];
    const eyeWay = path(eye.outline, true);
    const EYE_LINE = Array.from({ length: 121 }, (_, i) => eyeWay(i / 120));
    const EYE_AT = add(eye.at, OUT, 0.06);
    /** A place of the eye in the picture, `by` off the skin, and its way out. */
    const inEye = ([a, b], by = 0) => {
        let [u, v] = [a, b];
        let q = null;
        let face = null;
        // Off the skin a place would look moved: look for the one under it.
        for (let turn = 0; turn < 5; turn++) {
            let p = add(add(EYE_AT, ACROSS, u), [0, -1, 0], v);
            p = add(p, OUT, 0.05);
            for (let i = 0; i < 60; i++) {
                const d = eye.on(p);
                if (Math.abs(d) < 1e-6) break;
                p = add(p, OUT, -d * 0.8);
            }
            face = slope(eye.on, p, 4e-3);
            q = add(p, face, by);
            const at = sub(q, EYE_AT);
            u += a - dot(at, ACROSS);
            v += b + at[1];
        }
        return [q, face];
    };
    /** How far outside the outline of an eye a place on the head is. */
    const eyeGap = (p) => {
        const q = sub([-Math.abs(p[0]), p[1], p[2]], EYE_AT);
        const at = [dot(q, ACROSS), -q[1]];
        const gap = toLine(at, EYE_LINE)[0] * (within(at, EYE_LINE) ? -1 : 1);
        // Further back, it is the way round the head that counts.
        const back = eye.back - dot(q, OUT);
        return back > 0 ? Math.hypot(Math.max(gap, 0), back) : gap;
    };
    /** Under the glass of an eye nothing is seen. */
    const hidden = (p) => eyeGap(p) < -0.008 && Math.abs(eye.on(p)) < 0.004;
    const paintEye = (top) => {
        const paint = ({ x, y, p, n, dye }) => {
            const [u, v] = [
                ((x + 0.5 - EYES.x) / EYES.width - 0.5) * eye.size[0],
                (0.5 - (y + 0.5 - EYES.y) / EYES.height) * eye.size[1],
            ].map((w, i) => w + eye.middle[i]);
            const [a, b] = [u * LEAN - v * TILT, v * LEAN + u * TILT];
            const deep =
                toLine([a, b], EYE_LINE)[0] *
                (within([a, b], EYE_LINE) ? 1 : -1);
            const at = [Math.abs(p[0]), top - p[1], p[2]];
            return eye.paint({ a, b, deep, p: at, n, dye });
        };
        paint.fine = eye.fine;
        return paint;
    };

    function buildEyes(mesh, place) {
        const ring = bends(eyeWay, 20, 0.09);
        const inward = (by) =>
            ring.map(([a, b]) => {
                const l = Math.hypot(a, b);
                return [a - (a / l) * by, b - (b / l) * by];
            });
        for (const side of [-1, 1]) {
            const start = mesh.tris.length;
            const put = (q, by) =>
                place(...inEye(q, by), side, { at: eyeTexel(q) });
            const under = (q) => {
                const [p, face] = inEye(q);
                return place(add(p, face, -0.008), face, side, {
                    at: eyeTexel(q),
                });
            };
            const rows = [
                ring.map(under),
                inward(eye.rise[0][0]).map((q) => put(q, eye.rise[0][1])),
                inward(eye.rise[1][0]).map((q) => put(q, eye.rise[1][1])),
                inward(eye.rise[2][0])
                    .filter((_, i) => i % 2)
                    .map((q) => put(q, eye.rise[2][1])),
            ];
            mesh.strip(rows[0], rows[1], { closed: true, part: "eye" });
            mesh.strip(rows[1], rows[2], { closed: true, part: "eye" });
            zip(mesh, rows[2], rows[3], "eye");
            mesh.fan(put([0, 0], eye.rise[3]), rows[3], { part: "eye" });
            mesh.face(start);
        }
    }

    // -------------------------------------------------------- tongue

    function buildTongue(mesh, place) {
        const start = mesh.tris.length;
        const ring = ([q, wide, thick], way) => {
            const p = add(q, split.at);
            const w = unit(way);
            const n = unit(cross(w, [1, 0, 0]));
            return [
                [1, 0],
                [0, 1],
                [-1, 0],
                [0, -1],
            ].map(([a, b]) => {
                const face = add([a, 0, 0], n, b);
                const at = add(
                    add(p, [1, 0, 0], a * wide * split.wide),
                    n,
                    b * thick
                );
                return place(at, face, 1, {
                    dye: "leaf2",
                    light: () => (b ? (face[2] < 0 ? 1.12 : 0.62) : 0.86),
                    deep: 0,
                });
            });
        };
        const stem = [
            [[0, 0.2645, -0.322], 0.0085, 0.0034],
            [[0, 0.2745, -0.35], 0.0085, 0.0034],
            [[0, 0.3017, -0.3725], 0.0092, 0.0032],
        ];
        const rings = stem.map((row, i) => {
            const [a, b] = [
                stem[Math.max(0, i - 1)][0],
                stem[Math.min(2, i + 1)][0],
            ];
            return ring(row, sub(b, a));
        });
        rings.reduce((a, b) => (mesh.strip(a, b, { closed: true }), b));
        for (const side of [-1, 1]) {
            const root = [[side * 0.0046, 0.2985, -0.37], 0.0046, 0.0032];
            const knee = [[side * 0.0095, 0.3185, -0.384], 0.0036, 0.0026];
            const tip = [side * 0.0165, 0.334, -0.3985];
            const [a, b] = [
                ring(root, sub(knee[0], root[0])),
                ring(knee, sub(tip, root[0])),
            ];
            mesh.strip(a, b, { closed: true });
            const end = place(add(tip, split.at), sub(tip, knee[0]), 1, {
                dye: "leaf2",
                light: () => 0.95,
                deep: 0,
            });
            mesh.fan(end, b);
        }
        mesh.face(start);
    }

    // ---------------------------------------------------------- head

    function buildHead(mesh, { top }) {
        /** From the head's own measures to the mesh; `side` 1 is as it is. */
        const place = ([x, t, z], [a, b, c], side, paint) => {
            const p = [x * side, top - t, z];
            // The jaw and the tongue keep still under the head.
            const head = Math.max(
                smooth(JAW + 0.055, JAW - 0.095, t),
                smooth(-0.06, -0.12, z)
            );
            const neck = smooth(1.84, 1.9, p[1]);
            return mesh.vertex(
                p,
                [a * side, -b, c],
                goesWith(
                    ["head", head],
                    ["neck", (1 - head) * neck],
                    ["upperChest", (1 - head) * (1 - neck)]
                ),
                paint
            );
        };
        const shape = ([x, y, z]) => above([x, top - y, z]);
        const skin = fewer(
            skinOf(
                shape,
                [0, top - JAW, -0.38],
                [0.2, top + 0.012, 0.235],
                0.0068
            ),
            look.half,
            {
                reach: ([x, y, z]) =>
                    y < top - JAW + 0.065
                        ? 0.04
                        : z < -0.27
                        ? 0.036
                        : x < 0.03
                        ? 0.05
                        : 0.075,
                along: ([, y]) => (y < top - JAW + 1e-6 ? 0.027 : 0.05),
                matters: ([x, y, z]) => {
                    const p = [x, top - y, z];
                    if (eyeGap(p) < -0.014) return 0.05;
                    return z < -0.235 ? 5 : x < 0.03 ? 2.6 : 1;
                },
            }
        );
        const local = skin.p.map(([x, y, z]) => [x, top - y, z]);
        const away = local.map((p) => slope(above, p, 2e-4));
        for (const side of [1, -1]) {
            const seen = { head: new Map(), nose: new Map() };
            const corner = (v, part) => {
                const own = seen[part];
                if (!own.has(v))
                    own.set(
                        v,
                        place(local[v], away[v], side, {
                            at: (part === "nose" ? noseTexel : texel)(local[v]),
                        })
                    );
                return own.get(v);
            };
            for (const t of skin.tris) {
                if (t.every((v) => hidden(local[v]))) continue;
                const middle = t.reduce((sum, v) => sum + local[v][2] / 3, 0);
                const part = middle < NOSE.z ? "nose" : "head";
                const [a, b, c] = t.map((v) => corner(v, part));
                if (side > 0) mesh.tri(a, b, c, part);
                else mesh.tri(a, c, b, part);
            }
        }
        buildEyes(mesh, place);
        buildTongue(mesh, place);

        /** Rings from the jaw down to the `rim` of the body, half of one each. */
        const neck = (rim) => {
            const COUNT = 6;
            const start = mesh.tris.length;
            const jaw = cutOf(skin, 1, top - JAW).map((v) => local[v]);
            const root = rim.map(([x, y, z]) => [x, top - y, z]);
            const row = (t) =>
                Array.from({ length: COUNT + 1 }, (_, k) => {
                    const a = (k / COUNT) * Math.PI;
                    const way = [Math.sin(a), 0, -Math.cos(a)];
                    let p = [0, t, MIDDLE(t)];
                    for (let i = 0; i < 40; i++)
                        p = add(p, way, -above(p) * 0.9);
                    return k % COUNT ? p : [0, p[1], p[2]];
                });
            const order = (list) => {
                const mid =
                    list.reduce((sum, [, , z]) => sum + z, 0) / list.length;
                const turn = ([x, , z]) => Math.atan2(x, mid - z);
                return list.sort((p, q) => turn(p) - turn(q));
            };
            const rows = [
                order(jaw),
                row(JAW + 0.025),
                row(JAW + 0.06),
                order(root),
            ];
            for (const side of [1, -1])
                rows.map((list) =>
                    list.map((p) =>
                        place(p, slope(above, p, 2e-4), side, { at: texel(p) })
                    )
                ).reduce((a, b) => (sew(mesh, a, b, "head"), b));
            mesh.face(start);
        };
        const skinned = ({ p, open, dye }) => {
            const q = [Math.abs(p[0]), p[1], p[2]];
            const t = top - q[1];
            return paint(
                [q[0], t, q[2]],
                slope(shape, q, 2e-4),
                mix(open, 0.9, smooth(JAW - 0.035, JAW + 0.065, t)),
                dye,
                q[1]
            );
        };
        skinned.fine = true;
        return {
            neck,
            painters: { head: skinned, nose: skinned, eye: paintEye(top) },
        };
    }

    const paint = paintOf({ above, eyeGap });
    /** The skin of the chest and the shoulders. */
    const colourOf = (top) => {
        const colour = ({ p, n, open, limb: arm = 0, dye }) =>
            paint([p[0], top - p[1], p[2]], n, open, dye, p[1], arm);
        colour.fine = true;
        return colour;
    };

    // ---------------------------------------------------------- tail

    const { way: TAIL, thick: TAIL_THICK } = tail;
    function buildTail(mesh) {
        const AROUND = 6;
        const start = mesh.tris.length;
        const light = studio({
            base: 0.66,
            key: 0.1,
            edge: 0.05,
            up: 0.42,
            down: 0.2,
            sharp: 2,
        });
        const rings = tail.rows.map((t) => {
            const p = TAIL(t);
            const w = unit(
                sub(TAIL(Math.min(1, t + 0.02)), TAIL(Math.max(0, t - 0.02)))
            );
            const u = unit(cross(w, [0, 0, 1]));
            const v = cross(w, u);
            const r = TAIL_THICK(t);
            return Array.from({ length: AROUND }, (_, k) => {
                const a = ((k + 0.5) / AROUND) * Math.PI * 2;
                const n = add(
                    u.map((x) => x * Math.cos(a)),
                    v,
                    Math.sin(a)
                );
                return mesh.vertex(add(p, n, r), n, "hips", {
                    dye: "skin",
                    light: (face) =>
                        light(face) * mix(0.6, 1, smooth(0.1, 0.4, t)),
                    deep: 0.5,
                });
            });
        });
        rings.reduce((a, b) => (mesh.strip(a, b, { closed: true }), b));
        const tip = TAIL(1);
        mesh.fan(
            mesh.vertex(tip, sub(tip, TAIL(0.96)), "hips", {
                dye: "skin",
                light,
                deep: 0.2,
            }),
            rings[rings.length - 1]
        );
        mesh.face(start);
    }

    return { look, colourOf, neckOf, buildHead, buildTail };
}
