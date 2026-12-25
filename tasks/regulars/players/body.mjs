// The body under the clothes: chest and shoulders, long arms, hands with
// long fingers, bare shins. All measures are units of the avatar files for
// the tall build; `refit` in players.mjs takes them to another player's.
import { goesWith } from "./figure.mjs";
import { studio } from "./bake.mjs";
import {
    add,
    ball,
    cross,
    curve,
    dot,
    length,
    limb,
    melt,
    mix,
    slope,
    smooth,
    sub,
    unit,
} from "./maths.mjs";
import { cutOf, fewer, skinOf, zip } from "./sculpt.mjs";

/** How much of the shadow falls on skin. */
export const DEEP_SKIN = 0.46;
/** Arms hang: what is up when they are held out is their outer side. */
export const LIMB = studio({
    base: 0.8,
    key: 0.19,
    edge: 0.06,
    up: 0.12,
    down: 0.2,
    sharp: 2.4,
});

// ------------------------------------------------------ chest and neck

/** Half the width of the trunk by height, half its depth, and its middle. */
export const WIDE = curve([
    [1.36, 0.118],
    [1.5, 0.12],
    [1.6, 0.125],
    [1.68, 0.132],
    [1.74, 0.1395],
    [1.78, 0.144],
    [1.8, 0.143],
    [1.815, 0.1355],
    [1.83, 0.115],
    [1.845, 0.0855],
    [1.858, 0.063],
    [1.875, 0.0455],
    [1.9, 0.0365],
    [1.94, 0.0328],
    [2.02, 0.032],
]);
export const DEEP = curve([
    [1.36, 0.078],
    [1.5, 0.08],
    [1.6, 0.084],
    [1.68, 0.086],
    [1.74, 0.0795],
    [1.78, 0.0695],
    [1.8, 0.063],
    [1.815, 0.0575],
    [1.83, 0.0525],
    [1.845, 0.0475],
    [1.858, 0.0435],
    [1.875, 0.0395],
    [1.9, 0.0355],
    [1.94, 0.0328],
    [2.02, 0.032],
]);
export const BACK = curve([
    [1.36, 0.002],
    [1.7, 0.004],
    [1.8, 0.009],
    [1.86, 0.006],
    [1.93, -0.008],
    [2.03, -0.03],
]);

/** The trunk at an angle (0 ahead, a quarter turn to its right) and height. */
export const trunk = (angle, y, out = 0, wide = WIDE, deep = DEEP) => [
    Math.sin(angle) * (wide(y) + out),
    y,
    BACK(y) - Math.cos(angle) * (deep(y) + out),
];
export function trunkFace(angle, y, wide = WIDE, deep = DEEP) {
    const e = 0.004;
    const a = trunk(angle + 0.02, y, 0, wide, deep);
    const b = trunk(angle - 0.02, y, 0, wide, deep);
    const c = trunk(angle, y + e, 0, wide, deep);
    const d = trunk(angle, y - e, 0, wide, deep);
    const u = a.map((v, i) => v - b[i]);
    const w = c.map((v, i) => v - d[i]);
    const n = unit([
        u[1] * w[2] - u[2] * w[1],
        u[2] * w[0] - u[0] * w[2],
        u[0] * w[1] - u[1] * w[0],
    ]);
    return n[0] * Math.sin(angle) - n[2] * Math.cos(angle) < 0
        ? n.map((v) => -v)
        : n;
}

/**
 * The bones a place on the trunk or a shoulder goes with; cloth does not
 * `follow` an arm as far as skin does.
 */
export function trunkBones([x, y], reach, follow = 1) {
    const side = x < 0 ? "left" : "right";
    const spine = smooth(1.24, 1.42, y);
    const chest = smooth(1.38, 1.56, y);
    const upper = smooth(1.5, 1.68, y);
    const neck = smooth(1.84, 1.9, y);
    const head = smooth(1.91, 1.99, y);
    // The tops of the shoulders go up with the arms, and round the joint the
    // skin turns with them: above it sooner than under the arm.
    const cap = smooth(0.075, 0.16, Math.abs(x)) * smooth(1.68, 1.79, y) * 0.8;
    const past = (Math.abs(x) - reach.half) * 0.86 + (y - reach.height) * 0.4;
    const arm = smooth(-0.022, 0.058, past) * smooth(1.6, 1.7, y) * follow;
    const body = 1 - arm;
    return goesWith(
        [side + "UpperArm", arm],
        ["hips", body * (1 - spine)],
        ["spine", body * spine * (1 - chest)],
        ["chest", body * chest * (1 - upper)],
        ["upperChest", body * upper * (1 - neck) * (1 - cap)],
        [side + "Shoulder", body * upper * (1 - neck) * cap],
        ["neck", body * neck * (1 - head)],
        ["head", body * head]
    );
}

/** The trunk as a soft shape, from its three curves. */
const TABLE = Array.from({ length: 361 }, (_, i) => {
    const y = 1.35 + i * 0.002;
    const e = 0.001;
    const rise = (f) => (f(y + e) - f(y - e)) / (2 * e);
    return [WIDE(y), DEEP(y), BACK(y), rise(WIDE), rise(DEEP), rise(BACK)];
});
function trunkShape([x, y, z]) {
    const at = Math.min(359.999, Math.max(0, (y - 1.35) / 0.002));
    const [a, b] = [TABLE[at | 0], TABLE[(at | 0) + 1]];
    const [w, d, m, dw, dd, dm] = a.map((v, i) => mix(v, b[i], at % 1));
    const q = Math.max(Math.hypot(x / w, (z - m) / d), 1e-4);
    const across = x / (w * w) / q;
    const ahead = (z - m) / (d * d) / q;
    const up =
        -(x * across * (dw / w)) - (z - m) * ahead * (dd / d) - ahead * dm;
    return (
        (q - 1) / Math.max(Math.hypot(across, up, ahead), 1 / Math.max(w, d))
    );
}

// ------------------------------------------------------- arms and hands

/** How thick an arm is, from the shoulder joint out to the wrist. */
const ARM = curve([
    [-0.06, 0.03],
    [-0.02, 0.0375],
    [0.02, 0.0385],
    [0.08, 0.0358],
    [0.2, 0.0316],
    [0.36, 0.0288],
    [0.46, 0.0281],
    [0.58, 0.0273],
    [0.72, 0.0244],
    [0.8, 0.0229],
    [0.84, 0.0227],
]);
const ARM_ROWS = [0.19, 0.315, 0.375, 0.435, 0.495, 0.56, 0.7];
/** The arm is skin of its own from here on, and the hand from there. */
const ELBOW = 0.125;
const SHOULDER_ENDS = 0.092;
const HAND_STARTS = 0.045;
const FINGERS = ["Index", "Middle", "Ring", "Little"];

/** One hand, held out to its right: its joints, and its soft shape. */
function handOf(skeleton) {
    const wrist = skeleton.at("rightHand");
    const from = (name) => sub(skeleton.at("right" + name), wrist);
    const far = skeleton.reach.tip - Math.abs(wrist[0]);
    const long = { Index: 0.965, Middle: 1, Ring: 0.955, Little: 0.845 };
    const fingers = FINGERS.map((name) => {
        const joints = ["Proximal", "Intermediate", "Distal"].map((s) =>
            from(name + s)
        );
        const thick = name === "Little" ? 0.0109 : 0.0122;
        return {
            name,
            joints,
            tip: [far * long[name], joints[2][1], joints[2][2] * 1.05],
            r: [thick, thick, thick * 0.97, thick * 0.92],
        };
    });
    const joints = ["Proximal", "Intermediate", "Distal"].map((s) =>
        from("Thumb" + s)
    );
    const way = unit(sub(joints[2], joints[1]));
    const thumb = {
        name: "Thumb",
        joints,
        tip: add(joints[2], way, 0.049),
        r: [0.0185, 0.0158, 0.0152, 0.0136],
    };
    const bone = ({ joints: [a, b, c], tip, r }) => {
        const end = add(tip, unit(sub(tip, c)), -r[3]);
        return (p) =>
            Math.min(
                limb(p, a, b, r[0], r[1]),
                limb(p, b, c, r[1], r[2]),
                limb(p, c, end, r[2], r[3])
            );
    };
    const [first, , , last] = fingers.map((f) => f.joints[0]);
    const mid = (first[2] + last[2]) / 2;
    const half = (last[2] - first[2]) / 2;
    const knuckles = fingers[1].joints[0][0];
    const wristR = ARM(skeleton.reach.arm);
    // A flat palm that gets thinner towards the knuckles, so the fingers
    // come out of it without a step; the thumb has a root of its own.
    const thick = curve([
        [-0.5, wristR],
        [0, wristR],
        [0.4, 0.0208],
        [0.8, 0.0166],
        [1, 0.0129],
    ]);
    const wide = curve([
        [-0.5, wristR],
        [0, wristR * 1.04],
        [0.45, half * 0.72 + 0.0115],
        [0.8, half + 0.0108],
        [1, half + 0.0096],
    ]);
    const root = (p) =>
        limb(p, [-0.004, -0.001, -0.004], joints[0], 0.0165, 0.0174);
    const palm = (p) => {
        const s = p[0] / knuckles;
        const [t, w] = [thick(s), wide(s)];
        const [y, z] = [
            Math.abs(p[1]) / t,
            Math.abs(p[2] - mid * smooth(-0.1, 0.9, s)) / w,
        ];
        const flat = 2 + 3 * smooth(0.1, 0.9, s);
        const d = ((y ** flat + z ** flat) ** (1 / flat) - 1) * t;
        return melt(0.02, Math.max(d, p[0] - knuckles - 0.003), root(p));
    };
    const all = [...fingers, thumb].map(bone);
    const shape = (p) =>
        melt(0.014, palm(p), Math.min(...all.map((f) => f(p))));
    return { wrist, fingers, thumb, palm, shape, knuckles };
}

/** The bones a place on the right hand goes with, or on one of its fingers. */
function handBones(p, { fingers, thumb, knuckles }, finger = null) {
    const wrist = smooth(-0.026, 0.026, p[0]);
    // The nearest finger, and how far along it.
    const near = (f) => {
        const line = [...f.joints, f.tip];
        let best = [Infinity, 0];
        for (let i = 0; i < 3; i++) {
            const ab = sub(line[i + 1], line[i]);
            const t = Math.max(
                0,
                Math.min(1, dot(sub(p, line[i]), ab) / dot(ab, ab))
            );
            const d = length(sub(p, add(line[i], ab, t)));
            if (d < best[0]) best = [d, i + t];
        }
        // How far along the line of its first bone, also before it starts.
        const ab = sub(line[1], line[0]);
        const t = dot(sub(p, line[0]), ab) / dot(ab, ab);
        return { d: best[0], along: t < 0 ? t : best[1] };
    };
    const { f, along } = finger
        ? { f: finger, ...near(finger) }
        : [...fingers, thumb]
              .map((f) => ({ f, ...near(f) }))
              .reduce((a, b) => (b.d / b.f.r[0] < a.d / a.f.r[0] ? b : a));
    const isThumb = f === thumb;
    const [one, two, three] = ["Proximal", "Intermediate", "Distal"].map(
        (s) => "right" + f.name + s
    );
    // The palm keeps still under the knuckles; only the thumb takes it along.
    const base = isThumb
        ? smooth(-0.7, 0.35, along) * (finger ? 1 : 0.8)
        : finger
        ? smooth(-0.12, 0.2, along)
        : 0.4 *
          smooth(-0.05, 0.4, along) *
          smooth(knuckles * 0.8, knuckles, p[0]);
    const second = finger ? smooth(0.78, 1.22, along) : 0;
    const third = smooth(1.78, 2.22, along);
    const own = wrist * base;
    return goesWith(
        ["rightLowerArm", 1 - wrist],
        ["rightHand", wrist - own],
        [one, own * (1 - second)],
        [two, own * second * (1 - third)],
        [three, own * third]
    );
}

/** A finger: rings round its bones, close at the joints, and a round end. */
function fingerRings({ joints: [a, b, c], tip, r }, around) {
    const end = unit(sub(tip, c));
    const rows = [
        // It starts well inside the palm, on the way from the wrist.
        [add(a, unit(a), -0.03), a, r[0]],
        [add(a, sub(b, a), 0.42), sub(b, a), r[0] * 0.98],
        [b, sub(c, a), r[1] * 1.03],
        [c, sub(tip, b), r[2] * 1.02],
        [add(tip, end, -r[3] * 1.05), end, r[3]],
        [add(tip, end, -r[3] * 0.32), end, r[3] * 0.72],
    ];
    return rows.map(([middle, way, thick]) => {
        const w = unit(way);
        const side = unit(cross(w, [0, 1, 0]));
        const up = cross(side, w);
        return Array.from({ length: around }, (_, k) => {
            const t = ((k + 0.5) / around) * Math.PI * 2;
            return add(
                add(middle, side, Math.cos(t) * thick),
                up,
                Math.sin(t) * thick
            );
        });
    });
}

/**
 * The trunk and the arms where they leave it, as one soft shape; with a neck
 * other than the plain one, if a head brings it.
 */
export function bodyOf(skeleton, neck = null) {
    const { half } = skeleton.reach;
    const [, Y, Z] = skeleton.at("rightUpperArm");
    const from = [half - 0.03, Y - 0.002, Z];
    const to = [half + 0.2, Y, Z];
    return ([x, y, z]) => {
        const p = [Math.abs(x), y, z];
        const plain = melt(
            0.05,
            trunkShape(p),
            limb(p, from, to, ARM(-0.03), ARM(0.2))
        );
        return neck && y > 1.76 ? melt(0.024, plain, neck.shape(p)) : plain;
    };
}

/** Where the chest is on the sheet: seen from ahead, then from behind. */
const TRUNK = {
    x: 706,
    y: 486,
    width: 146,
    gap: 22,
    height: 156,
    low: 1.555,
    high: 2.02,
};

/**
 * All the skin the clothes leave bare above the waist, up to where the neck
 * `ends`; what is `covered` is left out. The chest, the neck and the
 * shoulders are painted, `colour` says how; arms and hands are lit in their
 * corners, which is enough for shapes that thin.
 */
export function buildSkin(
    mesh,
    skeleton,
    { body, colour, covered = () => false, ends = TRUNK.high, dye = "skin" }
) {
    const { half } = skeleton.reach;
    const [, Y, Z] = skeleton.at("rightUpperArm");
    const reach = { half, height: Y };
    const edge = half + SHOULDER_ENDS;
    const trunkSkin = fewer(
        skinOf(body, [0, TRUNK.low, -0.13], [edge, ends, 0.13], 0.0065),
        214,
        {
            // Places enough over the joint for a round shoulder.
            reach: ([x, y]) =>
                y > Y + 0.004 && x > half - 0.028 && x < half + 0.066
                    ? 0.0285
                    : x > half - 0.07 && y > 1.68
                    ? 0.05
                    : 0.11,
            along: ([x]) => (x > edge - 0.001 ? 0.0275 : 0.09),
            matters: ([x, y]) =>
                y > 1.83 ? 2.4 : y > 1.7 ? (x > 0.1 ? 1.6 : 1.2) : 0.35,
        }
    );
    const hand = handOf(skeleton);
    const palmSkin = fewer(
        skinOf(
            hand.palm,
            [-HAND_STARTS, -0.06, -0.08],
            [hand.knuckles + 0.03, 0.04, 0.075],
            0.0034
        ),
        100,
        { reach: () => 0.05, along: () => 0.0185 }
    );
    const other = (skin, side) =>
        side > 0
            ? skin
            : skin.map(([name, w]) => [name.replace(/^right/, "left"), w]);
    for (const side of [1, -1]) {
        const turn = (p) => [p[0] * side, p[1], p[2]];
        /** Seen in a mirror, a triangle goes round the other way. */
        const round = ([a, b, c]) => (side > 0 ? [a, b, c] : [a, c, b]);
        // The chest: every place once for each way it is seen.
        const seen = [new Map(), new Map()];
        const away = trunkSkin.p.map((p) => slope(body, p, 2e-4));
        const place = (v, back) => {
            const p = trunkSkin.p[v];
            if (!seen[back].has(v))
                seen[back].set(
                    v,
                    mesh.vertex(
                        turn(p),
                        turn(away[v]),
                        other(trunkBones(p, reach), side),
                        {
                            at: [
                                TRUNK.x +
                                    back * (TRUNK.width + TRUNK.gap) +
                                    (p[0] / edge) * TRUNK.width,
                                TRUNK.y +
                                    ((TRUNK.high - p[1]) /
                                        (TRUNK.high - TRUNK.low)) *
                                        TRUNK.height,
                            ],
                        }
                    )
                );
            return seen[back].get(v);
        };
        for (const t of trunkSkin.tris) {
            const back =
                away[t[0]][2] + away[t[1]][2] + away[t[2]][2] > 0 ? 1 : 0;
            if (t.every((v) => covered(trunkSkin.p[v]))) continue;
            mesh.tri(...round(t.map((v) => place(v, back))), "trunk");
        }
        // The hand: a palm, and five fingers that start inside of it.
        const lit = { dye, light: LIMB, deep: DEEP_SKIN };
        const put = (p, finger, paint = lit) =>
            mesh.vertex(
                turn(add(hand.wrist, p)),
                turn(slope(hand.shape, p, 2e-4)),
                other(handBones(p, hand, finger), side),
                paint
            );
        const name = palmSkin.p.map((p) => put(p, null));
        palmSkin.tris.forEach((t) => mesh.tri(...round(t.map((v) => name[v]))));
        const hands = mesh.tris.length;
        for (const finger of [...hand.fingers, hand.thumb]) {
            const rings = fingerRings(
                finger,
                finger.name === "Little" ? 5 : 6
            ).map((ring, i) =>
                ring.map((p) =>
                    put(
                        p,
                        finger,
                        i ? lit : { ...lit, light: () => 0.8, deep: 0 }
                    )
                )
            );
            rings.reduce((a, b) => (mesh.strip(a, b, { closed: true }), b));
            const end = put(finger.tip, finger);
            mesh.fan(end, rings[rings.length - 1]);
        }
        mesh.face(hands);
        const start = mesh.tris.length;
        // Between the two, a plain long arm in rings.
        const AROUND = 10;
        const elbow = skeleton.at("rightLowerArm")[0] - half;
        let last = cutOf(trunkSkin, 0, edge).map((v) =>
            mesh.vertex(
                turn(trunkSkin.p[v]),
                turn(away[v]),
                other([["rightUpperArm", 1]], side),
                {
                    dye,
                    light: LIMB,
                    deep: DEEP_SKIN,
                }
            )
        );
        ARM_ROWS.forEach((s, i) => {
            const r = ARM(s);
            const lean = -(ARM(s + 0.004) - ARM(s - 0.004)) / 0.008;
            const lower = smooth(elbow - ELBOW, elbow + ELBOW, s);
            const ring = Array.from({ length: AROUND }, (_, k) => {
                const a = ((k + 0.5) / AROUND) * Math.PI * 2;
                const [u, v] = [Math.sin(a), Math.cos(a)];
                return mesh.vertex(
                    turn([half + s, Y + v * r, Z - u * r]),
                    turn([lean, v, -u]),
                    other(
                        goesWith(
                            ["rightUpperArm", 1 - lower],
                            ["rightLowerArm", lower]
                        ),
                        side
                    ),
                    { dye, light: LIMB, deep: DEEP_SKIN }
                );
            });
            if (i) mesh.strip(last, ring, { closed: true });
            else zip(mesh, last, ring);
            last = ring;
        });
        zip(
            mesh,
            last,
            cutOf(palmSkin, 0, -HAND_STARTS).map((v) => name[v])
        );
        mesh.face(start);
    }
    return (texel) => {
        const p = [Math.abs(texel.p[0]), texel.p[1], texel.p[2]];
        // The light of the chest turns into the light of the arms.
        return colour({
            ...texel,
            where: "trunk",
            p,
            n: slope(body, p, 2e-4),
            limb: smooth(half - 0.05, edge - 0.012, p[0]),
            // Round the neck the head's own shadow is enough.
            open: mix(texel.open, 0.9, smooth(1.85, 1.9, p[1])),
        });
    };
}
// --------------------------------------------------------------- shins

const SHIN = curve([
    [0.1, 0.0262],
    [0.3, 0.0282],
    [0.5, 0.0306],
    [0.75, 0.034],
]);
const SHIN_LIGHT = studio({
    base: 0.83,
    key: 0.24,
    edge: 0.05,
    up: 0,
    down: 0,
});
export function buildShins(mesh, skeleton, dye = "skin") {
    const AROUND = 8;
    for (const side of [-1, 1]) {
        const which = side < 0 ? "left" : "right";
        const [hip, knee, foot] = ["UpperLeg", "LowerLeg", "Foot"].map((name) =>
            skeleton.at(which + name)
        );
        const from = mesh.tris.length;
        let last = null;
        for (const y of [0.74, 0.6, 0.5, 0.11]) {
            const above = y > knee[1];
            const [a, b] = above ? [hip, knee] : [knee, foot];
            const t = (y - a[1]) / (b[1] - a[1]);
            const mid = a.map((v, i) => mix(v, b[i], t));
            const bend = smooth(knee[1] + 0.07, knee[1] - 0.07, y);
            const ring = Array.from({ length: AROUND }, (_, k) => {
                const w = ((k + 0.5) / AROUND) * Math.PI * 2;
                const [u, v] = [Math.sin(w), Math.cos(w)];
                return mesh.vertex(
                    [mid[0] + u * SHIN(y), y, mid[2] - v * SHIN(y)],
                    [u, 0, -v],
                    goesWith(
                        [which + "UpperLeg", 1 - bend],
                        [which + "LowerLeg", bend]
                    ),
                    { dye, light: SHIN_LIGHT }
                );
            });
            if (last) mesh.strip(last, ring, { closed: true });
            last = ring;
        }
        mesh.face(from);
    }
}
