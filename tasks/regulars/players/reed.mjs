// Reed, a snake, measured off the concept picture: a long green head that
// is cream from the smile down, black eyes with a slit of gold, a forked
// tongue, and a tail that curls up behind the left leg. The measures are the
// ones of snake.mjs.
import { studio } from "./bake.mjs";
import { DEEP_SKIN, LIMB } from "./body.mjs";
import { settle, skullOf, within } from "./snake.mjs";
import {
    add,
    ball,
    clamp,
    cross,
    curve,
    dice,
    dot,
    length,
    limb,
    melt,
    mix,
    path,
    smooth,
    sub,
    toLine,
    unit,
} from "./maths.mjs";

const look = {
    id: "reed",
    name: "Reed",
    dyes: {
        skin: "487043",
        leaf: "b9b27c",
        leaf2: "b04a4b",
        frame: "17161a",
        glass: "2b2a31",
        button: "d9b146",
    },
    /** Shorts to the knee; under them black sleeves, and black socks. */
    hem: 0.665,
    legs: [
        {
            rows: [
                [0.735, 0.0036],
                [0.612, 0.0066],
                [0.516, 0.0052],
                [0.372, 0.0038],
            ],
            dye: "glass",
        },
        {
            rows: [
                [0.326, 0.0036],
                [0.11, 0.0036],
            ],
            dye: "glass",
            print: 0.268,
        },
    ],
    /** Its eyes are this far below the top of its head. */
    eyes: 0.104,
    /** Triangles of half the head; eyes and tongue have their own. */
    half: 410,
};

// ---------------------------------------------------------- the shape

const FRONT = { z: -0.252, reach: 0.099 };
const REAR = { z: 0.058, reach: 0.159 };
/** Half its width, its top line and its under line, from snout to crown. */
const WIDE = curve([
    [-0.36, 0.09],
    [-0.3, 0.0895],
    [-0.26, 0.091],
    [-0.21, 0.105],
    [-0.16, 0.13],
    [-0.1, 0.1435],
    [-0.04, 0.1445],
    [0.03, 0.146],
    [0.12, 0.1485],
    [0.22, 0.126],
]);
const HIGH = curve([
    [-0.36, 0.2],
    [-0.32, 0.18],
    [-0.3, 0.168],
    [-0.26, 0.144],
    [-0.21, 0.101],
    [-0.16, 0.0597],
    [-0.1, 0.0245],
    [-0.04, 0.004],
    [0.02, 0.0005],
    [0.06, 0],
]);
const LOW = curve([
    [-0.36, 0.288],
    [-0.3, 0.2945],
    [-0.25, 0.298],
    [-0.18, 0.3015],
    [-0.1, 0.299],
    [-0.04, 0.2915],
    [0.02, 0.28],
    [0.08, 0.2635],
    [0.15, 0.255],
    [0.22, 0.252],
]);
/** Fuller at the jaw than at the crown. */
const skull = skullOf({
    wide: WIDE,
    high: HIGH,
    low: LOW,
    front: FRONT,
    rear: REAR,
    full: [2, 1.83],
});
/** The neck: its middle and how thick it is, from the head to the chest. */
const NECK = curve([
    [0.2215, 0.037],
    [0.3, 0.0085],
    [0.34, -0.0075],
    [0.375, -0.0185],
    [0.405, -0.0215],
    [0.445, -0.017],
    [0.49, -0.0065],
    [0.54, 0.0045],
]);
const THROAT = curve([
    [0.2215, 0.0755],
    [0.3, 0.058],
    [0.34, 0.0475],
    [0.375, 0.0432],
    [0.415, 0.0422],
    [0.465, 0.0432],
    [0.54, 0.0468],
]);
const throat = ([x, t, z]) => {
    const at = Math.max(t, 0.2215);
    return Math.hypot(x, t - at, 0.97 * (z - NECK(at))) - THROAT(at);
};

// The picture shows the head turned 47 degrees: an eye looks straight at us.
const TURN = (47 * Math.PI) / 180;
const ACROSS = [-Math.cos(TURN), 0, Math.sin(TURN)];
const OUT = [-Math.sin(TURN), 0, -Math.cos(TURN)];
const EYE = [-0.1055, 0.0995, -0.0712];
/** The lids: the skin rises round the eyes, which look more to the side. */
const LID = (() => {
    const [turn, lean] = [(65 * Math.PI) / 180, 0.47];
    const face = [-Math.sin(turn), 0, -Math.cos(turn)];
    const way = [
        ACROSS[0] * Math.cos(lean),
        -Math.sin(lean),
        ACROSS[2] * Math.cos(lean),
    ];
    const long = unit(add(way, OUT, -dot(way, face) / dot(OUT, face)));
    return {
        face,
        long,
        short: cross(long, face),
        at: [-0.1025, 0.1147, -0.0697],
        size: [0.1168, 0.064, 0.0549],
    };
})();
/** And run out along the side of the head behind them. */
const RIDGE = [
    [[-0.122, 0.1, -0.03], 0.018],
    [[-0.1, 0.115, 0.115], 0.02],
];
const lid = ([x, t, z]) => {
    const p = [-Math.abs(x), t, z];
    const q = sub(p, LID.at);
    return melt(
        0.05,
        ball(
            [dot(q, LID.long), dot(q, LID.short), dot(q, LID.face)],
            [0, 0, 0],
            LID.size
        ),
        limb(p, RIDGE[0][0], RIDGE[1][0], RIDGE[0][1], RIDGE[1][1])
    );
};
/** Everything above the collar, in [x, t, z]. */
const above = (p) => melt(0.032, melt(0.054, skull(p), throat(p)), lid(p));

// --------------------------------------------------------- its colours

const BEND = { t: 0.37, z: -0.115 };
/** Where cream ends and green begins, seen from the side. */
const BORDER = path([
    [-0.42, 0.242],
    [-0.34, 0.2417],
    [-0.3227, 0.2404],
    [-0.3, 0.2374],
    [-0.2743, 0.2335],
    [-0.2458, 0.2275],
    [-0.2205, 0.2198],
    [-0.1969, 0.2096],
    [-0.1502, 0.1851],
    [-0.0986, 0.1582],
    [-0.0707, 0.1465],
    [-0.042, 0.1364],
    [-0.0065, 0.1315],
    [0.0379, 0.1365],
    [0.0645, 0.1543],
    [0.0725, 0.1825],
    [0.0659, 0.2101],
    [0.0367, 0.2473],
    [0.0132, 0.2845],
    [-0.0035, 0.3217],
    [-0.0178, 0.3589],
    [-0.0268, 0.385],
    [-0.034, 0.42],
    [-0.035, 0.445],
    [-0.0335, 0.465],
    [-0.029, 0.49],
    [-0.0245, 0.51],
    [-0.02, 0.56],
]);
const EDGE = Array.from({ length: 161 }, (_, i) => BORDER(i / 160));
const CREAM = [...EDGE, [-0.6, 0.56], [-0.6, 0.242]];
/** How far into the cream a place is, less than nothing on the green. */
const cream = ([, t, z]) =>
    toLine([z, t], EDGE)[0] * (within([z, t], CREAM) ? 1 : -1);
const SMILE_WAY = path([
    [-0.42, 0.2646],
    [-0.34, 0.2646],
    [-0.3131, 0.2643],
    [-0.289, 0.2628],
    [-0.2608, 0.2581],
    [-0.2355, 0.2508],
    [-0.2113, 0.2422],
    [-0.1895, 0.2321],
    [-0.1676, 0.2207],
    [-0.1433, 0.207],
    [-0.1174, 0.193],
    [-0.104, 0.1862],
]);
const SMILE = Array.from({ length: 81 }, (_, i) => SMILE_WAY(i / 80));
const NOSTRIL = settle(above, [0.036, 0.2277, -0.3325]);

/**
 * Plates on the crown and the nape: places spread evenly over the skin, each
 * plate longer along the head than across it, and all of them a little bent.
 */
const platesOf = () => {
    const roll = dice(23);
    const LONG = 1.65;
    const bent = ([x, t, z]) => [
        x + 0.0032 * Math.sin(96 * t + 61 * z),
        t + 0.0032 * Math.sin(88 * z + 52 * x + 1),
        z + 0.0032 * Math.sin(97 * t - 71 * x + 2),
    ];
    /** The way along the head at a place. */
    const way = ([, t, z]) => {
        if (z <= BEND.z) return unit([0, -0.55, 0.835]);
        const far = [0, t - BEND.t, z - BEND.z];
        return unit([0, far[2], -far[1]]);
    };
    const apart = (p, q) => {
        const d = sub(p, q.p);
        const l = dot(d, q.way);
        return Math.sqrt(
            Math.max(0, dot(d, d) - l * l * (1 - 1 / (LONG * LONG)))
        );
    };
    const list = [];
    for (let i = 0; i < 4200; i++) {
        // A place anywhere round the head, brought to the skin.
        const p = settle(above, [
            roll() < 0.14 ? 0 : roll() * 0.17,
            roll() * 0.47 - 0.02,
            roll() * 0.5 - 0.27,
        ]);
        if (p[0] < 0 || (p[0] > 0 && p[0] < 0.014)) continue;
        if (cream(p) > 0.012 || Math.abs(above(p)) > 1e-3) continue;
        const one = { p, way: way(p) };
        if (list.some((q) => apart(p, q) < 0.0335)) continue;
        list.push(one);
        if (p[0]) list.push({ p: [-p[0], p[1], p[2]], way: one.way });
    }
    /**
     * How near the line between two plates is, 0 on it, and whether the
     * other plate lies behind (1) or ahead (-1).
     */
    return (place) => {
        const p = bent(place);
        let [one, two] = [null, null];
        let [a, b] = [Infinity, Infinity];
        for (const q of list) {
            if (Math.abs(p[2] - q.p[2]) > 0.09) continue;
            const d = apart(p, q);
            if (d < a) [two, b, one, a] = [one, a, q, d];
            else if (d < b) [two, b] = [q, d];
        }
        const over = sub(two.p, one.p);
        return [
            (b * b - a * a) / (2 * apart(one.p, two)),
            dot(unit(over), one.way),
        ];
    };
};

const LIGHT = studio({
    base: 0.63,
    key: 0.1,
    edge: 0.07,
    up: 0.48,
    down: 0.2,
    sharp: 2.2,
});
const even = (light, [x, y, z]) => (light([x, y, z]) + light([-x, y, z])) / 2;
/** On the chest a bib of cream runs down from the throat into the jersey. */
const BIB = curve([
    [1.6, 0.05],
    [1.8, 0.05],
    [1.83, 0.046],
    [1.86, 0.041],
    [1.88, 0.039],
]);

/**
 * Skin at a place: green, or cream with the smile in it. `high` is how high
 * it is in the file, `arm` how much it belongs to an arm.
 */
const paintOf = ({ eyeGap }) => {
    const PLATES = platesOf();
    return (p, n, open, dye, high, arm = 0) => {
        const [x, t, z] = [Math.abs(p[0]), p[1], p[2]];
        const chest = smooth(0.462, 0.5, t);
        const bib = smooth(0.485, 0.515, t);
        let into = bib < 1 ? cream(p) : 0;
        if (bib)
            into = mix(into, n[2] < 0.2 && z < 0.01 ? BIB(high) - x : -1, bib);
        const gap = t < 0.35 ? eyeGap(p) : 1;
        let green =
            mix(even(LIGHT, n), LIMB(n), arm) *
            mix(1, open, mix(0.42, DEEP_SKIN, chest));
        // Fine lines between the plates, from the brow back, gone near the
        // cream; the plate in front lies on the one behind it.
        const scaled =
            smooth(-0.285, -0.17, z) *
            smooth(-0.008, -0.04, into) *
            smooth(0.016, 0.036, gap) *
            smooth(0.35, 0.27, t);
        if (scaled > 0) {
            const [line, behind] = PLATES([x, t, z]);
            green *= 1 - 0.2 * scaled * smooth(0.0029, 0.0004, line);
            green *= 1 + 0.07 * scaled * behind * smooth(0.012, 0.0024, line);
        }
        // The lids: dark where they meet the eye, light on their backs.
        green *= 1 - 0.34 * smooth(0.0065, 0, gap);
        green *=
            1 +
            0.13 *
                smooth(0.004, 0.011, gap) *
                smooth(0.027, 0.014, gap) *
                clamp(n[1] + 0.35);
        // Nostrils.
        const hole = length(
            sub([x, t, z], NOSTRIL).map(
                (v, i) => v / [0.0062, 0.0074, 0.0085][i]
            )
        );
        green *= 1 - 0.8 * smooth(1.15, 0.8, hole);
        green *= 1 + 0.08 * smooth(1.9, 1.35, hole) * smooth(1.05, 1.35, hole);
        // A little darker along the cream.
        green *= 1 - 0.12 * smooth(-0.02, 0, into);
        green *=
            1 - 0.34 * smooth(-0.055, -0.005, into) * smooth(-0.13, -0.2, z);
        let light =
            (0.96 + 0.12 * Math.max(n[1], 0) - 0.35 * Math.max(-n[1], 0)) *
            mix(mix(0.58, 0.68, chest), 1, open);
        light *= 1 + 0.07 * smooth(0.012, 0.002, into);
        light *= 1 + 0.11 * smooth(0.32, 0.47, t);
        if (t < 0.31) {
            const [d, at] = toLine([z, t], SMILE);
            const under = t > SMILE_WAY(at)[1];
            const thin = mix(0.0012, 0.0004, smooth(0.75, 1, at));
            const fade = smooth(1, 0.93, at);
            light *= 1 - 0.6 * fade * smooth(thin + 0.0012, thin - 0.0005, d);
            light *= 1 - (under ? 0.14 : 0.05) * fade * smooth(0.014, 0.001, d);
            if (!under) light *= 1 + 0.05 * fade * smooth(0.017, 0.007, d);
        }
        // What faces up has a soft sheen.
        const sheen = 0.15 * smooth(-0.1, 1.05, n[1]) * (1 - arm) * (1 - chest);
        const mask = smooth(-0.0019, 0.0019, into);
        const [a, b, white] = [
            dye("skin", green),
            dye("leaf", light),
            dye("metal", 1.1),
        ];
        return a.map((v, i) => mix(mix(v, white[i], sheen), b[i], mask));
    };
};

// -------------------------------------------------------------- eyes

/** The outline of an eye in the picture, from its middle: right, up. */
const OUTLINE = [
    [-0.0898, -0.0433],
    [-0.0805, -0.0557],
    [-0.0557, -0.0598],
    [-0.0248, -0.0573],
    [0.0062, -0.048],
    [0.0372, -0.0341],
    [0.065, -0.0155],
    [0.082, 0.0062],
    [0.0882, 0.0279],
    [0.0836, 0.0433],
    [0.0712, 0.0542],
    [0.0464, 0.061],
    [0.0217, 0.0594],
    [-0.0062, 0.0511],
    [-0.0372, 0.0325],
    [-0.0619, 0.0093],
    [-0.0805, -0.0155],
    [-0.0882, -0.0341],
];
const PUPIL = { at: [-0.003, 0.001], high: 0.0315, wide: 0.0062 };
/** Glass: black, a lamp in its upper edge, light in its far end, and gold. */
function paintEye({ a, b, deep, dye }) {
    const l = Math.hypot(a, b) || 1;
    const upper = smooth(-0.1, 0.95, (a * -0.56 + b * 0.83) / l);
    const end = smooth(0.8, 0.99, (a * 0.95 + b * 0.31) / l);
    const inside = smooth(0.002, 0.006, deep);
    const shine = Math.max(
        0.42 * upper * inside * smooth(0.027, 0.003, deep),
        0.6 * end * inside * smooth(0.0125, 0.007, deep)
    );
    let colour = dye("frame", 0.62 + 0.25 * smooth(0.02, 0.06, b));
    const glint = dye("metal", 0.74);
    colour = colour.map((v, i) => mix(v, glint[i], shine));
    const [u, v] = [a - PUPIL.at[0], (b - PUPIL.at[1]) / PUPIL.high];
    const slit = PUPIL.wide * Math.max(0, 1 - v * v) ** 0.72 - Math.abs(u);
    const gold = dye(
        "button",
        mix(0.64, 1.03, smooth(0, 0.0045, slit)) * (1 + 0.12 * v)
    );
    const mask = Math.abs(v) < 1 ? smooth(-0.0009, 0.0009, slit) : 0;
    return colour.map((c, i) => mix(c, gold[i], mask));
}

// -------------------------------------------------------------- tail

/** The way of the tail out of the seat of the trousers. */
const TAIL = path([
    [0, 1.135, -0.02],
    [0, 1.1, 0.05],
    [-0.008, 1.037, 0.15],
    [-0.045, 0.95, 0.235],
    [-0.115, 0.89, 0.295],
    [-0.2, 0.888, 0.335],
    [-0.265, 0.942, 0.35],
    [-0.296, 1.022, 0.345],
    [-0.3, 1.098, 0.33],
    [-0.314, 1.158, 0.318],
    [-0.35, 1.194, 0.31],
]);
const TAIL_THICK = curve([
    [0, 0.048],
    [0.2, 0.0425],
    [0.4, 0.0345],
    [0.55, 0.0285],
    [0.7, 0.0215],
    [0.85, 0.013],
    [0.95, 0.0065],
    [1, 0.0022],
]);

export const reed = {
    look,
    shape: { above, throat, middle: NECK },
    lay: {
        start: -0.31,
        bend: BEND,
        core: [0.236, 0.165],
        heart: [0.205, 0.115],
        nose: { t: 0.152, edge: -0.351, size: [0.15, 0.155] },
        /** The head ends here, and the body there; rings join them. */
        jaw: 0.365,
        root: 0.462,
        /** The neck is on the sheet down to here, in the jersey. */
        collar: 0.535,
    },
    eye: {
        at: EYE,
        turn: TURN,
        outline: OUTLINE,
        size: [0.188, 0.13],
        lean: 0,
        middle: [0, 0],
        on: above,
        back: -0.07,
        /** How it bulges: how far in from its rim, and how far out. */
        rise: [[0.0025, 0.0055], [0.017, 0.015], [0.036, 0.0205], 0.0225],
        paint: paintEye,
    },
    split: { at: [0, 0, 0], wide: 1 },
    paintOf,
    tail: {
        way: TAIL,
        thick: TAIL_THICK,
        rows: [
            0.04, 0.195, 0.265, 0.355, 0.425, 0.485, 0.54, 0.595, 0.645, 0.705,
            0.775, 0.915, 0.95,
        ],
    },
};
