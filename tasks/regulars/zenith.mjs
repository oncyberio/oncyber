#!/usr/bin/env node
// Builds Zenith, the tall Regular from somewhere else.
//
//   node zenith.mjs [--kit <folder>] [--out <file.vrm>]
//
// Zenith is a Regular: the same skeleton, arms, clothes, fabric and colour
// rule as the others, taken from the shared kit (README.md). Two things are
// its own, and both are worked out here:
//
//   the build   every bone's own part of the body is stretched about its
//               joint, to the measures in BUILD
//   the head    a skull, two dark eyes worn like the others wear their
//               shades, and a pale rim of light, from the curves below
//
// Nothing is modelled by hand: change a number, run it again.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const option = (name, fallback) => {
    const at = process.argv.indexOf(name);
    return at < 0 ? fallback : process.argv[at + 1];
};
const models = path.join(here, "../../frontend/public/models/regulars");
const kitFolder = path.resolve(option("--kit", models));
const outFile = path.resolve(option("--out", path.join(models, "zenith.vrm")));

// ---------------------------------------------------------------- recipe

const RECIPE = {
    name: "Zenith",
    head: 8,
    top: 3,
    bottom: 3,
    shoe: 2,
    skin: "7f958b",
    shirt: "2b3237",
    pants: "262d33",
    kicks: "b9dcba",
};
const GLOW = "bcdfbc";
const TONES = {
    leaf: GLOW,
    leaf2: GLOW,
    frame: "191d1f",
    glass: "0e1113",
    mark: "c3e6c2",
    metal: GLOW,
    trim: GLOW,
    button: GLOW,
    sock: "e9f1e6",
    stripe: "86b793",
    sole: "1b2023",
    lace: "f3f8ef",
};

/**
 * In units of the avatar files, standing in a T: how high the hip and
 * shoulder joints are, from shoulder to wrist, and the top of the head.
 * Chain Net draws a unit as 0.9 m, which makes 2.12 m of height and 2.25 m
 * from fingertip to fingertip.
 */
const UNIT = 0.9;
const BUILD = {
    hips: 1.08 / UNIT,
    shoulder: 1.6 / UNIT,
    arm: 0.74 / UNIT,
    top: 2.12 / UNIT,
    wide: 1.06,
    /** Thickness of the limbs and the trunk; 1 is a Regular's own. */
    limb: 0.92,
    trunk: 0.94,
};

// ------------------------------------------------------------- the kit

const SHEET = { width: 1024, height: 896 };
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TYPES = {
    5121: Uint8Array,
    5123: Uint16Array,
    5125: Uint32Array,
    5126: Float32Array,
};

function readGlb(file) {
    const data = fs.readFileSync(file);
    const length = data.readUInt32LE(12);
    const json = JSON.parse(data.toString("utf8", 20, 20 + length));
    const bin = data.subarray(28 + length);
    const array = (index) => {
        const accessor = json.accessors[index];
        const view = json.bufferViews[accessor.bufferView];
        const Type = TYPES[accessor.componentType];
        const start =
            bin.byteOffset +
            (view.byteOffset || 0) +
            (accessor.byteOffset || 0);
        const size =
            accessor.count * COMPONENTS[accessor.type] * Type.BYTES_PER_ELEMENT;
        return new Type(bin.buffer.slice(start, start + size));
    };
    return { json, array };
}

/** The one level of the kit's grey fabric sheet. */
function readFabric(file) {
    const data = fs.readFileSync(file);
    const width = data.readUInt32LE(20);
    const offset = Number(data.readBigUInt64LE(80));
    const length = Number(data.readBigUInt64LE(88));
    const texels = zlib.zstdDecompressSync(
        data.subarray(offset, offset + length)
    );
    return { width, texels };
}

const kit = readGlb(path.join(kitFolder, "kit.glb"));
const fabric = readFabric(path.join(kitFolder, "fabric.ktx2"));
const primitive = kit.json.meshes[0].primitives[0];
const table = primitive.extras.regulars;
const source = Object.fromEntries(
    Object.entries(primitive.attributes).map(([name, index]) => [
        name,
        kit.array(index),
    ])
);
const sourceIndex = kit.array(primitive.indices);
const bones = kit.json.nodes.slice(0, 52);
const boneNamed = Object.fromEntries(bones.map((bone, i) => [bone.name, i]));
const parentOf = bones.map(() => -1);
bones.forEach((bone, i) =>
    (bone.children || []).forEach((child) => (parentOf[child] = i))
);

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};
const unit = (v) => {
    const length = Math.hypot(...v) || 1;
    return v.map((x) => x / length);
};

// ------------------------------------------------------------ the build

const rest = [];
bones.forEach((bone, i) => {
    const up = parentOf[i] < 0 ? [0, 0, 0] : rest[parentOf[i]];
    rest[i] = bone.translation.map((x, axis) => x + up[axis]);
});

/** How much each bone's own part is stretched: across, up and through. */
const stretch = (() => {
    const at = (name) => rest[boneNamed[name]];
    const arm = BUILD.arm / Math.abs(at("leftHand")[0] - at("leftUpperArm")[0]);
    const trunk =
        (BUILD.shoulder - BUILD.hips) / (at("leftUpperArm")[1] - at("hips")[1]);
    // Hands and feet grow with the limbs they are on, but less.
    const hand = 1 + (arm - 1) * 0.42;
    const foot = 1 + (BUILD.hips / at("hips")[1] - 1) * 0.6;
    const leg =
        (BUILD.hips -
            at("leftFoot")[1] * foot -
            (at("hips")[1] - at("leftUpperLeg")[1]) * trunk) /
        (at("leftUpperLeg")[1] - at("leftFoot")[1]);
    const { wide, limb, trunk: deep } = BUILD;
    const own = {
        hips: [mix(1, wide, 0.35) * mix(1, deep, 0.6), trunk, deep],
        spine: [mix(1, wide, 0.45) * mix(1, deep, 0.6), trunk, deep],
        chest: [mix(1, wide, 0.62), trunk, deep],
        upperChest: [mix(1, wide, 0.8), trunk, deep],
        neck: [1, 1 + (trunk - 1) * 1.3, 1],
        head: [1, 1, 1],
    };
    for (const side of ["left", "right"]) {
        own[side + "Shoulder"] = [wide * 1.02, 1, deep];
        own[side + "UpperArm"] = own[side + "LowerArm"] = [arm, limb, limb];
        own[side + "UpperLeg"] = own[side + "LowerLeg"] = [limb, leg, limb];
        own[side + "Foot"] = own[side + "Toes"] = [foot, foot, foot];
        own[side + "Hand"] = [hand, hand, hand];
    }
    return bones.map(
        ({ name }) =>
            own[name] || own[name.startsWith("left") ? "leftHand" : "rightHand"]
    );
})();

const built = bones.map((bone, i) => {
    if (parentOf[i] < 0)
        return [bone.translation[0], BUILD.hips, bone.translation[2]];
    return bone.translation.map((x, axis) => x * stretch[parentOf[i]][axis]);
});
const joint = [];
built.forEach((local, i) => {
    const up = parentOf[i] < 0 ? [0, 0, 0] : joint[parentOf[i]];
    joint[i] = local.map((x, axis) => x + up[axis]);
});

/** A point (or a direction) of the shared body on this one. */
function reshape(point, normal, bone, weight) {
    const p = [0, 0, 0];
    const n = [0, 0, 0];
    bone.forEach((b, k) => {
        for (let axis = 0; axis < 3; axis++) {
            const s = stretch[b][axis];
            p[axis] +=
                weight[k] *
                ((point[axis] - rest[b][axis]) * s + joint[b][axis]);
            n[axis] += (weight[k] * normal[axis]) / s;
        }
    });
    return [p, unit(n)];
}

// ------------------------------------------------------------ the mesh

const mesh = {
    position: [],
    normal: [],
    sheet: [],
    joints: [],
    weights: [],
    index: [],
};
const DYES = table.dyes;
/** Where a flat surface finds its colour: the ramp of its dye, at a shade. */
const ramp = (dye, shade) => [
    (0.5 + (95 * clamp(shade, 0, 1.32)) / 1.32) / SHEET.width,
    (SHEET.height - 64 + (DYES.indexOf(dye) + 0.5) * 4) / SHEET.height,
];
/** The blend sheet beside the ramps: skin at one end, glow at the other. */
const BLEND = { x: 112, y: SHEET.height - 62, width: 256, height: 60 };
const BLEND_SHADES = [0.4, 1.32];
const blend = (glow, shade) => [
    (BLEND.x + 0.5 + clamp(glow) * (BLEND.width - 1)) / SHEET.width,
    (BLEND.y +
        0.5 +
        clamp((shade - BLEND_SHADES[0]) / (BLEND_SHADES[1] - BLEND_SHADES[0])) *
            (BLEND.height - 1)) /
        SHEET.height,
];
function vertex(p, n, sheet, bone = [boneNamed.head, 0], weight = [255, 0]) {
    mesh.position.push(...p);
    mesh.normal.push(...n.map((x) => (Math.abs(x) < 1e-12 ? 0 : x)));
    mesh.sheet.push(...sheet);
    mesh.joints.push(...bone, 0, 0);
    mesh.weights.push(...weight, 0, 0);
    return mesh.position.length / 3 - 1;
}

const choice = [0, -1, RECIPE.top, RECIPE.bottom, RECIPE.shoe, 0, 0];
const worn = table.parts.filter((part) => choice[part.slot] === part.variant);
for (const part of worn) {
    const first = mesh.position.length / 3;
    const [from, count] = part.vertices;
    for (let v = from; v < from + count; v++) {
        const bone = [source.JOINTS_0[v * 4], source.JOINTS_0[v * 4 + 1]];
        const weight = [source.WEIGHTS_0[v * 4], source.WEIGHTS_0[v * 4 + 1]];
        const [p, n] = reshape(
            Array.from(source.POSITION.subarray(v * 3, v * 3 + 3)),
            Array.from(source.NORMAL.subarray(v * 3, v * 3 + 3)),
            bone,
            weight.map((w) => w / 255)
        );
        vertex(
            p,
            n,
            Array.from(source.TEXCOORD_0.subarray(v * 2, v * 2 + 2)),
            bone,
            weight
        );
    }
    // The bands of a sock and a collar lie on the cloth. Stretched, the cloth
    // would come through them: they stand a little further off it.
    for (let v = 0; v < count; v++) {
        const dye = DYES[source._PART[(from + v) * 4 + 2]];
        if (dye !== "stripe" && dye !== "trim") continue;
        for (let axis = 0; axis < 3; axis++)
            mesh.position[(first + v) * 3 + axis] +=
                mesh.normal[(first + v) * 3 + axis] *
                (dye === "trim" ? 0.008 : 0.004);
        if (dye === "trim") mesh.position[(first + v) * 3 + 1] += 0.007;
    }
    const [start, length] = part.indices;
    for (let i = start; i < start + length; i++)
        mesh.index.push(sourceIndex[i] - from + first);
}

// ------------------------------------------------------------ the head

/**
 * The face, drawn flat. All curves are in one drawing, 1100 wide with its
 * middle at 550 and y down; CHIN and CROWN are its lowest and highest point.
 */
const CENTRE = 550;
const CROWN = 90;
const CHIN = 1350;
/** Half the width of the skull, from crown to chin. */
const SKULL = [
    [90, 0],
    [94, 90],
    [115, 172],
    [155, 248],
    [195, 297],
    [235, 338],
    [275, 368],
    [315, 392],
    [355, 408],
    [395, 423],
    [435, 438],
    [475, 448],
    [515, 454],
    [555, 459],
    [595, 463],
    [635, 463],
    [675, 460],
    [715, 455],
    [755, 449],
    [795, 439],
    [835, 428],
    [875, 413],
    [915, 393],
    [955, 377],
    [995, 357],
    [1035, 333],
    [1075, 308],
    [1115, 278],
    [1155, 248],
    [1195, 212],
    [1235, 173],
    [1275, 128],
    [1315, 73],
    [1338, 38],
    [1350, 0],
];
/** How far the glow comes in from the edge of the skull, by height. */
const RIM = [
    [90, 74],
    [240, 70],
    [400, 64],
    [560, 62],
    [640, 58],
    [720, 42],
    [840, 34],
    [960, 26],
    [1080, 16],
    [1200, 7],
    [1350, 2],
];
/** One eye, the one on the left of the drawing. */
const EYE = [
    [126, 722],
    [142, 703],
    [172, 702],
    [232, 717],
    [300, 746],
    [360, 788],
    [410, 840],
    [450, 905],
    [480, 972],
    [500, 1032],
    [507, 1062],
    [497, 1081],
    [474, 1084],
    [436, 1076],
    [378, 1057],
    [310, 1025],
    [250, 984],
    [205, 935],
    [170, 875],
    [146, 808],
    [130, 755],
];
/** The glow over the eye: its upper edge; the lower one is behind the eye. */
const BROW = [
    [
        [104, 640],
        [116, 730],
    ],
    [
        [150, 648],
        [150, 735],
    ],
    [
        [176, 670],
        [185, 740],
    ],
    [
        [240, 688],
        [240, 752],
    ],
    [
        [302, 716],
        [295, 778],
    ],
    [
        [356, 756],
        [345, 820],
    ],
    [
        [398, 806],
        [385, 866],
    ],
    [
        [432, 862],
        [425, 890],
    ],
];
const SPARKS = [
    [254, 830, 39],
    [198, 773, 20],
];
const NOSE = [[511, 1140], [537, 1167], 7.5];
const MOUTH = [
    [490, 1260],
    [506, 1238],
    [526, 1220],
    [550, 1212],
    [574, 1220],
    [594, 1238],
    [610, 1260],
    [570, 1260],
    [530, 1260],
];

const along = (curve, x) => {
    if (x <= curve[0][0]) return curve[0][1];
    for (let i = 1; i < curve.length; i++)
        if (x <= curve[i][0]) {
            const [a, b] = [curve[i - 1], curve[i]];
            return mix(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
        }
    return curve[curve.length - 1][1];
};

/** Units of the drawing to units of the file. */
const HEAD = {
    height: 0.45,
    /** The skull reaches this far ahead of its middle, and behind it. */
    ahead: 0.15,
    behind: 0.195,
    middle: -0.022,
    /** How far the chin comes forward of the crown. */
    chin: -0.034,
};
const scale = HEAD.height / (CHIN - CROWN);
const high = (y) => BUILD.top - (y - CROWN) * scale;
const WIDEST = Math.max(...SKULL.map(([, half]) => half));

/** How deep the skull is at a height, 0 to 1, ahead and behind. */
const front = (y) => (along(SKULL, y) / WIDEST) ** 0.8;
const back = (y) => {
    const t = (y - CROWN) / (CHIN - CROWN);
    // Round over the crown, fullest above the eyes, gone at the jaw.
    const over = Math.sqrt(clamp(1 - ((0.42 - t) / 0.42) ** 2));
    const under = Math.cos((clamp((t - 0.42) / 0.58) * Math.PI) / 2) ** 0.85;
    return t < 0.42 ? over : under;
};
const lean = (y) =>
    HEAD.middle + HEAD.chin * smooth(0.35, 1, (y - CROWN) / (CHIN - CROWN));

/** The skull at a place in the drawing, ahead (-1) or behind (1). */
function skull(x, y, side = -1) {
    const half = Math.max(along(SKULL, y), 1e-6);
    const across = clamp((x - CENTRE) / half, -1, 1);
    const depth = Math.sqrt(1 - across * across);
    return [
        (x - CENTRE) * scale,
        high(y),
        lean(y) +
            (side < 0
                ? -HEAD.ahead * front(y) * depth
                : HEAD.behind * back(y) * depth),
    ];
}
/** Which way the face points at a place, and the skull raised along it. */
function outward(x, y) {
    const e = 5;
    const half = along(SKULL, y);
    // Stay off the very edge, where ahead turns into behind.
    const reach = half * 0.97 - e;
    const cx = CENTRE + clamp(x - CENTRE, -reach, reach);
    const a = skull(cx - e, y);
    const b = skull(cx + e, y);
    const c = skull(cx, y - e);
    const d = skull(cx, y + e);
    const u = b.map((v, i) => v - a[i]);
    const w = c.map((v, i) => v - d[i]);
    const n = unit([
        w[1] * u[2] - w[2] * u[1],
        w[2] * u[0] - w[0] * u[2],
        w[0] * u[1] - w[1] * u[0],
    ]);
    return n[2] > 0 ? n.map((v) => -v) : n;
}
const raised = (x, y, by) => {
    const n = outward(x, y);
    return [skull(x, y).map((v, i) => v + n[i] * by), n];
};

/** The soft light the others have on their heads. */
const shadeOf = (n) =>
    clamp(0.87 + 0.27 * Math.max(n[1], 0) + 0.2 * Math.min(n[1], 0), 0.45, 1.3);

function strip(a, b, closed, flip = false) {
    const count = a.length - (closed ? 0 : 1);
    for (let i = 0; i < count; i++) {
        const j = (i + 1) % a.length;
        const [p, q, r, s] = [a[i], a[j], b[i], b[j]];
        mesh.index.push(...(flip ? [p, r, q, q, r, s] : [p, q, r, q, s, r]));
    }
}
function fan(centre, ring, flip = false) {
    ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length];
        mesh.index.push(...(flip ? [centre, q, p] : [centre, p, q]));
    });
}

function buildSkull() {
    const AROUND = 44;
    const heart = [CENTRE, 660];
    // The skull's edge and the inner edge of the glow, on rays from the heart.
    const edge = [];
    const inner = [];
    for (let i = 0; i < AROUND; i++) {
        const angle = (i / AROUND) * Math.PI * 2;
        const way = [Math.sin(angle), -Math.cos(angle)];
        const reach = (inside) => {
            let low = 0;
            let far = 800;
            for (let k = 0; k < 40; k++) {
                const at = (low + far) / 2;
                if (inside(heart[0] + way[0] * at, heart[1] + way[1] * at))
                    low = at;
                else far = at;
            }
            return low;
        };
        const within = (x, y) =>
            y > CROWN && y < CHIN && Math.abs(x - CENTRE) < along(SKULL, y);
        const out = reach(within);
        // The rim is as wide as RIM says, measured straight in from the edge.
        const y = heart[1] + way[1] * out;
        edge.push({ way, out });
        inner.push(out - along(RIM, y));
    }
    const ring = (at, side, glow) =>
        edge.map(({ way, out }, i) => {
            const r = at(out, inner[i]);
            const x = heart[0] + way[0] * r;
            const y = heart[1] + way[1] * r;
            return { x, y, side, glow };
        });
    const place = (points, paint) =>
        points.map(({ x, y, side }) => {
            const p = skull(x, y, side);
            // From the middle of the head: smooth, and close enough to light.
            const n =
                side < 0
                    ? outward(x, y)
                    : unit([p[0] * 1.2, (p[1] - high(620)) * 0.8, p[2] - 0.0]);
            return vertex(p, n, paint(n, y));
        });
    const skin = (n) => ramp("skin", shadeOf(n));
    // The glow dies down along the jaw, the same ahead and behind.
    const jaw = (y) => smooth(960, 1290, y);
    const glow = (n, y, much = 1) =>
        blend(
            much * (1 - jaw(y)),
            (shadeOf(n) + 0.06 * much) * (1 - 0.2 * jaw(y) * (1 - much))
        );

    // The face, out to where the glow begins.
    const start = skull(...heart);
    let last = place(
        ring((out, inn) => inn * 0.2, -1),
        skin
    );
    fan(vertex(start, [0, 0, -1], skin([0, 0, -1])), last);
    for (const f of [0.45, 0.72, 0.9, 1]) {
        const next = place(
            ring((out, inn) => inn * f, -1),
            skin
        );
        strip(last, next, true, true);
        last = next;
    }
    // The glow, over the edge, then back into skin behind.
    last = place(
        ring((out, inn) => inn, -1),
        glow
    );
    for (const f of [0.4, 0.75, 1]) {
        const next = place(
            ring((out, inn) => mix(inn, out, f), -1),
            glow
        );
        strip(last, next, true, true);
        last = next;
    }
    const behind = [0.985, 0.94, 0.85, 0.72, 0.56, 0.38, 0.19];
    const fade = [1, 0.82, 0.5, 0.2, 0.06, 0, 0];
    behind.forEach((f, k) => {
        const next = place(
            ring((out) => out * f, 1),
            (n, y) => glow(n, y, fade[k])
        );
        strip(last, next, true, true);
        last = next;
    });
    fan(vertex(skull(...heart, 1), [0, 0, 1], blend(0, 0.88)), last, true);
}

/** The middle line of a closed curve, evenly walked. */
function walk(curve, count) {
    const lengths = [0];
    const at = (i) => curve[(i + curve.length) % curve.length];
    const fine = [];
    for (let i = 0; i < curve.length; i++)
        for (let k = 0; k < 8; k++) {
            const t = k / 8;
            const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
            fine.push(
                [0, 1].map(
                    (m) =>
                        0.5 *
                        (2 * b[m] +
                            (c[m] - a[m]) * t +
                            (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t +
                            (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t)
                )
            );
        }
    fine.push(fine[0]);
    for (let i = 1; i < fine.length; i++)
        lengths.push(
            lengths[i - 1] +
                Math.hypot(
                    fine[i][0] - fine[i - 1][0],
                    fine[i][1] - fine[i - 1][1]
                )
        );
    const total = lengths[lengths.length - 1];
    let i = 1;
    return Array.from({ length: count }, (_, k) => {
        const want = (k / count) * total;
        while (lengths[i] < want) i++;
        const t = (want - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
        return fine[i - 1].map((v, m) => mix(v, fine[i][m], t));
    });
}
const mirrored = (x, side) => CENTRE + (x - CENTRE) * side;

const LENS = 0.0125;
function buildEye(side) {
    const flip = side > 0;
    const outline = walk(EYE, 32);
    // A line down the middle of the almond, for the rings to shrink to.
    const heart = [312, 892];
    const lay = (shrink, by, dye, light) =>
        outline.map(([x, y]) => {
            const cx = mix(heart[0], x, shrink);
            const cy = mix(heart[1], y, shrink);
            const [p, n] = raised(mirrored(cx, side), cy, by);
            // The rounded edge catches light from above, as the shades do.
            const out = unit([(x - heart[0]) * side, heart[1] - y]);
            return vertex(p, n, ramp(dye, light(out[1])));
        });
    const foot = lay(1.02, -0.004, "frame", (u) => 0.55 + 0.1 * u);
    const wall = lay(1.02, LENS * 0.72, "frame", (u) => 0.85 + 0.35 * u);
    const rim = lay(0.95, LENS, "frame", (u) => 0.95 + 0.37 * u);
    const glass = lay(0.95, LENS, "glass", (u) => 0.9 + 0.12 * u);
    strip(foot, wall, true, !flip);
    strip(wall, rim, true, !flip);
    let last = glass;
    for (const f of [0.68, 0.36]) {
        const next = lay(f, LENS + 0.001, "glass", (u) => 0.95 + 0.2 * f * u);
        strip(last, next, true, !flip);
        last = next;
    }
    const [p, n] = raised(mirrored(heart[0], side), heart[1], LENS + 0.001);
    fan(vertex(p, n, ramp("glass", 0.95)), last, !flip);

    for (const [x, y, radius] of SPARKS) {
        const count = 18;
        const disc = Array.from({ length: count }, (_, k) => {
            const a = (k / count) * Math.PI * 2;
            const [q, m] = raised(
                mirrored(x + Math.sin(a) * radius, side),
                y - Math.cos(a) * radius,
                LENS + 0.0035
            );
            return vertex(q, m, ramp("mark", 1));
        });
        const [q, m] = raised(mirrored(x, side), y, LENS + 0.0035);
        fan(vertex(q, m, ramp("mark", 1)), disc, !flip);
    }

    // The glow over the eye.
    const line = (which) =>
        BROW.map((pair) => {
            const [x, y] = pair[which];
            const [q, m] = raised(mirrored(x, side), y, 0.0022);
            return vertex(q, m, ramp("leaf", shadeOf(m) + 0.06));
        });
    strip(line(0), line(1), false, !flip);
}

/** A flat dark shape on the face. */
function decal(points, flip = false) {
    const middle = [0, 1].map(
        (m) => points.reduce((sum, p) => sum + p[m], 0) / points.length
    );
    const lay = ([x, y]) => {
        const [p, n] = raised(x, y, 0.0025);
        return vertex(p, n, ramp("glass", 1));
    };
    fan(lay(middle), points.map(lay), flip);
}
function buildFace() {
    for (const side of [1, -1]) {
        const [[ax, ay], [bx, by], r] = NOSE;
        const angle = Math.atan2(by - ay, bx - ax);
        const points = [];
        for (let k = 0; k <= 5; k++) {
            const a = angle + Math.PI / 2 + (k / 5) * Math.PI;
            points.push([ax + Math.cos(a) * r, ay + Math.sin(a) * r]);
        }
        for (let k = 0; k <= 5; k++) {
            const a = angle - Math.PI / 2 + (k / 5) * Math.PI;
            points.push([bx + Math.cos(a) * r, by + Math.sin(a) * r]);
        }
        decal(
            points.map(([x, y]) => [mirrored(x, side), y]),
            side < 0
        );
    }
    decal(MOUTH);
}
buildSkull();
buildEye(1);
buildEye(-1);
buildFace();

// ----------------------------------------------------------- the sheet

const hex = (text) =>
    [0, 2, 4].map((at) => parseInt(text.slice(at, at + 2), 16));
const dyes = DYES.map((name) => hex(TONES[name] || RECIPE[name]));
/** The Regulars' colour rule at full strength: a dye and a shade. */
const tone = (dye, shade) =>
    [7, 7, 13].map((deep, channel) =>
        Math.min(
            255,
            Math.round(
                dye[channel] * Math.min(shade, 1) +
                    Math.max(shade - 1, 0) * (dye[channel] * 0.79 + 50) +
                    (1 - Math.min(1, shade)) * deep
            )
        )
    );

function paintSheet() {
    const { width, height } = SHEET;
    const pixels = Buffer.alloc(width * height * 3);
    const put = (x, y, colour) => pixels.set(colour, (y * width + x) * 3);
    for (const { panels } of worn)
        for (const { at, dye, cell } of panels) {
            const [left, top, wide, tall] = at;
            const cellX = (cell % 2) * width;
            const cellY = (cell >> 1) * height;
            const colours = Array.from({ length: 256 }, (_, shade) =>
                tone(dyes[dye], shade / 128)
            );
            for (let y = top; y < top + tall; y++)
                for (let x = left; x < left + wide; x++)
                    put(
                        x,
                        y,
                        colours[
                            fabric.texels[
                                (cellY + y) * fabric.width + cellX + x
                            ]
                        ]
                    );
        }
    for (let row = 0; row < 64; row++)
        for (let x = 0; x < 96; x++)
            put(x, height - 64 + row, tone(dyes[row >> 2], (x * 1.32) / 95));
    const skin = dyes[DYES.indexOf("skin")];
    const glow = dyes[DYES.indexOf("leaf")];
    for (let y = -2; y < BLEND.height + 2; y++)
        for (let x = -2; x < BLEND.width + 2; x++) {
            const t = clamp(x / (BLEND.width - 1));
            const shade = mix(...BLEND_SHADES, clamp(y / (BLEND.height - 1)));
            put(
                BLEND.x + x,
                BLEND.y + y,
                tone(
                    skin.map((v, i) => mix(v, glow[i], t)),
                    shade
                )
            );
        }
    return pixels;
}

function buildPng(pixels, width, height) {
    const stride = width * 3;
    const raw = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y++) {
        raw[y * (stride + 1)] = y ? 2 : 0;
        for (let x = 0; x < stride; x++)
            raw[y * (stride + 1) + 1 + x] =
                pixels[y * stride + x] - (y ? pixels[(y - 1) * stride + x] : 0);
    }
    const chunk = (type, body) => {
        const data = Buffer.concat([Buffer.from(type, "ascii"), body]);
        const out = Buffer.alloc(body.length + 12);
        out.writeUInt32BE(body.length, 0);
        data.copy(out, 4);
        out.writeUInt32BE(zlib.crc32(data), body.length + 8);
        return out;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", header),
        chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

// ------------------------------------------------------------ the file

function buildVrm() {
    const chunks = [];
    const bufferViews = [];
    const accessors = [];
    let length = 0;
    const view = (data, target) => {
        bufferViews.push({
            buffer: 0,
            byteOffset: length,
            byteLength: data.byteLength,
            ...(target ? { target } : {}),
        });
        const bytes = Buffer.from(
            data.buffer,
            data.byteOffset,
            data.byteLength
        );
        const pad = (4 - (bytes.length % 4)) % 4;
        chunks.push(bytes, Buffer.alloc(pad));
        length += bytes.length + pad;
        return bufferViews.length - 1;
    };
    const accessor = (array, type, extra = {}, target = 34962) =>
        accessors.push({
            bufferView: view(array, target),
            componentType:
                array instanceof Float32Array
                    ? 5126
                    : array instanceof Uint16Array
                    ? 5123
                    : 5121,
            count: array.length / COMPONENTS[type],
            type,
            ...extra,
        }) - 1;
    const position = new Float32Array(mesh.position);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    position.forEach((x, i) => {
        min[i % 3] = Math.min(min[i % 3], x);
        max[i % 3] = Math.max(max[i % 3], x);
    });
    // The Regulars' joints are not turned at rest: moving them is enough.
    const inverse = new Float32Array(bones.length * 16);
    joint.forEach(([x, y, z], i) =>
        inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1], i * 16)
    );
    const inverseBindMatrices = accessor(inverse, "MAT4", {}, null);
    const indices = accessor(new Uint16Array(mesh.index), "SCALAR", {}, 34963);
    const attributes = {
        POSITION: accessor(position, "VEC3", { min, max }),
        NORMAL: accessor(new Float32Array(mesh.normal), "VEC3"),
        TEXCOORD_0: accessor(new Float32Array(mesh.sheet), "VEC2"),
        JOINTS_0: accessor(new Uint8Array(mesh.joints), "VEC4"),
        WEIGHTS_0: accessor(new Uint8Array(mesh.weights), "VEC4", {
            normalized: true,
        }),
    };
    const image = view(buildPng(paintSheet(), SHEET.width, SHEET.height));
    const vrm = structuredClone(kit.json.extensions.VRM);
    vrm.meta.title = RECIPE.name;
    vrm.firstPerson.firstPersonBoneOffset = {
        x: 0,
        y: high(890) - joint[boneNamed.head][1],
        z: 0,
    };
    vrm.materialProperties.forEach((material) => (material.name = "Regulars"));
    const nodes = bones.map((bone, i) => ({ ...bone, translation: built[i] }));
    nodes.push({ name: RECIPE.name, mesh: 0, skin: 0 });
    const json = {
        asset: { version: "2.0", generator: "Oncyber Regulars" },
        scene: 0,
        scenes: [{ nodes: [0, bones.length] }],
        nodes,
        skins: [
            {
                skeleton: 0,
                inverseBindMatrices,
                joints: bones.map((_bone, i) => i),
            },
        ],
        meshes: [
            {
                name: RECIPE.name,
                primitives: [{ attributes, indices, material: 0, mode: 4 }],
            },
        ],
        materials: [
            {
                name: "Regulars",
                extensions: { KHR_materials_unlit: {} },
                pbrMetallicRoughness: {
                    baseColorTexture: { index: 0 },
                    metallicFactor: 0,
                    roughnessFactor: 1,
                },
            },
        ],
        textures: [{ sampler: 0, source: 0 }],
        samplers: [
            { magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 },
        ],
        images: [{ bufferView: image, mimeType: "image/png" }],
        accessors,
        bufferViews,
        buffers: [{ byteLength: length }],
        extensionsUsed: ["VRM", "KHR_materials_unlit"],
        extensions: { VRM: vrm },
        extras: { regulars: { ...RECIPE, small: false, build: BUILD } },
    };
    let text = Buffer.from(JSON.stringify(json), "utf8");
    text = Buffer.concat([
        text,
        Buffer.alloc((4 - (text.length % 4)) % 4, 0x20),
    ]);
    const words = (...values) => {
        const out = Buffer.alloc(values.length * 4);
        values.forEach((value, i) => out.writeUInt32LE(value, i * 4));
        return out;
    };
    const file = Buffer.concat([
        words(0x46546c67, 2, 28 + text.length + length),
        words(text.length, 0x4e4f534a),
        text,
        words(length, 0x004e4942),
        ...chunks,
    ]);
    return { file, min, max };
}

const { file, min, max } = buildVrm();
fs.writeFileSync(outFile, file);
const metres = (x) => (x * UNIT).toFixed(2) + " m";
console.log(
    `${RECIPE.name}: ${mesh.position.length / 3} vertices, ${
        mesh.index.length / 3
    } triangles, ${Math.round(file.length / 1024)} KB
height ${max[1].toFixed(3)} (${metres(max[1] - min[1])}), wingspan ${(
        max[0] - min[0]
    ).toFixed(3)} (${metres(max[0] - min[0])})
hips ${joint[boneNamed.hips][1].toFixed(3)}, shoulder ${joint[
        boneNamed.leftUpperArm
    ][1].toFixed(3)}, head ${joint[boneNamed.head][1].toFixed(
        3
    )}, half shoulders ${Math.abs(joint[boneNamed.leftUpperArm][0]).toFixed(3)}`
);
