// The alien's head, traced from Rayan's concept picture: a smooth lime
// skull, clean from the eyes up, and two black eyes that reach round to its
// sides. Everything on the face is measured in heads: across from the
// middle, and down from the crown (0) to the chin (1).
import { SKIN, studio } from "./bake.mjs";
import { DEEP_SKIN, LIMB } from "./body.mjs";
import { sew, zip } from "./sculpt.mjs";
import {
    add,
    clamp,
    cross,
    curve,
    mix,
    path,
    smooth,
    sub,
    unit,
} from "./maths.mjs";

const HEIGHT = 0.4375;
/** Half the width of the skull on the way down. */
const SKULL = curve([
    [0, 0],
    [0.0038, 0.0424],
    [0.0094, 0.0759],
    [0.0189, 0.1112],
    [0.0377, 0.1654],
    [0.0603, 0.2083],
    [0.0905, 0.2512],
    [0.1282, 0.2922],
    [0.1734, 0.3294],
    [0.2262, 0.3605],
    [0.2865, 0.3864],
    [0.3468, 0.401],
    [0.4072, 0.4072],
    [0.4675, 0.4043],
    [0.5278, 0.393],
    [0.5881, 0.3737],
    [0.6484, 0.3464],
    [0.7088, 0.3115],
    [0.7691, 0.2672],
    [0.8294, 0.2158],
    [0.8822, 0.1654],
    [0.9274, 0.1205],
    [0.96, 0.0835],
    [0.985, 0.047],
    [0.9965, 0.021],
    [1, 0],
]);
// The side view: the middle of a slice, and how far it goes ahead and
// behind for its width.
const MIDDLE = curve([
    [0, 0],
    [0.4, -0.018],
    [0.62, -0.05],
    [0.8, -0.1],
    [1, -0.17],
]);
const AHEAD = curve([
    [0, 0.96],
    [0.4, 0.9],
    [0.7, 0.84],
    [0.9, 0.86],
    [1, 0.95],
]);
const BEHIND = curve([
    [0, 1.02],
    [0.4, 1.06],
    [0.6, 0.98],
    [0.8, 0.86],
    [1, 0.95],
]);
const EYE = [
    [0.1992, 0.5539],
    [0.1822, 0.5664],
    [0.1681, 0.5777],
    [0.1559, 0.588],
    [0.1342, 0.6084],
    [0.113, 0.6316],
    [0.0901, 0.663],
    [0.0768, 0.6846],
    [0.0629, 0.7126],
    [0.0485, 0.75],
    [0.0411, 0.7957],
    [0.0653, 0.8225],
    [0.1111, 0.8156],
    [0.149, 0.8009],
    [0.1773, 0.787],
    [0.1992, 0.7731],
    [0.2309, 0.7501],
    [0.2543, 0.7287],
    [0.2756, 0.7071],
    [0.2982, 0.6805],
    [0.3248, 0.6408],
    [0.3405, 0.6116],
    [0.3573, 0.5717],
    [0.3684, 0.521],
    [0.3442, 0.4902],
    [0.2912, 0.5037],
    [0.2501, 0.5231],
];
const HEART = [0.1995, 0.663];
/** The two lights in an eye: across, down, how big. */
const DOTS = [
    [0.267, 0.6, 0.0315, 12],
    [0.314, 0.5535, 0.0172, 8],
];
const NOSTRIL = [[0.0315, 0.8567], [0.0135, 0.8775], 0.0046];
const MOUTH = [
    [-0.0405, 0.9345],
    [-0.0225, 0.9228],
    [0, 0.9168],
    [0.0225, 0.9228],
    [0.0405, 0.9345],
    [0.0205, 0.9352],
    [0, 0.9362],
    [-0.0205, 0.9352],
];

const SHEETS = {
    ahead: { x: 707, y: 4, width: 312, height: 300 },
    behind: { x: 707, y: 314, width: 312, height: 160 },
};
const LIGHT = studio({
    base: 0.8,
    key: 0.3,
    edge: 0.2,
    up: 0.1,
    down: 0.24,
    sharp: 2.6,
});

export const look = {
    id: "zenith",
    name: "Zenith",
    dyes: { skin: "c6d435", frame: "2c2b2f", glass: "3a393e" },
    /** Its eyes are this far below the top of its head. */
    eyes: 0.66 * HEIGHT,
};

/** Plain skin, softly lit; the neck gets darker where it meets the head. */
export const colourOf =
    (top) =>
    ({ p, n, open, limb = 0, dye }) => {
        const t = (top - p[1]) / HEIGHT;
        let near = 0;
        if (t < 1.06) {
            const w = Math.max(SKULL(clamp(t)), 0.02) * HEIGHT;
            const z = p[2] - 0.002 - MIDDLE(clamp(t)) * HEIGHT;
            const far =
                Math.hypot(p[0], z / (z < 0 ? AHEAD(t) : BEHIND(t))) - w;
            near = smooth(0.034, 0, far);
        }
        return dye(
            "skin",
            mix(SKIN(n), LIMB(n), limb) *
                mix(1, open, DEEP_SKIN) *
                (1 - 0.3 * near)
        );
    };

export function buildHead(mesh, { top }) {
    const slice = (t) => SKULL(t) * HEIGHT;
    /** The skull at an angle (0 ahead) and a height. */
    const skull = (angle, t) => {
        const w = slice(t);
        const c = Math.cos(angle);
        return [
            Math.sin(angle) * w,
            top - t * HEIGHT,
            0.002 + MIDDLE(t) * HEIGHT - c * w * (c > 0 ? AHEAD(t) : BEHIND(t)),
        ];
    };
    const outward = (angle, t) => {
        const u = clamp(t, 0.004, 0.996);
        const e = Math.min(0.006, u * 0.5, (1 - u) * 0.5);
        const a = skull(angle + 0.02, u);
        const b = skull(angle - 0.02, u);
        const c = skull(angle, u - e);
        const d = skull(angle, u + e);
        const n = unit(cross(sub(a, b), sub(c, d)));
        const heart = [0, top - 0.45 * HEIGHT, -0.01];
        return n[0] * a[0] +
            n[1] * (a[1] - heart[1]) +
            n[2] * (a[2] - heart[2]) <
            0
            ? n.map((v) => -v)
            : n;
    };
    /** A place on the face, `by` off the skin. */
    const face = (x, t, by = 0) => {
        const angle = Math.asin(
            clamp(x / Math.max(SKULL(t), 1e-5), -0.999, 0.999)
        );
        const n = outward(angle, t);
        return [add(skull(angle, t), n, by), n];
    };
    const bones = "head";

    // The skull, half ahead and half behind: two pieces of the sheet.
    const ROWS = [
        0.004, 0.019, 0.045, 0.082, 0.13, 0.186, 0.25, 0.32, 0.395, 0.47, 0.545,
        0.62, 0.695, 0.77, 0.84, 0.9, 0.945, 0.977, 0.996,
    ];
    for (const [half, sheet] of Object.entries(SHEETS)) {
        const ahead = half === "ahead";
        const columns = (i) => {
            const near = Math.min(i, ROWS.length - 1 - i);
            return Math.min(ahead ? 14 : 10, (ahead ? 6 : 4) + near * 2);
        };
        const from = mesh.tris.length;
        const texel = (f, t) => {
            const s = mix(Math.sin((f * Math.PI) / 2), f, 0.5);
            return [
                sheet.x + (0.5 + 0.5 * s) * sheet.width,
                sheet.y + t * sheet.height,
            ];
        };
        const at = (f, t) => {
            const angle = ahead
                ? (f * Math.PI) / 2
                : Math.PI - (f * Math.PI) / 2;
            return mesh.vertex(skull(angle, t), outward(angle, t), bones, {
                at: texel(f, t),
            });
        };
        let last = null;
        ROWS.forEach((t, i) => {
            const count = columns(i);
            const row = Array.from({ length: count + 1 }, (_, k) =>
                at((k / count) * 2 - 1, t)
            );
            if (last) sew(mesh, last, row, "head");
            else {
                const crown = at(0, 0);
                for (let k = 0; k < count; k++)
                    mesh.tri(crown, row[k], row[k + 1], "head");
            }
            last = row;
        });
        const chin = at(0, 1);
        for (let k = 0; k < last.length - 1; k++)
            mesh.tri(chin, last[k], last[k + 1], "head");
        mesh.face(from);
    }

    const walk = path(EYE, true);
    const COUNT = 25;
    // More places where the outline bends: its two corners stay round.
    const outline = (() => {
        const many = 400;
        const p = Array.from({ length: many + 1 }, (_, i) => walk(i / many));
        const far = [0];
        for (let i = 1; i <= many; i++) {
            const [a, b, c] = [p[i - 1], p[i], p[(i + 1) % many]];
            const [u, v] = [sub(b, a), sub(c, b)];
            const turn = Math.abs(
                Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])
            );
            far.push(far[i - 1] + Math.hypot(...u) + 0.11 * turn);
        }
        return Array.from({ length: COUNT }, (_, k) => {
            const want = (k / COUNT) * far[many];
            return p[far.findIndex((d) => d >= want)];
        });
    })();
    const shrunk = (by) =>
        outline.map((p, i) => {
            const a = outline[(i + COUNT - 1) % COUNT];
            const b = outline[(i + 1) % COUNT];
            const n = unit([b[1] - a[1], a[0] - b[0]]);
            const out =
                (p[0] - HEART[0]) * n[0] + (p[1] - HEART[1]) * n[1] < 0
                    ? -1
                    : 1;
            return add(p, n, -by * out);
        });
    /** How far out from the middle of the eye a place is, 0 to 1. */
    const reach = (x, t) => {
        const a = Math.atan2(t - HEART[1], x - HEART[0]);
        let best = 1;
        let close = Infinity;
        for (let i = 0; i <= 240; i++) {
            const [u, v] = walk(i / 240);
            const d = Math.abs(
                Math.atan2(
                    Math.sin(Math.atan2(v - HEART[1], u - HEART[0]) - a),
                    Math.cos(Math.atan2(v - HEART[1], u - HEART[0]) - a)
                )
            );
            if (d < close) {
                close = d;
                best = Math.hypot(u - HEART[0], v - HEART[1]);
            }
        }
        return Math.hypot(x - HEART[0], t - HEART[1]) / best;
    };
    const dome = (r) => 0.0035 + 0.0085 * (1 - r * r);
    for (const side of [1, -1]) {
        const from = mesh.tris.length;
        const lay = (points, by, dye, light) =>
            points.map(([x, t]) => {
                const [p, n] = face(x * side, t, by);
                return mesh.vertex(p, n, bones, {
                    dye,
                    light: () => light(x, t),
                    deep: 0,
                });
            });
        // The rim: up out of the skin and down to the glass.
        const lit = (x, t) => {
            const up = clamp((HEART[1] - t) * 4 + (x - HEART[0]) * 1.2, -1, 1);
            return up;
        };
        const wall = lay(
            shrunk(-0.0035),
            -0.0012,
            "frame",
            (x, t) => 0.34 + 0.24 * lit(x, t)
        );
        const crest = lay(
            shrunk(0.005),
            0.005,
            "frame",
            (x, t) => 0.62 + 0.66 * lit(x, t)
        );
        const bed = lay(shrunk(0.0118), 0.0034, "frame", () => 0.1);
        mesh.strip(wall, crest, { closed: true });
        mesh.strip(crest, bed, { closed: true });
        // The glass: black, with a soft window of light in its outer corner.
        const shine = (x, t) => {
            const corner = smooth(
                0.2,
                0.02,
                Math.hypot(x - 0.352, (t - 0.515) * 0.9)
            );
            const low = smooth(0.16, 0.0, Math.hypot(x - 0.2, t - 0.79)) * 0.16;
            return 0.03 + 0.85 * corner ** 1.4 + low;
        };
        const glass = [0.0118, 0.045]
            .map((by, i) => [shrunk(by), i ? 0.8 : 1])
            .map(([points, r]) =>
                lay(points, dome(r) + (r === 1 ? 0.0003 : 0), "glass", shine)
            );
        mesh.strip(glass[0], glass[1], { closed: true });
        const inner = shrunk(0.045)
            .filter((_, i) => i % 2 === 0)
            .map(([x, t]) => [mix(HEART[0], x, 0.42), mix(HEART[1], t, 0.42)]);
        const core = lay(inner, dome(0.35), "glass", shine);
        zip(mesh, glass[1], core);
        const [c] = lay([HEART], dome(0), "glass", shine);
        mesh.fan(c, core);
        for (const [x, t, r, count] of DOTS) {
            const ring = Array.from({ length: count }, (_, k) => {
                const a = (k / count) * Math.PI * 2;
                return [x + Math.sin(a) * r, t - Math.cos(a) * r];
            });
            const disc = ring.map(([u, v], k) => {
                const [p, n] = face(u * side, v, dome(reach(u, v)) + 0.0012);
                const a = (k / count) * Math.PI * 2;
                return mesh.vertex(p, n, bones, {
                    dye: "skin",
                    light: () => 0.92 + 0.16 * Math.cos(a - 0.5),
                    deep: 0,
                });
            });
            const [p, n] = face(x * side, t, dome(reach(x, t)) + 0.0055);
            const middle = mesh.vertex(p, n, bones, {
                dye: "skin",
                light: () => 1.06,
                deep: 0,
            });
            mesh.fan(middle, disc);
        }
        // A nostril: a short dark line with round ends.
        const [[ax, at], [bx, bt], r] = NOSTRIL;
        const angle = Math.atan2(bt - at, bx - ax);
        const slit = [];
        for (const [x, t, turn] of [
            [ax, at, Math.PI / 2],
            [bx, bt, -Math.PI / 2],
        ])
            for (let k = 0; k <= 3; k++) {
                const a = angle + turn + (k / 3) * Math.PI;
                slit.push([x + Math.cos(a) * r, t + Math.sin(a) * r]);
            }
        const dark = lay(slit, 0.0014, "skin", () => 0.06);
        const [nose] = lay(
            [[(ax + bx) / 2, (at + bt) / 2]],
            0.0014,
            "skin",
            () => 0.04
        );
        mesh.fan(nose, dark);
        mesh.face(from);
    }
    const from = mesh.tris.length;
    const lips = MOUTH.map(([x, t], i) => {
        const [p, n] = face(x, t, 0.0016);
        return mesh.vertex(p, n, bones, {
            dye: "skin",
            light: () => (i > 0 && i < 4 ? 0.14 : 0.42),
            deep: 0,
        });
    });
    const [p, n] = face(0, 0.929, 0.0016);
    mesh.fan(
        mesh.vertex(p, n, bones, { dye: "skin", light: () => 0.3, deep: 0 }),
        lips
    );
    mesh.face(from);

    // The paint knows where on the face a place is.
    return ({ p, n, open, dye }) => {
        const t = (top - p[1]) / HEIGHT;
        const x = Math.abs(p[0]) / HEIGHT;
        let shade = LIGHT(n);
        if (p[2] < MIDDLE(t) * HEIGHT) {
            // The eyes sit in the skin: a breath of shadow round them.
            let near = Infinity;
            for (let i = 0; i < outline.length; i++) {
                const a = outline[i];
                const b = outline[(i + 1) % outline.length];
                const [dx, dt] = [b[0] - a[0], b[1] - a[1]];
                const f = clamp(
                    ((x - a[0]) * dx + (t - a[1]) * dt) / (dx * dx + dt * dt)
                );
                near = Math.min(
                    near,
                    Math.hypot(x - a[0] - dx * f, t - a[1] - dt * f)
                );
            }
            shade *= 1 - 0.16 * smooth(0.03, 0.004, near);
            // Lower lip and the bridge of the nose catch a little light.
            shade *=
                1 +
                0.1 *
                    smooth(
                        0.016,
                        0,
                        Math.hypot((p[0] / HEIGHT) * 0.42, t - 0.95)
                    );
            shade *= 1 - 0.1 * smooth(0.06, 0, Math.hypot(x * 0.7, t - 0.9));
        }
        return dye("skin", shade * mix(0.66, 1, open));
    };
}
