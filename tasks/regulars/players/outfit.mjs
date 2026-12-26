// What the players wear: a black basketball jersey with a double white line
// round the neck and the arms and the Oncyber logo, straight trousers to the
// calf, white sneakers and a chrome cuff on the left wrist. Everything
// is a surface worked out from a few curves, with its folds, and the paint
// looks at that surface rather than at the coarser mesh.
import { goesWith } from "./figure.mjs";
import { BACK, DEEP, WIDE, trunk, trunkBones, trunkFace } from "./body.mjs";
import { studio } from "./bake.mjs";
import { CLOTHES } from "./dye.mjs";
import {
    add,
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
import { logo } from "./logo.mjs";
import { sew } from "./sculpt.mjs";

/** What it is all dyed with; a player adds the colours of its own skin. */
export const WEAR = {
    ...CLOTHES,
    metal: "c9c7c9",
    sock: "e9e7e6",
    stripe: "e9e7e6",
    kicks: "ebe9e6",
    sole: "e6e4e1",
    lace: "f4f2f0",
};
const CLOTH = studio({
    base: 0.44,
    key: 0.76,
    edge: 0.62,
    up: 0.2,
    down: 0.26,
    sharp: 4,
});
const ROUND = Math.PI * 2;
const SIDE = Math.PI / 2;
/** A soft line: 1 within `half` of its middle, 0 a little further. */
const line = (d, middle, half, soft = 0.0009) =>
    smooth(half + soft, half - soft, Math.abs(d - middle));
/** Two directions that lie in a surface, turned into the way it faces. */
const facing = (a, b, c, d, out) => {
    const n = unit(cross(sub(a, b), sub(c, d)));
    return dot(n, out) < 0 ? n.map((v) => -v) : n;
};

// -------------------------------------------------------------- jersey

const HEM = 1.366;
/** How far the jersey hangs off the body. */
const LOOSE = curve([
    [1.36, 0.0385],
    [1.45, 0.035],
    [1.55, 0.0285],
    [1.62, 0.0222],
    [1.68, 0.016],
    [1.74, 0.0112],
    [1.8, 0.0088],
    [1.88, 0.0084],
]);
const wide = (y) => WIDE(y) + LOOSE(y);
const deep = (y) => DEEP(y) + LOOSE(y) * 0.92;
/** Long folds: where one is at a height, how wide, how high. */
const FOLDS = [
    [0.62, 1.5, 0.2, 0.0062],
    [-0.5, -1.25, 0.19, 0.0052],
    [0.08, 0.35, 0.15, 0.0026],
    [1.62, 0.3, 0.26, 0.0045],
    [-1.6, -0.3, 0.26, 0.0045],
    [2.6, 1.1, 0.2, 0.0056],
    [-2.65, -1.0, 0.2, 0.0056],
    [3.14, 0.2, 0.16, 0.003],
];
const fold = (angle, y) => {
    let sum = 0;
    for (const [at, lean, much, high] of FOLDS) {
        let d = angle - (at + lean * (1.56 - y) * 0.9);
        d -= ROUND * Math.round(d / ROUND);
        const w = much * mix(0.55, 1.25, smooth(1.72, HEM, y));
        sum += high * Math.exp(-((d / w) ** 2));
    }
    return sum * smooth(1.73, 1.5, y);
};
const hull = (angle, y) => trunk(angle, y, fold(angle, y), wide, deep);
const hullFace = (angle, y) =>
    facing(
        hull(angle + 0.02, y),
        hull(angle - 0.02, y),
        hull(angle, y + 0.004),
        hull(angle, y - 0.004),
        trunkFace(angle, y, wide, deep)
    );
/** Where on the jersey a place is: its angle at its height. */
const angleOf = ([x, y, z]) => Math.atan2(x / wide(y), (BACK(y) - z) / deep(y));

/** The angle at which the jersey is this far from the middle. */
const angleAt = (x, y) => Math.asin(clamp(x / wide(y), 0, 1));
/** The height at which the top of a shoulder is this far from the middle. */
const ridge = (x) => {
    let [low, high] = [1.8, 1.88];
    for (let i = 0; i < 40; i++) {
        const y = (low + high) / 2;
        if (wide(y) > x) low = y;
        else high = y;
    }
    return low;
};
// The openings on the right half, each a smooth way round: how far from the
// middle and how high, over the shoulder, and down behind.
const NECK = [
    ...[
        [0, 1.7255],
        [0.0188, 1.732],
        [0.037, 1.754],
        [0.0485, 1.7845],
        [0.0548, 1.814],
        [0.058, 1.8375],
        [0.0592, 1.852],
    ].map(([x, y]) => [angleAt(x, y), y]),
    [SIDE, ridge(0.0598)],
    ...[
        [0.0588, 1.8575],
        [0.0535, 1.8475],
        [0.0402, 1.8385],
        [0.0218, 1.8335],
        [0, 1.8325],
    ].map(([x, y]) => [Math.PI - angleAt(x, y), y]),
];
const ARM = [
    [SIDE, 1.616],
    [SIDE - 0.25, 1.6265],
    [SIDE - 0.44, 1.655],
    [SIDE - 0.56, 1.699],
    [SIDE - 0.622, 1.747],
    [SIDE - 0.632, 1.788],
    [SIDE - 0.545, 1.8185],
    [SIDE, ridge(0.128)],
    [SIDE + 0.545, 1.8185],
    [SIDE + 0.6, 1.788],
    [SIDE + 0.57, 1.747],
    [SIDE + 0.49, 1.699],
    [SIDE + 0.38, 1.655],
    [SIDE + 0.21, 1.6265],
];
/** From here up cloth lies on the shoulders. */
const onShoulder = (y) => smooth(1.725, 1.8, y);
/** The band sewn round an opening is this wide. */
const BAND = 0.0245;
/** The two white cords on it, from its edge, and half as thick as one is. */
const CORDS = [0.0128, 0.0184];
const HALF = 0.00195;

/**
 * An opening walked round: its edge, the outer side of its band, and how far
 * along it that is. More places where it bends. `turn` says on which side of
 * the way the cloth is.
 */
function opening(points, closed, turn, settle) {
    const flat = path(points, closed);
    const many = 480;
    const at = Array.from({ length: many + 1 }, (_, i) => flat(i / many));
    const p = at.map(([a, y]) => hull(a, y));
    const far = [0];
    const bend = [0];
    for (let i = 1; i <= many; i++) {
        const step = length(sub(p[i], p[i - 1]));
        far.push(far[i - 1] + step);
        const before = p[(i - 1 + many) % many];
        const after = p[(i + 1) % many];
        const bent =
            i < many && step > 1e-7
                ? 1 - dot(unit(sub(p[i], before)), unit(sub(after, p[i])))
                : 0;
        bend.push(bend[i - 1] + step + 0.02 * Math.sqrt(Math.max(bent, 0) * 2));
    }
    const place = (t) => {
        // The end of a closed way is its start, to the last digit.
        if (closed && t > 1 - 1e-6) return { ...place(0), along: far[many] };
        const f = clamp(t) * many;
        const i = Math.min(many - 1, Math.floor(f));
        const [a, y] = at[i].map((v, k) => mix(v, at[i + 1][k], f - i));
        const edge = hull(a, y);
        const n = hullFace(a, y);
        const step = 3;
        const [before, after] = closed
            ? [p[(i - step + many) % many], p[(i + 1 + step) % many]]
            : [p[Math.max(0, i - step)], p[Math.min(many, i + 1 + step)]];
        let along = unit(sub(after, before));
        if (!closed && (i < step || i > many - step - 2))
            along = [Math.sign(along[0]), 0, 0];
        const side = unit(cross(along, n)).map((v) => v * turn);
        const q = add(edge, side, BAND);
        // Back onto the cloth at the place it is over.
        const out = [angleOf(q), q[1]];
        return {
            edge: settle(edge, n, 0.0036, 0.0036),
            n,
            side,
            out,
            outer: settle(
                hull(...out).map((v, k) => mix(v, q[k], onShoulder(q[1]))),
                hullFace(...out)
            ),
            along: mix(far[i], far[i + 1], f - i),
        };
    };
    /** `count` + 1 places between two parts of the way round. */
    const share = (from, to, count) => {
        const [a, b] = [from, to].map((t) => bend[Math.round(t * many)]);
        return Array.from({ length: count + 1 }, (_, k) => {
            const want = mix(a, b, k / count);
            let i = 1;
            while (i < many && bend[i] < want) i++;
            const f = clamp(
                (want - bend[i - 1]) / (bend[i] - bend[i - 1] || 1)
            );
            return place((i - 1 + f) / many);
        });
    };
    /** Where the way round is at a part of its points. */
    const when = (test) => {
        let best = 0;
        for (let i = 0; i <= many; i++)
            if (test(at[i]) > test(at[best])) best = i;
        return best / many;
    };
    return { share, when, way: at, line: p };
}

/** The cut of a jersey on a body: its openings, and what it covers. */
export function cutJersey(body) {
    /** Cloth never sinks into the skin, and lies on the shoulders. */
    const settle = (p, n, gap = 0.0052, lie = 0.0062) => {
        let q = p;
        for (let i = 0; i < 4 && p[1] > 1.6; i++) {
            const short = gap - body(q);
            if (short <= 0) break;
            q = add(q, unit(add(slope(body, q), n, 0.6)), short);
        }
        const lies = onShoulder(p[1]);
        if (!lies) return q;
        let on = p;
        for (let i = 0; i < 6; i++)
            on = add(on, slope(body, on), lie - body(on));
        return q.map((v, i) => mix(v, on[i], lies));
    };
    /** The way cloth faces: on the shoulders, the way the skin does. */
    const facingAt = (p, n) => {
        const lies = onShoulder(p[1]);
        return lies
            ? unit(slope(body, p).map((v, i) => mix(n[i], v, lies)))
            : n;
    };
    const neck = opening(NECK, false, -1, settle);
    const arm = opening(ARM, true, 1, settle);
    /** Whether a place on the right half of the skin is well under cloth. */
    const covers = (p) => {
        const at = [angleOf(p), p[1]];
        if (p[1] > 1.86) return false;
        const high = neck.way.reduce((a, b) =>
            Math.abs(b[0] - at[0]) < Math.abs(a[0] - at[0]) ? b : a
        );
        if (at[1] > high[1]) return false;
        let inside = false;
        const list = arm.way;
        for (let i = 0, j = list.length - 1; i < list.length; j = i++) {
            const [a, b] = [list[i], list[j]];
            if (
                a[1] > at[1] !== b[1] > at[1] &&
                at[0] < ((b[0] - a[0]) * (at[1] - a[1])) / (b[1] - a[1]) + a[0]
            )
                inside = !inside;
        }
        if (inside || p[0] > 0.15) return false;
        // More skin stays by the arms, where one looks in under loose cloth.
        return toLine(p, neck.line)[0] > 0.02 && toLine(p, arm.line)[0] > 0.04;
    };
    return { neck, arm, settle, facingAt, covers };
}

const JERSEY = { x: 4, y: 82, width: 696, height: 314 };
const BANDS = { x: 4, neck: 4, arm: 43, height: 34, scale: 1150 };
const rise = curve([
    [1.36, 0],
    [1.72, 0.66],
    [1.86, 1],
]);
const fromRise = (t) => {
    let [low, high] = [1.36, 1.86];
    for (let i = 0; i < 24; i++) {
        const y = (low + high) / 2;
        if (rise(y) < t) low = y;
        else high = y;
    }
    return (low + high) / 2;
};
const HEIGHTS = Array.from({ length: JERSEY.height + 9 }, (_, i) =>
    fromRise(clamp((i - 4 + 0.5) / JERSEY.height))
);
const jerseyTexel = (angle, y) => [
    JERSEY.x + (0.5 + angle / ROUND) * JERSEY.width,
    JERSEY.y + rise(y) * JERSEY.height,
];

export function buildJersey(mesh, skeleton, { neck, arm, settle, facingAt }) {
    const joint = {
        half: skeleton.reach.half,
        height: skeleton.at("leftUpperArm")[1],
    };
    const bones = (p) => trunkBones(p, joint, 0.55);
    const over = {
        neck: neck.when(([, y]) => y),
        arm: arm.when(([, y]) => y),
    };
    // From the middle or the side up to the top of the shoulder.
    const EDGES = {
        ahead: {
            neck: neck.share(0, over.neck, 9),
            arm: arm.share(0, over.arm, 11),
            rows: [HEM, 1.46, 1.545, 1.61],
            cols: [5, 5, 5, 5, 5, 4, 3, 2, 2, 1, 1, 1, 1, 1],
        },
        behind: {
            neck: neck.share(over.neck, 1, 5).reverse(),
            arm: arm.share(over.arm, 1, 9).reverse(),
            rows: [HEM, 1.46, 1.55, 1.63, 1.7, 1.745],
            cols: [5, 5, 5, 5, 5, 5, 5, 4, 3, 2, 1, 1],
        },
    };
    for (const [
        half,
        { neck: inner, arm: outer, rows, cols },
    ] of Object.entries(EDGES))
        for (const side of [-1, 1]) {
            const from = mesh.tris.length;
            const flip = ([a, y]) => [a * side, y];
            const middle = half === "ahead" ? 0 : Math.PI;
            const count = rows.length + inner.length;
            const low = count - outer.length;
            let last = null;
            for (let r = 0; r < count; r++) {
                const left = r < rows.length ? null : inner[r - rows.length];
                const right = r < low ? null : outer[r - low];
                const a = left ? left.out : [middle, rows[r]];
                const b = right
                    ? right.out
                    : [SIDE, mix(rows[0], outer[0].out[1], r / low)];
                // Behind, an angle past the back counts on.
                if (middle && a[0] < 0) a[0] += ROUND;
                const n = cols[r];
                const row = Array.from({ length: n + 1 }, (_, k) => {
                    const [angle, y] = a.map((v, i) => mix(v, b[i], k / n));
                    const at = flip([angle, y]);
                    const face = hullFace(...at);
                    let p = settle(hull(...at), face);
                    if (k === 0 && left)
                        p = left.outer.map((v, i) => (i ? v : v * side));
                    if (k === n && right)
                        p = right.outer.map((v, i) => (i ? v : v * side));
                    return mesh.vertex(p, facingAt(p, face), bones(p), {
                        at: jerseyTexel(...at),
                    });
                });
                if (last) sew(mesh, last, row, "jersey");
                last = row;
            }
            mesh.face(from);
            // The bands, and their turned edge.
            for (const [name, list] of [
                ["neck", inner],
                ["arm", outer],
            ]) {
                const start = mesh.tris.length;
                const put = (
                    { edge, outer: far, n: flat, along, side: away },
                    much
                ) => {
                    const n = facingAt(edge, flat);
                    const p = much ? far.slice() : add(edge, n, 0.0016);
                    p[0] *= side;
                    return mesh.vertex(
                        p,
                        [
                            (n[0] - away[0] * (much ? 0 : 0.8)) * side,
                            n[1] - away[1] * (much ? 0 : 0.8),
                            n[2] - away[2] * (much ? 0 : 0.8),
                        ],
                        bones(p),
                        {
                            at: [
                                BANDS.x + along * BANDS.scale,
                                BANDS[name] + much * BANDS.height,
                            ],
                        }
                    );
                };
                mesh.strip(
                    list.map((q) => put(q, 0)),
                    list.map((q) => put(q, 1)),
                    { part: "band" }
                );
                mesh.face(start);
                const under = mesh.tris.length;
                const edge = (q, deepness, light) => {
                    const p = add(
                        add(q.edge, q.n, 0.0016 - deepness),
                        q.side,
                        deepness * 0.3
                    );
                    p[0] *= side;
                    const n = [-q.side[0] * side, -q.side[1], -q.side[2]];
                    return mesh.vertex(p, n, bones(p), {
                        dye: "shirt",
                        light: () => light,
                        deep: 0,
                    });
                };
                mesh.strip(
                    list.map((q) => edge(q, 0, 0.78)),
                    list.map((q) => edge(q, 0.0115, 0.3))
                );
                mesh.face(under);
            }
        }
    // The hem: a round, thick edge, and the dark inside.
    const AROUND = 20;
    const ring = (y, inward, light, face) =>
        Array.from({ length: AROUND }, (_, k) => {
            const angle = (k / AROUND) * ROUND - Math.PI;
            const n = hullFace(angle, HEM + 0.006);
            const q = add(
                hull(angle, HEM + 0.006),
                unit([n[0], 0, n[2]]),
                -inward
            );
            const p = [q[0], y, q[2]];
            return mesh.vertex(p, face(n), bones(p), {
                dye: "shirt",
                light: () => light,
                deep: 0,
            });
        });
    let start = mesh.tris.length;
    mesh.strip(
        ring(HEM, 0, 0.82, (n) => [n[0] * 0.4, -1, n[2] * 0.4]),
        ring(HEM + 0.0015, 0.0105, 0.32, (n) => [-n[0] * 0.2, -1, -n[2] * 0.2]),
        { closed: true }
    );
    mesh.face(start);
    start = mesh.tris.length;
    mesh.strip(
        ring(HEM + 0.0015, 0.0105, 0.28, (n) => [-n[0], 0, -n[2]]),
        ring(HEM + 0.08, 0.02, 0.04, (n) => [-n[0], 0, -n[2]]),
        { closed: true }
    );
    mesh.face(start);
}

/** Where the logo is printed, and half its width. */
const PRINTS = [
    { x: -0.07, y: 1.632, half: 0.0305, ahead: true },
    { x: 0, y: 1.612, half: 0.087, ahead: false },
];
/** How far a place on the jersey is from the edge of a print. */
function printed([x, y, z]) {
    const at = PRINTS.find(({ ahead }) => ahead === z < 0);
    const [u, v] = [(x - at.x) / at.half, (at.y - y) / at.half];
    if (Math.abs(u) > 1.2 || Math.abs(v) > 0.8) return 1;
    return logo(u, v) * at.half;
}
/** Fine sports mesh: rows of tiny holes. */
const holes = (u, v) => {
    const [i, j] = [u / 0.0066, v / 0.0066];
    const [a, b] = [i + (Math.round(j) % 2 ? 0.5 : 0), j];
    return smooth(0.42, 0.12, Math.hypot(a - Math.round(a), b - Math.round(b)));
};

/** Half the width of the panel down each side, by height. */
const PANEL = curve([
    [HEM, 0.0535],
    [1.5, 0.0475],
    [1.63, 0.0405],
]);
/** White cord, sewn on: how it is lit across, 0 where there is none. */
function cord(colour, d, half, open, up, dye) {
    const white = line(d, 0, half, 0.0005);
    if (!white) return colour;
    const round = Math.sqrt(Math.max(0, 1 - (d / (half * 1.25)) ** 2));
    const lit = dye(
        "trim",
        (0.8 + 0.2 * round + 0.06 * Math.max(up, 0)) * mix(0.72, 1, open)
    );
    return colour.map((v, i) => mix(v, lit[i], white));
}

export function paintJersey({ x, y, n: own, open, dye }) {
    const angle = ((x + 0.5 - JERSEY.x) / JERSEY.width - 0.5) * ROUND;
    const high = HEIGHTS[clamp(y - JERSEY.y + 4, 0, HEIGHTS.length - 1)];
    const p = hull(angle, high);
    const lies = onShoulder(high);
    const n = unit(hullFace(angle, high).map((v, i) => mix(v, own[i], lies)));
    let shade = CLOTH(n) * mix(0.42, 1, open);
    // Down each side a panel of open mesh between two pairs of white cords.
    const past = high < 1.68 ? Math.abs(p[2] - BACK(high)) - PANEL(high) : 1;
    const panel = smooth(0.001, -0.001, past);
    const above = smooth(HEM + 0.03, HEM + 0.034, high);
    shade *= 1 - mix(0.05, 0.24, panel) * holes(angle * 0.13, high) * above;
    shade *= 1 - 0.1 * panel;
    for (const at of CORDS)
        shade *= 1 - 0.5 * line(past, at - CORDS[0], HALF + 0.0009, 0.0009);
    const hem = high - HEM;
    shade *= 1 - 0.34 * line(hem, 0.0295, 0.0008, 0.0012);
    shade *= 1 + 0.16 * line(hem, 0.0265, 0.0008, 0.002);
    // The logo is a print as thick as a sticker: the cloth is darker round it.
    const edge = printed(p);
    shade *= 1 - 0.34 * smooth(0.0032, 0, edge);
    let colour = dye("shirt", shade);
    for (const at of CORDS)
        colour = cord(colour, past - (at - CORDS[0]), HALF, open, n[1], dye);
    const print = smooth(0.0007, -0.0007, edge);
    if (!print) return colour;
    const lit = dye(
        "mark",
        mix(0.86, 1, smooth(0, -0.0022, edge)) *
            mix(0.9, 1.04, smooth(0.3, 1.1, CLOTH(n))) *
            mix(0.75, 1, open)
    );
    return colour.map((v, i) => mix(v, lit[i], print));
}
export function paintBand({ x, y, n, open, dye }) {
    const arm = y > BANDS.arm - 3;
    const across =
        ((y + 0.5 - (arm ? BANDS.arm : BANDS.neck)) / BANDS.height) * BAND;
    const along = (x + 0.5 - BANDS.x) / BANDS.scale;
    // Its profile: round at the opening, two raised cords, flat to the cloth.
    let shade = CLOTH(n) * mix(0.5, 1, open);
    shade *=
        1 + 0.42 * smooth(0.0046, 0, across) - 0.1 * smooth(0.0, 0.012, across);
    shade *=
        1 -
        0.1 *
            (0.5 + 0.5 * Math.cos((along / 0.0034) * ROUND)) *
            smooth(0.0115, 0.0095, across);
    for (const at of CORDS)
        shade *= 1 - 0.5 * line(across, at, HALF + 0.0009, 0.0009);
    let colour = dye("shirt", shade);
    for (const at of CORDS)
        colour = cord(colour, across - at, HALF, open, n[1], dye);
    return colour;
}

// ------------------------------------------------------------ trousers

const FALL = 0.552;
const CROTCH = 1.075;
const WAIST = 1.46;
const MIDDLE_Z = 0.006;
const HIP = {
    wide: curve([
        [CROTCH, 0.189],
        [1.12, 0.1875],
        [1.2, 0.179],
        [1.3, 0.1595],
        [1.4, 0.139],
        [WAIST, 0.131],
    ]),
    deep: curve([
        [CROTCH, 0.0985],
        [1.15, 0.0985],
        [1.25, 0.097],
        [1.35, 0.0925],
        [1.42, 0.0875],
        [WAIST, 0.0855],
    ]),
};
/** Straight legs: as wide at the hem as at the thigh. */
const LEG = { wide: 0.088, deep: 0.0975, middle: 0.1005 };
const LEG_SHEET = { x: [4, 352], y: 404, width: 344, height: 424 };
/** Folds of a leg: angle, lean, width, height, from and to where. */
const CREASES = [
    [0.1, 0.02, 0.3, 0.0032, 1.02, 0.7],
    [1.3, -0.12, 0.4, 0.0024, 0.98, 0.7],
    [-1.0, 0.1, 0.3, 0.002, 0.95, 0.7],
    [3.08, 0.03, 0.32, 0.0034, 1.0, 0.7],
    [2.2, 0.1, 0.34, 0.002, 0.95, 0.7],
];
function leg(angle, y, side) {
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    if (y >= CROTCH - 1e-9)
        return [
            side * Math.max(s, 0) * HIP.wide(y),
            y,
            MIDDLE_Z - c * HIP.deep(y),
        ];
    // Under the crotch a leg closes on itself, then turns round.
    const t = smooth(CROTCH + 0.03, 0.8, y);
    let crease = 0;
    for (const [at, lean, much, high, from, to] of CREASES) {
        let d = angle - at - lean * (0.8 - y);
        d -= ROUND * Math.round(d / ROUND);
        crease +=
            high *
            Math.exp(-((d / much) ** 2)) *
            smooth(from, mix(from, to, 0.6), y);
    }
    const round = [
        LEG.middle + s * (LEG.wide + crease),
        MIDDLE_Z - c * (LEG.deep + crease),
    ];
    const flat = [
        Math.max(s, 0) * HIP.wide(CROTCH),
        MIDDLE_Z - c * HIP.deep(CROTCH),
    ];
    return [side * mix(flat[0], round[0], t), y, mix(flat[1], round[1], t)];
}
function legFace(angle, y, side) {
    const low = y >= CROTCH ? y : Math.min(y, CROTCH - 0.012);
    return facing(
        leg(angle + 0.03, low, side),
        leg(angle - 0.03, low, side),
        leg(angle, low + 0.006, side),
        leg(angle, low - 0.006, side),
        [side * Math.sin(angle), 0, -Math.cos(angle)]
    );
}
function legBones([x, y], side) {
    const which = side < 0 ? "left" : "right";
    const down = smooth(1.19, 1.02, y) * smooth(0, 0.035, Math.abs(x));
    const knee = smooth(0.74, 0.44, y) * 0.95;
    const waist = smooth(1.24, 1.42, y);
    return goesWith(
        ["hips", (1 - down) * (1 - waist)],
        ["spine", (1 - down) * waist],
        [which + "UpperLeg", down * (1 - knee)],
        [which + "LowerLeg", down * knee]
    );
}

/**
 * The trousers, straight to the calf, or only as far down as their `hem`.
 * Gives back where things can be put on the left leg: `on` finds a place by
 * its angle and height, on the flat faces the leg is made of; two of those
 * lie next to each other on the outer front.
 */
export function buildTrousers(mesh, hem = FALL) {
    const knee = hem < 0.5 ? 0.6 : 0.66;
    const rows = [knee, 0.79, 0.93, 1.0, CROTCH].filter((y) => y > hem + 0.05);
    /** Where on a long leg a place of a shorter one is, for the paint. */
    const long = (y) =>
        hem === FALL || y >= CROTCH
            ? y
            : mix(FALL, CROTCH, (y - hem) / (CROTCH - hem));
    // Round a leg from behind: inner side, ahead, outer side, behind.
    const inner = [180, 214, 248, 282, 318].map((d) => (d * Math.PI) / 180);
    const outer = [0, 26, 52, 78, 104, 130, 155, 180].map(
        (d) => (d * Math.PI) / 180
    );
    const round = [...inner, ...outer];
    const texel = (angle, y, k, side) => {
        const turn =
            k === round.length - 1
                ? 1
                : ((angle - Math.PI + ROUND * 2) % ROUND) / ROUND;
        return [
            LEG_SHEET.x[side < 0 ? 0 : 1] + turn * LEG_SHEET.width,
            LEG_SHEET.y +
                ((long(y) - FALL) / (WAIST - FALL)) * LEG_SHEET.height,
        ];
    };
    for (const side of [-1, 1]) {
        let start = mesh.tris.length;
        let last = null;
        const row = (list, y, skip) =>
            list.map((angle, k) => {
                const p = leg(angle, y, side);
                return mesh.vertex(
                    p,
                    legFace(angle, y, side),
                    legBones(p, side),
                    {
                        at: texel(angle, y, k + skip, side),
                    }
                );
            });
        for (const y of [hem, ...rows]) {
            const next = row(round, y, 0);
            if (last) mesh.strip(last, next, { part: "trousers" });
            last = next;
        }
        last = last.slice(inner.length);
        for (const y of [1.16, 1.26, 1.36, WAIST]) {
            const next = row(outer, y, inner.length);
            mesh.strip(last, next, { part: "trousers" });
            last = next;
        }
        mesh.face(start);
        const ring = (y, inward, light, face) =>
            round.slice(0, -1).map((angle) => {
                const n = legFace(angle, hem + 0.006, side);
                const q = add(
                    leg(angle, hem + 0.006, side),
                    unit([n[0], 0, n[2]]),
                    -inward
                );
                const p = [q[0], y, q[2]];
                return mesh.vertex(p, face(n), legBones(p, side), {
                    dye: "pants",
                    light: () => light,
                    deep: 0,
                });
            });
        start = mesh.tris.length;
        mesh.strip(
            ring(hem, 0, 0.8, (n) => [n[0] * 0.4, -1, n[2] * 0.4]),
            ring(hem + 0.0015, 0.0105, 0.3, (n) => [
                -n[0] * 0.2,
                -1,
                -n[2] * 0.2,
            ]),
            { closed: true }
        );
        mesh.face(start);
        start = mesh.tris.length;
        mesh.strip(
            ring(hem + 0.0015, 0.0115, 0.26, (n) => [-n[0], 0, -n[2]]),
            ring(hem + 0.13, 0.018, 0.03, (n) => [-n[0], 0, -n[2]]),
            { closed: true }
        );
        mesh.face(start);
    }
    const low = [hem, ...rows];
    const on = (angle, y) => {
        // Between two rows and two angles, as straight as the mesh is there.
        const r = low.findIndex((_, i) => y <= low[i + 1]);
        const k = outer.findIndex((_, i) => angle <= outer[i + 1] + 1e-9);
        const [up, turn] = [
            (y - low[r]) / (low[r + 1] - low[r]),
            (angle - outer[k]) / (outer[k + 1] - outer[k]),
        ];
        const corners = [
            [k, r, (1 - turn) * (1 - up)],
            [k + 1, r, turn * (1 - up)],
            [k, r + 1, (1 - turn) * up],
            [k + 1, r + 1, turn * up],
        ].map(([k, r, w]) => [leg(outer[k], low[r], -1), w]);
        const p = [0, 1, 2].map((x) =>
            corners.reduce((sum, [q, w]) => sum + q[x] * w, 0)
        );
        const bones = new Map();
        for (const [q, w] of corners)
            for (const [name, much] of legBones(q, -1))
                bones.set(name, (bones.get(name) ?? 0) + much * w);
        return {
            p,
            n: legFace(angle, y, -1),
            bones: goesWith(...bones),
        };
    };
    return { on, hem, faces: [outer.slice(0, 2), outer.slice(1, 3)] };
}

export function paintTrousers({ x, y, open, dye }) {
    const side = x < 350 ? -1 : 1;
    const turn = (x + 0.5 - LEG_SHEET.x[side < 0 ? 0 : 1]) / LEG_SHEET.width;
    const angle = Math.PI + clamp(turn) * ROUND;
    const high =
        FALL +
        clamp((y + 0.5 - LEG_SHEET.y) / LEG_SHEET.height) * (WAIST - FALL);
    const n = legFace(angle, high, side);
    const p = leg(angle, high, side);
    let shade = CLOTH(n) * mix(0.36, 1, open);
    const hem = high - FALL;
    shade *= 1 - 0.34 * line(hem, 0.0335, 0.0009, 0.0014);
    shade *= 1 + 0.16 * line(hem, 0.03, 0.0009, 0.0024);
    // Seams: down the middle to the crotch, and along the outer sides.
    if (high > CROTCH - 0.01 && p[2] < 0)
        shade *= 1 - 0.4 * smooth(0.0026, 0.0007, Math.abs(p[0]));
    shade *=
        1 -
        0.34 *
            line(
                Math.abs(Math.sin(angle) - 1) * 0.1 +
                    Math.abs(Math.cos(angle)) * 0.1,
                0,
                0.0005,
                0.0013
            );
    return dye("pants", shade);
}

// ------------------------------------------------------------ sneakers

/** The sole seen from above, the right one, its middle under the ankle. */
const SOLE = [
    [0, -0.237],
    [0.03, -0.2315],
    [0.0535, -0.2105],
    [0.0665, -0.173],
    [0.069, -0.125],
    [0.0635, -0.065],
    [0.0585, -0.005],
    [0.0565, 0.035],
    [0.047, 0.069],
    [0.0245, 0.087],
    [0, 0.091],
];
const [TOE, HEEL] = [SOLE[0][1], SOLE[SOLE.length - 1][1]];
const outline = path(
    [
        ...SOLE,
        ...SOLE.slice(1, -1)
            .reverse()
            .map(([x, z]) => [-x, z]),
    ],
    true
);
const THICK = 0.0485;
/** The upper by height: how far it goes ahead, behind and to the sides. */
const AHEAD = curve([
    [THICK, -0.2255],
    [0.066, -0.2295],
    [0.084, -0.2275],
    [0.099, -0.2175],
    [0.11, -0.2],
    [0.118, -0.178],
    [0.1265, -0.158],
    [0.15, -0.1165],
    [0.17, -0.0825],
    [0.186, -0.0615],
    [0.205, -0.05],
]);
const BEHIND = curve([
    [THICK, 0.081],
    [0.075, 0.0855],
    [0.11, 0.08],
    [0.14, 0.0735],
    [0.165, 0.0735],
    [0.205, 0.07],
]);
const ASIDE = curve([
    [THICK, 0.0645],
    [0.066, 0.0672],
    [0.085, 0.0655],
    [0.105, 0.0605],
    [0.125, 0.056],
    [0.145, 0.0525],
    [0.165, 0.0502],
    [0.205, 0.049],
]);
/** How high the upper is round the ankle: tongue, sides, heel. */
const collar = (u) => {
    const c = Math.cos(u * ROUND);
    return c > 0
        ? mix(0.1555, 0.2, smooth(0.42, 0.98, c))
        : mix(0.1555, 0.178, smooth(0.35, 0.98, -c));
};
/** A place on a sneaker: round it (0 the toe), up from the sole's foot. */
function shoe(u, v) {
    const [x, z] = outline(u - Math.floor(u));
    if (v < 1) {
        // The sole: a chamfer, a straight wall, a lip.
        const y = v * THICK;
        const inset =
            0.0022 * (1 - v) ** 2 -
            0.0018 * smooth(0.78, 0.86, v) +
            0.0045 * smooth(0.95, 1, v);
        const k = 1 - inset / 0.068;
        return [x * k, y, (z + 0.075) * (1 - inset / 0.16) - 0.075];
    }
    const y = mix(THICK, collar(u), v - 1);
    const t = (z - TOE) / (HEEL - TOE);
    return [(x / 0.069) * ASIDE(y), y, mix(AHEAD(y), BEHIND(y), t)];
}
const shoeFace = (u, v) => {
    const e = 0.012;
    const [p, q] =
        v < 1
            ? [Math.max(0.02, v - e), Math.min(0.999, v + e)]
            : [Math.max(1.0001, v - e), Math.min(2, v + e)];
    const [a, b, c, d] = [
        shoe(u + 0.004, v),
        shoe(u - 0.004, v),
        shoe(u, q),
        shoe(u, p),
    ];
    const n = unit(cross(sub(a, b), sub(c, d)));
    return n[1] < -0.2 && v > 1
        ? n.map((x) => -x)
        : dot(n, [a[0], 0.02, a[2] + 0.06]) < 0
        ? n.map((x) => -x)
        : n;
};
const SHOE = { x: 706, y: 646, width: 316, sole: 50, height: 184 };
/** Both sides of a shoe are one: the sheet holds half of it, twice as fine. */
const shoeTexel = (u, v) => [
    SHOE.x + (u > 0.5 ? 1 - u : u) * 2 * SHOE.width,
    SHOE.y +
        (v < 1
            ? v * SHOE.sole
            : SHOE.sole + 3 + (v - 1) * (SHOE.height - SHOE.sole - 3)),
];
/** The laces cross the instep at these heights, from hole to hole. */
const LACES = [0.1265, 0.1425, 0.159, 0.1755];
const holesAt = (y) => mix(0.0375, 0.033, smooth(0.12, 0.18, y));
const LACE = LACES.map((y) => {
    let [low, high] = [0.001, 0.3];
    for (let i = 0; i < 30; i++) {
        const u = (low + high) / 2;
        if (shoe(u, 1 + (y - THICK) / (collar(u) - THICK))[0] < holesAt(y))
            low = u;
        else high = u;
    }
    return { y, u: low };
});
const laceAt = ({ y, u }, t, rise, out) => {
    // It hangs a little between its two holes.
    const high = y + rise + 0.006 * (1 - t * t) - 0.003;
    const at = [u * t, 1 + (high - THICK) / (collar(u * t) - THICK)];
    return [add(shoe(...at), shoeFace(...at), out), shoeFace(...at)];
};
const SIZE = 1.07;

export function buildShoes(mesh, skeleton, lining = "kicks") {
    const AROUND = 16;
    const us = Array.from({ length: AROUND + 1 }, (_, k) => {
        // Closer together where it turns: at the toe, then at the heel.
        const t = k / AROUND;
        return (
            t -
            (Math.sin(t * ROUND * 2) * 0.12 + Math.sin(t * ROUND) * 0.17) /
                ROUND
        );
    });
    for (const side of [-1, 1]) {
        const which = side < 0 ? "left" : "right";
        const foot = skeleton.at(which + "Foot");
        const toes = skeleton.at(which + "Toes");
        const put = ([x, y, z]) => [
            foot[0] + x * SIZE * side,
            y * SIZE,
            foot[2] + z * SIZE,
        ];
        const turn = ([x, y, z]) => [x * side, y, z];
        const bones = (p) => {
            const bend =
                smooth(toes[2] + 0.035, toes[2] - 0.03, p[2]) *
                smooth(0.17, 0.12, p[1]);
            return goesWith([which + "Foot", 1 - bend], [which + "Toes", bend]);
        };
        let start = mesh.tris.length;
        // The toe is round: its rows sit close together where it bends over.
        const row = (sides, toe = sides) =>
            us.map((u) => {
                const v = mix(
                    sides,
                    toe,
                    smooth(0.2, 0.06, Math.min(u, 1 - u))
                );
                const p = put(shoe(u, v));
                return mesh.vertex(p, turn(shoeFace(u, v)), bones(p), {
                    at: shoeTexel(u, v),
                });
            });
        const join = (list) =>
            list.reduce((a, b) => (mesh.strip(a, b, { part: "shoes" }), b));
        join([0, 0.999].map((v) => row(v)));
        join(
            [
                [1.0001, 1.0001],
                [1.24, 1.23],
                [1.42, 1.355],
                [1.6, 1.465],
                [1.8, 1.89],
                [2, 2],
            ].map((v) => row(...v))
        );
        mesh.face(start);
        // The ledge between the two, and what is under the foot.
        const flat = (v, much, n, light) =>
            us.slice(0, -1).map((u) => {
                const p = put(
                    shoe(u, v).map((x, i) => (i === 1 ? x + much : x))
                );
                return mesh.vertex(p, n, bones(p), {
                    dye: "sole",
                    light: () => light,
                    deep: 0.5,
                });
            });
        start = mesh.tris.length;
        mesh.strip(
            flat(0.999, 0, [0, 1, 0], 0.98),
            flat(1.0001, 0.001, [0, 1, 0], 0.8),
            { closed: true }
        );
        const ground = flat(0, 0, [0, -1, 0], 0.55);
        const centre = put([0, 0, -0.075]);
        mesh.fan(
            mesh.vertex(centre, [0, -1, 0], bones(centre), {
                dye: "sole",
                light: () => 0.5,
                deep: 0,
            }),
            ground
        );
        mesh.face(start);
        // The padded collar, turned in.
        start = mesh.tris.length;
        const inside = (inward, down, light) =>
            us.slice(0, -1).map((u) => {
                const [x, y, z] = shoe(u, 2);
                const l = Math.hypot(x, z - 0.01) || 1;
                const p = put([
                    x * (1 - inward / l),
                    y - down,
                    0.01 + (z - 0.01) * (1 - inward / l),
                ]);
                return mesh.vertex(
                    p,
                    [(-x / l) * side, 0.5, -(z - 0.01) / l],
                    [[which + "Foot", 1]],
                    {
                        dye: lining,
                        light: () => light,
                        deep: 0.3,
                    }
                );
            });
        const rim = [
            inside(0, 0, 1.02),
            inside(0.0075, -0.0015, 1.0),
            inside(0.0135, 0.03, 0.42),
        ];
        mesh.strip(rim[0], rim[1], { closed: true });
        mesh.strip(rim[1], rim[2], { closed: true });
        mesh.face(start);
        // Round laces: light on their backs, dark where they lie down.
        for (const one of LACE) {
            start = mesh.tris.length;
            const lace = (rise, out, light, lean) =>
                [-1, -0.42, 0.42, 1].map((t) => {
                    const end = Math.abs(t) === 1;
                    const [p, n] = laceAt(
                        one,
                        t,
                        rise,
                        end ? Math.min(out, 0.002) : out
                    );
                    return mesh.vertex(
                        put(p),
                        turn(add(n, [0, lean, 0])),
                        bones(put(p)),
                        {
                            dye: "lace",
                            light: () => light * (end ? 0.8 : 1),
                            deep: 0.1,
                        }
                    );
                });
            const rows = [
                lace(-0.006, 0.0002, 0.58, -0.9),
                lace(-0.0032, 0.0062, 0.92, -0.35),
                lace(0.0018, 0.0066, 1.06, 0.35),
                lace(0.0048, 0.0004, 0.84, 0.9),
            ];
            rows.reduce((a, b) => (mesh.strip(a, b), b));
            mesh.face(start);
        }
    }
    const foot = skeleton.at("rightFoot");
    return paintShoes(([x, y, z]) => [
        (Math.abs(x) - foot[0]) / SIZE,
        y / SIZE,
        (z - foot[2]) / SIZE,
    ]);
}

const LEATHER = studio({
    base: 0.9,
    key: 0.12,
    edge: 0.05,
    up: 0.06,
    down: 0.2,
    sharp: 1.6,
});
const paintShoes =
    (local) =>
    ({ x, y, p: place, open, dye }) => {
        const u = clamp((x + 0.5 - SHOE.x) / SHOE.width) / 2;
        const row = y + 0.5 - SHOE.y;
        const sole = row < SHOE.sole + 1.5;
        const v = sole
            ? clamp(row / SHOE.sole, 0.001, 0.998)
            : 1 +
              clamp(
                  (row - SHOE.sole - 3) / (SHOE.height - SHOE.sole - 3),
                  0.0002,
                  1
              );
        const p = local(place);
        const n = shoeFace(u, v);
        let shade =
            ((LEATHER(n) + LEATHER([-n[0], n[1], n[2]])) / 2) *
            mix(0.55, 1, open);
        if (sole) {
            shade *=
                1 -
                0.2 * line(v, 0.8, 0.012, 0.03) +
                0.06 * line(v, 0.9, 0.03, 0.03);
            shade *= 1 - 0.12 * smooth(0.14, 0.02, v);
            return dye("sole", shade);
        }
        const [ax, , z] = [Math.abs(p[0]), p[1], p[2]];
        // Seams: over the toes, beside the laces, and round the heel.
        const seam = (d, stitched = false, much = 1) => {
            shade *= 1 - 0.24 * much * smooth(0.0026, 0.0006, Math.abs(d));
            shade *=
                1 + 0.05 * much * smooth(0.003, 0.0008, Math.abs(d + 0.003));
            if (stitched) {
                const stitch = smooth(
                    0.35,
                    0.2,
                    Math.abs(((p[1] * 260) % 1) - 0.5)
                );
                shade *= 1 - 0.12 * stitch * line(d, 0.0052, 0.0007, 0.0007);
            }
        };
        const eyelets = holesAt(p[1]);
        const upper = p[1] > 0.1125 && z < 0.0;
        const over =
            z +
            0.172 +
            0.45 * Math.max(0, 0.118 - p[1]) -
            0.35 * Math.max(0, ax - 0.03);
        if (!upper || ax > eyelets + 0.006) if (z < -0.05) seam(over, true);
        // The facing the holes are in: a tongue-shaped piece of its own.
        if (z < -0.03 && over > 0)
            seam(
                Math.max(
                    ax - eyelets - 0.0118,
                    (0.1195 - p[1]) * 0.9 + (ax - eyelets) * 0.25
                ),
                false,
                smooth(-0.034, -0.06, z)
            );
        if (z > 0) seam(z - 0.044 - 0.28 * (p[1] - 0.1));
        // The tongue lies deeper than the two sides it comes up between.
        if (upper) {
            const gap = ax - (eyelets - 0.0125);
            shade *= 1 - 0.24 * smooth(0.0035, -0.001, Math.abs(gap));
            shade *= 1 - 0.07 * smooth(0.002, -0.004, gap);
            for (const lace of LACES) {
                const d = Math.hypot(
                    (ax - eyelets) * 0.9,
                    p[1] - lace + 0.0035
                );
                shade *= 1 - 0.62 * smooth(0.0042, 0.0022, d);
                shade *=
                    1 + 0.07 * smooth(0.0016, 0.0002, Math.abs(d - 0.0056));
            }
        }
        // Light along the padded collar.
        shade *=
            1 +
            0.07 * smooth(1.93, 1.985, v) -
            0.1 * line(v, 1.86, 0.012, 0.03) * smooth(-0.04, -0.01, z);
        return dye("kicks", shade);
    };

// ---------------------------------------------------------------- cuff

export function buildCuff(mesh, skeleton) {
    const AROUND = 14;
    const [x, y, z] = skeleton.at("leftHand");
    const at = x + 0.062;
    const [half, thick] = [0.034, 0.0305];
    // Chrome: what is around it, bent into bands of light and dark.
    const bands = curve([
        [0, 1.1],
        [0.08, 1.3],
        [0.17, 0.62],
        [0.25, 0.3],
        [0.33, 0.55],
        [0.42, 1.22],
        [0.5, 1.3],
        [0.6, 0.7],
        [0.68, 0.34],
        [0.76, 0.4],
        [0.86, 1.05],
        [0.93, 1.3],
        [1, 1.1],
    ]);
    const start = mesh.tris.length;
    let last = null;
    for (const [s, r, much, lean] of [
        [-half, thick - 0.003, 0.6, -0.8],
        [-half + 0.007, thick + 0.0045, 1.06, -0.3],
        [half - 0.007, thick + 0.0045, 0.98, 0.3],
        [half, thick - 0.003, 0.55, 0.8],
    ]) {
        const ring = Array.from({ length: AROUND }, (_, k) => {
            const a = (k / AROUND) * ROUND;
            return mesh.vertex(
                [at + s, y + Math.cos(a) * r, z - Math.sin(a) * r],
                [lean, Math.cos(a), -Math.sin(a)],
                "leftLowerArm",
                {
                    dye: "metal",
                    light: () => bands(k / AROUND) * much,
                    deep: 0.2,
                }
            );
        });
        if (last) mesh.strip(last, ring, { closed: true });
        last = ring;
    }
    mesh.face(start);
}
