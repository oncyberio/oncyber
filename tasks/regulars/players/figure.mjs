// What every player avatar is made with: the Regulars' skeleton, built to a
// player's measures, a mesh to add to, and the avatar file itself.
import fs from "node:fs";
import zlib from "node:zlib";
import { SHEET } from "./dye.mjs";
import { unit } from "./maths.mjs";

/** Metres to a unit of the avatar files, as our games draw them. */
export const UNIT = 0.9;
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

// -------------------------------------------------------- the skeleton

/** The bones of a Regular, and what its file says about itself. */
export function readRegular(file) {
    const data = fs.readFileSync(file);
    const size = data.readUInt32LE(12);
    const json = JSON.parse(data.toString("utf8", 20, 20 + size));
    const bones = json.nodes.slice(0, 52);
    const parent = bones.map(() => -1);
    bones.forEach((bone, i) =>
        (bone.children || []).forEach((child) => (parent[child] = i))
    );
    const rest = [];
    bones.forEach((bone, i) => {
        const up = parent[i] < 0 ? [0, 0, 0] : rest[parent[i]];
        rest[i] = bone.translation.map((x, axis) => x + up[axis]);
    });
    return {
        vrm: json.extensions.VRM,
        bones,
        parent,
        rest,
        boneNamed: Object.fromEntries(bones.map((bone, i) => [bone.name, i])),
    };
}

/**
 * The Regulars' skeleton at a player's measures, in metres standing in a T:
 * how high the hips and the shoulders are, a shoulder from the middle, an
 * arm from shoulder to wrist, and a fingertip from the middle.
 */
export function skeletonOf(regular, { hips, shoulder, half, arm, reach }) {
    const { rest, boneNamed, parent, bones } = regular;
    const at = (name) => rest[boneNamed[name]];
    const [H, S, W, A, R] = [hips, shoulder, half, arm, reach].map(
        (x) => x / UNIT
    );
    const drop = at("leftShoulder")[1] - at("leftUpperArm")[1];
    const trunk = (S + drop - H) / (at("leftShoulder")[1] - at("hips")[1]);
    const across = W / Math.abs(at("leftUpperArm")[0]);
    const armLong = A / Math.abs(at("leftHand")[0] - at("leftUpperArm")[0]);
    const foot = 1 + (H / at("hips")[1] - 1) * 0.6;
    const leg =
        (H -
            at("leftFoot")[1] * foot -
            (at("hips")[1] - at("leftUpperLeg")[1]) * trunk) /
        (at("leftUpperLeg")[1] - at("leftFoot")[1]);
    const palm = R - W - A;
    /** The furthest a Regular's finger reaches from the wrist. */
    const TIP = 0.1924;
    const hand = palm / TIP;
    // A hand of its own: the knuckles sit closer to the wrist, for long
    // fingers.
    const KNUCKLE = 0.77;
    const SPREAD = { Index: -0.0189, Middle: 0, Ring: 0.0189, Little: 0.0359 };
    const local = bones.map((bone, i) => {
        const [x, y, z] = bone.translation;
        if (parent[i] < 0) return [x, H, z];
        const over = bones[parent[i]].name;
        const { name } = bone;
        const side = /^(left|right)/.exec(name)?.[0];
        const part = name.replace(/^(left|right)/, "");
        if (/^(hips|spine|chest|upperChest)$/.test(over)) {
            if (part === "Shoulder") return [x * across, y * trunk, z];
            if (part === "UpperLeg") return [x, y * trunk, z];
            return [x, y * trunk, z];
        }
        if (over === "neck") return [x, y * (1 + (trunk - 1) * 1.3), z];
        if (part === "UpperArm") return [x * across, y, z];
        if (over === side + "UpperArm" || over === side + "LowerArm")
            return [x * armLong, y, z];
        if (over === side + "UpperLeg" || over === side + "LowerLeg")
            return [x, y * leg, z];
        if (part === "Toes") return [x * foot, y * foot, z * foot];
        if (/^Thumb/.test(part)) return [x * hand, y * hand, z * hand];
        const spread =
            SPREAD[part.replace(/(Proximal|Intermediate|Distal)$/, "")];
        if (over === side + "Hand")
            return [x * hand * KNUCKLE, y * hand, spread * hand];
        // The rest of a finger, so that its tip ends where the hand does.
        const base = Math.abs(
            at(name.replace(/(Intermediate|Distal)$/, "Proximal"))[0] -
                at(side + "Hand")[0]
        );
        return [
            (x * hand * (TIP - base * KNUCKLE)) / (TIP - base),
            y * hand,
            // Fingers part a little on their way out.
            spread * hand * (/Intermediate$/.test(part) ? 0.14 : 0.09),
        ];
    });
    const joint = [];
    local.forEach((l, i) => {
        const up = parent[i] < 0 ? [0, 0, 0] : joint[parent[i]];
        joint[i] = l.map((x, axis) => x + up[axis]);
    });
    return {
        local,
        joint,
        at: (name) => joint[boneNamed[name]],
        reach: { half: W, arm: A, tip: R },
        scale: { trunk, across, arm: armLong, leg, foot, hand },
    };
}

// ------------------------------------------------------------ the mesh

/**
 * A mesh to add to. A vertex has a place, a direction, the bones it goes
 * with, and where its colour comes from: `dye` (a flat colour, lit by the
 * baker) or `at` (a texel of the sheet, painted by the baker).
 */
export class Mesh {
    p = [];
    n = [];
    skin = [];
    paint = [];
    tris = [];
    /** Who paints a triangle, for the ones that are on the sheet. */
    parts = [];

    vertex(p, n, skin, paint) {
        this.p.push(p);
        this.n.push(unit(n));
        this.skin.push(typeof skin === "string" ? [[skin, 1]] : skin);
        this.paint.push(paint);
        return this.p.length - 1;
    }
    tri(a, b, c, part = null) {
        const same = (i, j) => {
            const [p, q] = [this.p[i], this.p[j]];
            return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-7;
        };
        if (same(a, b) || same(b, c) || same(c, a)) return;
        this.tris.push([a, b, c]);
        this.parts.push(part);
    }
    /** Two rows of vertices joined up; `flip` turns the faces round. */
    strip(a, b, { closed = false, flip = false, part = null } = {}) {
        const count = a.length - (closed ? 0 : 1);
        for (let i = 0; i < count; i++) {
            const j = (i + 1) % a.length;
            const [p, q, r, s] = [a[i], a[j], b[i], b[j]];
            // Split along the shorter diagonal: rounder shapes.
            const d = (u, v) =>
                Math.hypot(...this.p[u].map((x, k) => x - this.p[v][k]));
            const quads =
                d(p, s) < d(q, r)
                    ? [
                          [p, q, s],
                          [p, s, r],
                      ]
                    : [
                          [p, q, r],
                          [q, s, r],
                      ];
            for (const [x, y, z] of quads)
                if (flip) this.tri(x, z, y, part);
                else this.tri(x, y, z, part);
        }
    }
    fan(middle, ring, { flip = false, part = null } = {}) {
        ring.forEach((p, i) => {
            const q = ring[(i + 1) % ring.length];
            if (flip) this.tri(middle, q, p, part);
            else this.tri(middle, p, q, part);
        });
    }
    /** Turns every triangle from `from` on to face the way its corners do. */
    face(from) {
        for (let t = from; t < this.tris.length; t++) {
            const [a, b, c] = this.tris[t];
            const [p, q, r] = [this.p[a], this.p[b], this.p[c]];
            const u = q.map((x, i) => x - p[i]);
            const v = r.map((x, i) => x - p[i]);
            const n = [
                u[1] * v[2] - u[2] * v[1],
                u[2] * v[0] - u[0] * v[2],
                u[0] * v[1] - u[1] * v[0],
            ];
            const m = [0, 1, 2].map(
                (i) => this.n[a][i] + this.n[b][i] + this.n[c][i]
            );
            if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0)
                this.tris[t] = [a, c, b];
        }
    }
}

/** Bones a place goes with, from [name, weight] pairs; small ones dropped. */
export function goesWith(...pairs) {
    const sum = new Map();
    for (const [name, weight] of pairs)
        if (weight > 0.004) sum.set(name, (sum.get(name) || 0) + weight);
    const all = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = all.reduce((t, [, w]) => t + w, 0);
    return all.map(([name, w]) => [name, w / total]);
}

// ------------------------------------------------------------ the file

/** A plain RGB PNG, as a canvas would give it. */
export function readPng(png) {
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    const parts = [];
    for (let at = 8; at < png.length; ) {
        const size = png.readUInt32BE(at);
        if (png.toString("ascii", at + 4, at + 8) === "IDAT")
            parts.push(png.subarray(at + 8, at + 8 + size));
        at += size + 12;
    }
    const raw = zlib.inflateSync(Buffer.concat(parts));
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const seen = (x, y, i) =>
        x < 0 || y < 0 ? 0 : data[(y * width + x) * 4 + i];
    for (let y = 0; y < height; y++) {
        const row = y * (width * 3 + 1);
        for (let x = 0; x < width; x++)
            for (let i = 0; i < 3; i++) {
                const [a, b, c] = [
                    seen(x - 1, y, i),
                    seen(x, y - 1, i),
                    seen(x - 1, y - 1, i),
                ];
                const [da, db, dc] = [a, b, c].map((v) =>
                    Math.abs(a + b - c - v)
                );
                const guess = [
                    0,
                    a,
                    b,
                    (a + b) >> 1,
                    da <= db && da <= dc ? a : db <= dc ? b : c,
                ][raw[row]];
                data[(y * width + x) * 4 + i] =
                    (raw[row + 1 + x * 3 + i] + guess) & 255;
            }
    }
    return { width, height, data };
}

export function buildPng(pixels, width, height) {
    const stride = width * 3;
    const raw = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y++) {
        // The filter that leaves the smallest numbers behind, row by row.
        let best = null;
        for (const type of [1, 2, 4]) {
            const line = Buffer.alloc(stride);
            let cost = 0;
            for (let x = 0; x < stride; x++) {
                const at = y * stride + x;
                const left = x >= 3 ? pixels[at - 3] : 0;
                const up = y ? pixels[at - stride] : 0;
                const corner = x >= 3 && y ? pixels[at - stride - 3] : 0;
                let guess = type === 1 ? left : up;
                if (type === 4) {
                    const e = left + up - corner;
                    const [a, b, c] = [left, up, corner].map((v) =>
                        Math.abs(e - v)
                    );
                    guess = a <= b && a <= c ? left : b <= c ? up : corner;
                }
                const v = (pixels[at] - guess) & 255;
                line[x] = v;
                cost += v < 128 ? v : 256 - v;
            }
            if (!best || cost < best.cost) best = { type, line, cost };
        }
        raw[y * (stride + 1)] = best.type;
        best.line.copy(raw, y * (stride + 1) + 1);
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

/** Writes a finished mesh and its sheet as a VRM like the other Regulars'. */
export function buildVrm({
    regular,
    skeleton,
    mesh,
    sheet,
    pixels,
    name,
    eyes,
    recipe,
}) {
    const { bones, boneNamed } = regular;
    const chunks = [];
    const bufferViews = [];
    const accessors = [];
    let size = 0;
    const view = (data, target) => {
        bufferViews.push({
            buffer: 0,
            byteOffset: size,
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
        size += bytes.length + pad;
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

    const position = new Float32Array(mesh.p.flat());
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    position.forEach((x, i) => {
        min[i % 3] = Math.min(min[i % 3], x);
        max[i % 3] = Math.max(max[i % 3], x);
    });
    const joints = new Uint8Array(mesh.p.length * 4);
    const weights = new Uint8Array(mesh.p.length * 4);
    mesh.skin.forEach((skin, v) => {
        let left = 255;
        skin.forEach(([bone, weight], k) => {
            const w =
                k === skin.length - 1
                    ? left
                    : Math.min(left, Math.round(weight * 255));
            joints[v * 4 + k] = w ? boneNamed[bone] : 0;
            weights[v * 4 + k] = w;
            left -= w;
        });
    });
    // The Regulars' joints are not turned at rest: moving them is enough.
    const inverse = new Float32Array(bones.length * 16);
    skeleton.joint.forEach(([x, y, z], i) =>
        inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1], i * 16)
    );
    const inverseBindMatrices = accessor(inverse, "MAT4", {}, null);
    const indices = accessor(
        new Uint16Array(mesh.tris.flat()),
        "SCALAR",
        {},
        34963
    );
    const attributes = {
        POSITION: accessor(position, "VEC3", { min, max }),
        NORMAL: accessor(new Float32Array(mesh.n.flat()), "VEC3"),
        TEXCOORD_0: accessor(
            new Float32Array(
                sheet.flatMap(([x, y]) => [x / SHEET.width, y / SHEET.height])
            ),
            "VEC2"
        ),
        JOINTS_0: accessor(joints, "VEC4"),
        WEIGHTS_0: accessor(weights, "VEC4", { normalized: true }),
    };
    const image = view(buildPng(pixels, SHEET.width, SHEET.height));
    const vrm = structuredClone(regular.vrm);
    vrm.meta.title = name;
    vrm.firstPerson.firstPersonBoneOffset = {
        x: 0,
        y: eyes - skeleton.at("head")[1],
        z: 0,
    };
    vrm.materialProperties.forEach((material) => (material.name = "Regulars"));
    const nodes = bones.map((bone, i) => ({
        ...bone,
        translation: skeleton.local[i],
    }));
    nodes.push({ name, mesh: 0, skin: 0 });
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
                name,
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
        buffers: [{ byteLength: size }],
        extensionsUsed: ["VRM", "KHR_materials_unlit"],
        extensions: { VRM: vrm },
        extras: { regulars: { name, ...recipe } },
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
        words(0x46546c67, 2, 28 + text.length + size),
        words(text.length, 0x4e4f534a),
        text,
        words(size, 0x004e4942),
        ...chunks,
    ]);
    return { file, min, max };
}
