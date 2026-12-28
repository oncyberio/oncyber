// Onyx, a black mamba, measured off the concept picture: a wide head with
// large plates on the crown, black eyes with a slit of gold under heavy
// brows, a pale lip and throat, and a thin tail that curls up behind the left
// leg. The measures are the ones of snake.mjs.
import { studio } from "./bake.mjs";
import { DEEP_SKIN, LIMB } from "./body.mjs";
import { skullOf } from "./snake.mjs";
import {
    add,
    clamp,
    curve,
    length,
    limb,
    melt,
    mix,
    path,
    slope,
    smooth,
    sub,
} from "./maths.mjs";

const look = {
    id: "onyx",
    name: "Onyx",
    dyes: {
        skin: "413e43",
        leaf: "8d8789",
        leaf2: "1d1b20",
        frame: "141217",
        glass: "e9e7e6",
        button: "f0ab1e",
        stripe: "6b4aa0",
        shirt: "232127",
        pants: "232127",
        trim: "d8a13a",
        mark: "d8a13a",
    },
    /** Shorts to the knee, white sleeves on the knees and the right arm. */
    hem: 0.665,
    cuff: false,
    legs: [
        {
            rows: [
                [0.735, 0.0036],
                [0.625, 0.0062],
                [0.56, 0.0056],
                [0.492, 0.0036],
            ],
            dye: "sock",
            pale: true,
        },
    ],
    sleeve: {
        side: 1,
        rows: [
            [0.185, 0.0036],
            [0.315, 0.0032],
            [0.375, 0.003],
            [0.435, 0.0032],
            [0.495, 0.003],
            [0.56, 0.003],
            [0.7, 0.003],
            [0.8, 0.0034],
        ],
        dye: "sock",
        pale: true,
        print: 0.63,
        logo: "mark",
    },
    /** Beside the hem of the left leg, slanted. */
    number: { text: "24", high: 0.026, low: 0.062, lean: 0.16 },
    lining: "stripe",
    /** Its eyes are this far below the top of its head. */
    eyes: 0.158,
    half: 412,
};

// ---------------------------------------------------------- the shape

/**
 * The picture looks up at the head a little: what is nearer looks higher in
 * it. Heights are read off the picture, and lie lower than that by this much
 * for every unit ahead.
 */
const VIEW = 0.05;
const read = (points) => curve(points.map(([z, t]) => [z, t - VIEW * z]));

const LOW = read([
    [-0.33, 0.3],
    [-0.25, 0.3],
    [-0.21, 0.295],
    [-0.17, 0.287],
    [-0.13, 0.277],
    [-0.09, 0.268],
    [-0.04, 0.262],
    [0.02, 0.255],
    [0.05, 0.25],
    [0.2, 0.24],
]);
/** Half its width, its top line and its under line, from snout to crown. */
const skull = skullOf({
    wide: curve([
        [-0.33, 0.049],
        [-0.3, 0.0505],
        [-0.25, 0.057],
        [-0.21, 0.077],
        [-0.17, 0.102],
        [-0.13, 0.131],
        [-0.09, 0.16],
        [-0.04, 0.178],
        [0.02, 0.1825],
        [0.1, 0.176],
        [0.2, 0.15],
    ]),
    high: read([
        [-0.33, 0.268],
        [-0.3, 0.25],
        [-0.26, 0.225],
        [-0.2, 0.175],
        [-0.15, 0.125],
        [-0.1, 0.078],
        [-0.05, 0.04],
        [0, 0.014],
        [0.05, 0.0045],
        [0.08, 0.004],
    ]),
    low: LOW,
    front: { z: -0.262, reach: 0.058 },
    rear: { z: 0.05, reach: 0.158 },
    full: [2, 2],
});
/** The neck: its middle, half its width and how deep it is for that. */
const NECK = curve([
    [0.2035, 0.037],
    [0.282, 0.011],
    [0.322, -0.002],
    [0.357, -0.0105],
    [0.387, -0.0135],
    [0.427, -0.0115],
    [0.472, -0.0045],
    [0.522, 0.0045],
]);
const THROAT = curve([
    [0.2035, 0.118],
    [0.237, 0.107],
    [0.257, 0.09],
    [0.29, 0.076],
    [0.316, 0.067],
    [0.35, 0.06],
    [0.38, 0.055],
    [0.42, 0.0505],
    [0.522, 0.0495],
]);
const DEPTH = curve([
    [0.2035, 0.72],
    [0.29, 0.76],
    [0.35, 0.86],
    [0.42, 0.96],
    [0.522, 1],
]);
const throat = ([x, t, z]) => {
    const at = Math.max(t, 0.2235);
    const w = THROAT(at);
    const d = w * DEPTH(at);
    return (Math.hypot(x / w, (t - at) / w, (z - NECK(at)) / d) - 1) * d;
};
/** The brows: a heavy edge from the bridge of the nose out over the eye. */
const BROW = [
    [[0.05, 0.1875, -0.183], 0.017],
    [[0.125, 0.0845, -0.06], 0.0115],
];
const brow = ([x, t, z]) =>
    limb([Math.abs(x), t, z], BROW[0][0], BROW[1][0], BROW[0][1], BROW[1][1]);
const above = (p) => melt(0.034, melt(0.026, skull(p), brow(p)), throat(p));

// --------------------------------------------------------- its colours

const BEND = { t: 0.352, z: -0.115 };
/** The line of the mouth in the picture: its height by the way out from the
 * middle. What is under it is pale, */
const MOUTH = curve([
    [0, 0.2945],
    [0.0127, 0.294],
    [0.0299, 0.2866],
    [0.0478, 0.2716],
    [0.0604, 0.2567],
    [0.0776, 0.2418],
    [0.1022, 0.2269],
    [0.1216, 0.212],
    [0.15, 0.19],
]);
/** and as far back as this line, seen from the side. */
const CORNER = read([
    [-0.33, 0.1],
    [-0.16, 0.17],
    [-0.13, 0.2065],
    [-0.105, 0.2235],
    [-0.075, 0.2325],
    [-0.05, 0.245],
    [-0.02, 0.265],
    [0.01, 0.293],
    [0.1, 0.4],
]);
/** Under this line all is pale: the underside of the jaw. */
const UNDER = curve([
    [-0.33, 0.303],
    [-0.31, 0.2955],
    [-0.28, 0.284],
    [-0.21, 0.262],
    [-0.17, 0.245],
    [-0.13, 0.23],
]);
const mouthAt = ([x, t, z]) =>
    t + VIEW * z - Math.min(MOUTH(Math.abs(x)), UNDER(z));
/** Half the width of the pale throat, by height. */
const BIB = curve([
    [0.25, 0.1],
    [0.27, 0.08],
    [0.287, 0.0635],
    [0.303, 0.0535],
    [0.32, 0.0465],
    [0.335, 0.0433],
    [0.37, 0.0395],
    [0.42, 0.038],
    [0.5, 0.04],
    [0.56, 0.044],
]);
/** How far into the pale a place is, less than nothing on the black. */
const pale = ([x, t, z]) => {
    // The lip and the chin, as far down as the head goes there, then the bib.
    const lip = Math.min(
        melt(0.012, mouthAt([x, t, z]), t - CORNER(z)),
        LOW(z) + 0.006 - t
    );
    const front = z > -0.13 && z < NECK(clamp(t, 0.2035, 0.522)) - 0.004;
    const bib =
        t > 0.25 && front
            ? melt(
                  0.012,
                  BIB(clamp(t, 0.25, 0.56)) - Math.abs(x),
                  t < 0.36 ? t - CORNER(z) : 1
              )
            : -1;
    return Math.max(lip, bib);
};

/** Plates on the crown: six sides each, laid out flat over the head. */
const HEART = [0.14, -0.045];
const LINE = (() => {
    // Its middle line from the nose over the crown to the nape, by the way it
    // has turned, seen from its heart.
    const list = [];
    let [far, last] = [0, null];
    for (let i = 0; i <= 120; i++) {
        const turn = -1.75 + (i / 120) * 4;
        const way = [0, -Math.cos(turn), Math.sin(turn)];
        let r = 0.5;
        for (let k = 0; k < 60; k++)
            r -= 0.7 * skull(add([0, ...HEART], way, r));
        const p = add([0, ...HEART], way, r);
        if (last) far += length(sub(p, last));
        list.push([turn, far]);
        last = p;
    }
    return curve(list);
})();
const SIDE = 0.0575;
const plates = ([x, t, z]) => {
    const u = 0.172 * Math.asin(clamp(Math.abs(x) / 0.184));
    const v = 1.055 * (LINE(Math.atan2(z - HEART[1], HEART[0] - t)) - FIRST);
    const [across, down] = [1.5 * SIDE, Math.sqrt(3) * SIDE];
    let [a, b] = [Infinity, Infinity];
    let [one, two] = [null, null];
    const column = Math.round(u / across);
    for (let i = column - 1; i <= column + 1; i++) {
        const off = (Math.abs(i) % 2) / 2;
        const row = Math.round(v / down - off);
        for (let j = row - 1; j <= row + 1; j++) {
            const c = [i * across, (j + off) * down];
            const d = Math.hypot(u - c[0], v - c[1]);
            if (d < a) [two, b, one, a] = [one, a, c, d];
            else if (d < b) [two, b] = [c, d];
        }
    }
    const between = Math.hypot(one[0] - two[0], one[1] - two[1]);
    return [(b * b - a * a) / (2 * between), a];
};
/** Where the middle of one plate is, on the forehead. */
const FIRST = LINE(Math.atan2(-0.1205 - HEART[1], HEART[0] - 0.0996));

const LIGHT = studio({
    base: 0.62,
    key: 0.12,
    edge: 0.1,
    up: 0.5,
    down: 0.22,
    sharp: 2.2,
});
const even = (light, [x, y, z]) => (light([x, y, z]) + light([-x, y, z])) / 2;

/** Skin at a place: black with plates, or pale on the lip and the throat. */
const paintOf =
    ({ eyeGap }) =>
    (p, n, open, dye, _, arm = 0) => {
        const [x, t, z] = [Math.abs(p[0]), p[1], p[2]];
        const chest = smooth(0.444, 0.482, t);
        const into = pale([x, t, z]);
        const gap = t < 0.33 ? eyeGap(p) : 1;
        let dark =
            mix(even(LIGHT, n), LIMB(n), arm) *
            mix(1, open, mix(0.5, DEEP_SKIN, chest));
        // Lines between the plates, gone at the brow and before the nose.
        const plated =
            smooth(-0.215, -0.17, z) *
            smooth(0.012, 0.045, gap) *
            smooth(
                0.016,
                -0.016,
                x - mix(0.148, 0.095, smooth(0.16, 0.25, t))
            ) *
            smooth(0.28, 0.21, t);
        if (plated > 0) {
            // The mesh cuts corners: the lines are drawn on the round head.
            const on = add([x, t, z], slope(above, p), -above(p));
            const [line, off] = plates(on);
            dark *= 1 - 0.4 * plated * smooth(0.0021, 0.0004, line);
            dark *=
                1 +
                0.09 *
                    plated *
                    smooth(0.0026, 0.006, line) *
                    smooth(0.02, 0.006, line);
            dark *= 1 - 0.05 * plated * smooth(0.02, 0.05, off);
        }
        // Dark where the skin meets an eye.
        dark *= 1 - 0.55 * smooth(0.007, 0, gap);
        dark *= 1 - 0.2 * smooth(0.03, 0.004, gap);
        const hole = (() => {
            const d = sub([x, t, z], NOSTRIL);
            const [a, b] = [d[0] * 0.86 + d[1] * 0.5, d[1] * 0.86 - d[0] * 0.5];
            return Math.hypot(a / 0.0042, b / 0.0078, d[2] / 0.012);
        })();
        dark *= 1 - 0.85 * smooth(1.15, 0.8, hole);
        // The mouth: a thin dark line above the lip.
        const mouth = mouthAt([x, t, z]);
        const talk = smooth(-0.12, -0.17, z) * (t < 0.325 ? 1 : 0);
        dark *= 1 - 0.5 * talk * smooth(-0.004, 0, mouth);
        let light =
            (0.9 + 0.2 * Math.max(n[1], 0) - 0.42 * Math.max(-n[1], 0)) *
            mix(0.52, 1, open);
        light *= 1 - 0.45 * talk * smooth(0.0022, 0, mouth);
        // A sheen of purple on the sides of the head, where it faces up.
        const sheen =
            0.46 *
            smooth(0.4, 0.95, Math.abs(n[0])) *
            smooth(-0.3, 0.4, n[1]) *
            smooth(0.004, 0.03, gap) *
            smooth(0.23, 0.13, t) *
            (1 - arm);
        const mask = smooth(-0.0016, 0.0016, into);
        const [a, b, c] = [
            dye("skin", dark),
            dye("leaf", light),
            dye("stripe", 0.55 + 0.5 * dark),
        ];
        return a.map((v, i) => mix(mix(v, c[i], sheen), b[i], mask));
    };

// -------------------------------------------------------------- eyes

/** The place on the skull that is seen there from straight ahead. */
const seen = (x, t) => {
    let z = -0.4;
    for (let i = 0; i < 400; i++)
        z += 0.5 * Math.max(skull([x, t - VIEW * z, z]), 0);
    return [x, t - VIEW * z, z];
};
const EYE = seen(-0.105, 0.158);
const NOSTRIL = seen(0.0237, 0.2712);
const TURN = (42 * Math.PI) / 180;
/** The outline in the picture, seen from straight ahead: right, up. */
const SEEN = [
    [0.0444, 0.0515],
    [0.0526, 0.0392],
    [0.05, 0.0205],
    [0.0407, -0.0019],
    [0.0257, -0.0224],
    [0.0071, -0.0373],
    [-0.0134, -0.0466],
    [-0.0358, -0.0515],
    [-0.0489, -0.0504],
    [-0.0526, -0.0448],
    [-0.0433, -0.028],
    [-0.0284, -0.0056],
    [-0.0097, 0.0168],
    [0.009, 0.0336],
    [0.0257, 0.0466],
    [0.0369, 0.0515],
];
/** The same on the skin, as the eye itself looks. */
const OUTLINE = SEEN.map(([a, b]) => {
    const q = sub(seen(-0.105 - a, 0.158 - b), EYE);
    return [-Math.cos(TURN) * q[0] + Math.sin(TURN) * q[2], -q[1]];
});
const SLIT = { x: -0.0957, t: 0.1688, high: 0.0219, wide: 0.0056 };
/** Glass: black, purple light in its outer corner, and a slit of gold. */
function paintEye({ deep, p, dye }) {
    // As the picture has it: right and up from the middle, seen from ahead.
    const [x, t] = [-p[0], p[1] + VIEW * p[2]];
    const [a, b] = [-0.105 - x, 0.158 - t];
    const inside = smooth(0.001, 0.005, deep);
    const corner = smooth(0.012, 0.05, a * 0.55 + b * 0.75);
    const shine = corner * inside * smooth(0.024, 0.004, deep);
    let colour = dye("frame", 0.72 + 0.5 * corner);
    const [violet, white] = [dye("stripe", 0.95), dye("sock", 0.8)];
    colour = colour.map((v, i) =>
        mix(mix(v, violet[i], 0.5 * shine), white[i], 0.42 * shine * shine)
    );
    const [u, v] = [x - SLIT.x, (t - SLIT.t) / SLIT.high];
    const wide = SLIT.wide * Math.max(0, 1 - v * v) ** 0.8;
    const slit = Math.abs(v) < 1 ? wide - Math.abs(u) : -1;
    // It glows a little.
    const glow =
        0.22 * smooth(1, 0, Math.hypot(u / 0.02, (t - SLIT.t) / 0.036)) ** 2;
    const gold = dye("button", mix(0.72, 1.12, smooth(0, 0.004, slit)));
    const mask = Math.max(glow, smooth(-0.0011, 0.0011, slit));
    return colour.map((c, i) => mix(c, gold[i], mask));
}

// -------------------------------------------------------------- tail

export const onyx = {
    look,
    shape: { above, throat, middle: NECK },
    lay: {
        start: -0.3,
        bend: BEND,
        core: [0.29, 0.165],
        heart: [0.187, 0.115],
        nose: { t: 0.245, edge: -0.34, size: [0.085, 0.105] },
        /** The head ends here, and the body there; rings join them. */
        jaw: 0.347,
        root: 0.444,
        /** The neck is on the sheet down to here, in the jersey. */
        collar: 0.517,
    },
    eye: {
        at: EYE,
        turn: TURN,
        outline: OUTLINE,
        /** It lies aslant on the sheet, for finer lines. */
        size: [0.213, 0.057],
        lean: 0.56,
        middle: [0, -0.0085],
        fine: true,
        on: skull,
        back: -0.07,
        /** How it bulges: how far in from its rim, and how far out. */
        rise: [[0.002, 0.0022], [0.014, 0.0078], [0.029, 0.0112], 0.0125],
        paint: paintEye,
    },
    split: { at: [0, 0.038, 0.012], wide: 0.68 },
    paintOf,
    /** The way of the tail out of the seat of the trousers. */
    tail: {
        way: path([
            [0, 1.125, -0.03],
            [0, 1.11, 0.06],
            [-0.01, 1.04, 0.15],
            [-0.055, 0.925, 0.225],
            [-0.14, 0.84, 0.285],
            [-0.24, 0.805, 0.325],
            [-0.333, 0.821, 0.345],
            [-0.39, 0.89, 0.35],
            [-0.414, 0.99, 0.345],
            [-0.389, 1.082, 0.34],
            [-0.345, 1.153, 0.335],
            [-0.328, 1.214, 0.33],
            [-0.35, 1.262, 0.325],
            [-0.39, 1.284, 0.322],
            [-0.43, 1.29, 0.32],
        ]),
        thick: curve([
            [0, 0.034],
            [0.3, 0.0325],
            [0.45, 0.03],
            [0.6, 0.0245],
            [0.72, 0.0185],
            [0.83, 0.0135],
            [0.92, 0.0085],
            [0.97, 0.0045],
            [1, 0.0012],
        ]),
        rows: [
            0.08, 0.135, 0.185, 0.27, 0.34, 0.4, 0.46, 0.51, 0.55, 0.59, 0.645,
            0.7, 0.75, 0.865, 0.895, 0.93, 0.96,
        ],
    },
};
