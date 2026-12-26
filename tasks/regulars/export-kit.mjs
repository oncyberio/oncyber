#!/usr/bin/env node
// Builds the shared Regulars kit from the wardrobe page that designs them.
//
//   node export-kit.mjs <The-Regulars-Wardrobe.html> [--out <folder>] [--check]
//
// The Regulars are recipes: a head, a top, a bottom, shoes, four colours and
// sometimes a uniform. The wardrobe page holds the shapes of every choice and
// writes one avatar file per recipe. This tool asks the same page, with its
// own code, for every part at full detail and writes them once:
//
//   kit.glb      every part of every choice on the one skeleton
//   fabric.ktx2  the shared grey fabric sheet (folds, seams, shade ramp)
//   prints.ktx2  where a uniform paints another dye over the shirt
//   paint.ktx2   the painted sheet of a figure that is not a recipe (Pip)
//
// A figure is a whole character with its own shape and painted sheet. It
// rides in the kit as one more part, taken vertex for vertex from its avatar
// file beside the kit, so that it is drawn with everyone else.
//
// The tool then rebuilds each named Regular from kit + recipe and compares
// the result with the avatar file beside the kit, vertex for vertex and texel
// for texel. `--check` writes nothing and fails if the files on disk differ.
//
// The page is run offline in a headless browser with every request refused.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => {
    const at = args.indexOf(name);
    if (at < 0) return undefined;
    const [, value] = args.splice(at, 2);
    return value;
};
const check = args.includes("--check");
if (check) args.splice(args.indexOf("--check"), 1);
const out = path.resolve(
    flag("--out") || path.join(here, "../../frontend/public/models/regulars")
);
const pagePath = args[0];
if (!pagePath) {
    console.error(
        "Usage: node export-kit.mjs <The-Regulars-Wardrobe.html> [--out <folder>] [--check]"
    );
    process.exit(2);
}

/** The page's functions this tool calls, by the names its build gives them. */
const HOOK_NAMES = "U0,k0,W0,Ze,Uc,Lb,Tb,Ou,ji,Ui,Cx,$b,Nx,ea,D6,S6,R6";
/** Where the page starts itself: the hook goes just before. */
const START = "k6().catch(";

const SHEET = { width: 1024, height: 896, columns: 2, rows: 2 };
const PRINT_HEIGHT = 400;
/**
 * What a look chooses, in the order of a part's slot number. Every recipe
 * wears choice 0 of "body" (arms and hands); a figure wears none of the first
 * five and its own number in "figure".
 */
const SLOTS = ["body", "head", "top", "bottom", "shoe", "role", "figure"];
/** A vertex with this dye reads the painted sheet instead of a dye. */
const PAINTED = 255;
/** Whole characters carried as one part: avatar file and choice number. */
const FIGURES = { Pip: { file: "pip", choice: 1 } };
/** Avatar file of each named recipe, beside the kit. */
const FILES = {
    Haze: "haze",
    Orbit: "orbit",
    Summer: "summer",
    Lime: "lime",
    Orange: "orange",
    Lemon: "lemon",
    Tide: "tide",
    Lumen: "lumen",
    Ember: "ember",
    Luna: "luna",
    "Luna Entrance": "luna-entrance",
    "Luna Lemonade": "luna-lemonade",
    "Luna Boats": "luna-boats",
};

async function runPage() {
    const html = fs.readFileSync(pagePath, "utf8");
    if (html.split(START).length !== 2)
        throw new Error(
            "This is not the wardrobe build this tool knows (Regulars 5)"
        );
    const hooked = html.replace(
        START,
        `window.__regulars={${HOOK_NAMES}};${START}`
    );
    const { chromium } = createRequire(import.meta.url)("playwright");
    const browser = await chromium.launch();
    try {
        const context = await browser.newContext();
        // Nothing leaves the machine: the page is self-contained.
        await context.route("**/*", (route) => route.abort());
        const page = await context.newPage();
        await page.setContent(hooked, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => !!window.__regulars, null, {
            timeout: 120_000,
        });
        const data = JSON.parse(
            await page.evaluate(
                fs.readFileSync(path.join(here, "page-export.js"), "utf8")
            )
        );
        // The same browser decodes a figure's painted sheet, so the kit holds
        // the very texels a visitor's browser shows for the avatar file.
        data.figures = [];
        for (const [name, { file, choice }] of Object.entries(FIGURES)) {
            const avatar = readGlb(path.join(out, file + ".vrm"));
            const paint = await page.evaluate(async (text) => {
                const bitmap = await createImageBitmap(
                    new Blob([
                        Uint8Array.from(atob(text), (c) => c.charCodeAt(0)),
                    ]),
                    { colorSpaceConversion: "none", premultiplyAlpha: "none" }
                );
                const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
                const context = canvas.getContext("2d");
                context.drawImage(bitmap, 0, 0);
                const { data } = context.getImageData(
                    0,
                    0,
                    bitmap.width,
                    bitmap.height
                );
                let binary = "";
                for (let i = 0; i < data.length; i += 0x8000)
                    binary += String.fromCharCode.apply(
                        null,
                        data.subarray(i, i + 0x8000)
                    );
                return {
                    width: bitmap.width,
                    height: bitmap.height,
                    data: btoa(binary),
                };
            }, avatar.image(0).toString("base64"));
            data.figures.push({ name, file, choice, avatar, paint });
        }
        return data;
    } finally {
        await browser.close();
    }
}

const bytes = (text) => Buffer.from(text, "base64");
const typed = (text, Type) => {
    const buffer = bytes(text);
    return new Type(
        buffer.buffer.slice(
            buffer.byteOffset,
            buffer.byteOffset + buffer.byteLength
        )
    );
};

/** A figure's own mesh, read from its avatar file. */
function figureMesh(avatar) {
    const primitive = avatar.json.meshes[0].primitives[0];
    const read = (name) => avatar.array(primitive.attributes[name]);
    return {
        position: read("POSITION"),
        normal: read("NORMAL"),
        sheet: read("TEXCOORD_0"),
        joints: read("JOINTS_0"),
        weights: read("WEIGHTS_0"),
        indices: avatar.array(primitive.indices),
    };
}

function buildGlb(data) {
    const figures = data.figures.map((figure) => ({
        ...figure,
        mesh: figureMesh(figure.avatar),
    }));
    const recipeCount = typed(data.position, Float32Array).length / 3;
    const recipeIndices = typed(data.indices, Uint32Array);
    const count =
        recipeCount +
        figures.reduce((n, figure) => n + figure.mesh.position.length / 3, 0);
    if (count > 65535) throw new Error("The kit needs 32-bit indices");
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const sheet = new Float32Array(count * 2);
    const joints = new Uint8Array(count * 4);
    const weights = new Uint8Array(count * 4);
    const partOf = new Uint8Array(count * 4);
    const indices = new Uint16Array(
        recipeIndices.length +
            figures.reduce((n, figure) => n + figure.mesh.indices.length, 0)
    );
    position.set(typed(data.position, Float32Array));
    normal.set(typed(data.normal, Float32Array));
    sheet.set(typed(data.sheet, Float32Array));
    const meta = typed(data.meta, Uint8Array);
    const parts = data.parts.slice();
    // Each part's indices count from its own first vertex; the kit is one
    // mesh, so they count from the kit's.
    for (const part of data.parts) {
        for (
            let i = part.indices[0];
            i < part.indices[0] + part.indices[1];
            i++
        )
            indices[i] = recipeIndices[i] + part.vertices[0];
        for (
            let v = part.vertices[0];
            v < part.vertices[0] + part.vertices[1];
            v++
        ) {
            joints[v * 4] = meta[v * 5];
            joints[v * 4 + 1] = meta[v * 5 + 1];
            weights[v * 4] = 255 - meta[v * 5 + 2];
            weights[v * 4 + 1] = meta[v * 5 + 2];
            partOf.set(
                [part.slot, part.variant, meta[v * 5 + 3], meta[v * 5 + 4]],
                v * 4
            );
        }
    }
    let vertexAt = recipeCount;
    let indexAt = recipeIndices.length;
    for (const { name, choice, mesh, paint } of figures) {
        const vertices = mesh.position.length / 3;
        position.set(mesh.position, vertexAt * 3);
        normal.set(mesh.normal, vertexAt * 3);
        sheet.set(mesh.sheet, vertexAt * 2);
        joints.set(mesh.joints, vertexAt * 4);
        weights.set(mesh.weights, vertexAt * 4);
        const lower = [Infinity, Infinity, Infinity];
        const upper = [-Infinity, -Infinity, -Infinity];
        for (let v = 0; v < vertices; v++) {
            partOf.set(
                [SLOTS.indexOf("figure"), choice, PAINTED, 0],
                (vertexAt + v) * 4
            );
            for (let axis = 0; axis < 3; axis++) {
                const value = mesh.position[v * 3 + axis];
                lower[axis] = Math.min(lower[axis], value);
                upper[axis] = Math.max(upper[axis], value);
            }
        }
        for (let i = 0; i < mesh.indices.length; i++)
            indices[indexAt + i] = mesh.indices[i] + vertexAt;
        parts.push({
            label: name,
            slot: SLOTS.indexOf("figure"),
            variant: choice,
            vertices: [vertexAt, vertices],
            indices: [indexAt, mesh.indices.length],
            min: lower,
            max: upper,
            panels: [],
            paint: [0, 0, paint.width, paint.height],
        });
        vertexAt += vertices;
        indexAt += mesh.indices.length;
    }
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < position.length; i++) {
        min[i % 3] = Math.min(min[i % 3], position[i]);
        max[i % 3] = Math.max(max[i % 3], position[i]);
    }

    const chunks = [];
    const bufferViews = [];
    const accessors = [];
    let length = 0;
    const view = (array, target) => {
        const data = Buffer.from(
            array.buffer,
            array.byteOffset,
            array.byteLength
        );
        const index = bufferViews.push({
            buffer: 0,
            byteOffset: length,
            byteLength: data.length,
            ...(target ? { target } : {}),
        });
        const pad = (4 - (data.length % 4)) % 4;
        chunks.push(data, Buffer.alloc(pad));
        length += data.length + pad;
        return index - 1;
    };
    const accessor = (array, type, size, extra = {}, target = 34962) =>
        accessors.push({
            bufferView: view(array, target),
            componentType:
                array instanceof Float32Array
                    ? 5126
                    : array instanceof Uint16Array
                    ? 5123
                    : 5121,
            count: array.length / size,
            type,
            ...extra,
        }) - 1;
    const inverseBind = accessor(
        new Float32Array(data.skeleton.inverseBind),
        "MAT4",
        16,
        {},
        null
    );
    const index = accessor(indices, "SCALAR", 1, {}, 34963);
    const attributes = {
        POSITION: accessor(position, "VEC3", 3, { min, max }),
        NORMAL: accessor(normal, "VEC3", 3),
        TEXCOORD_0: accessor(sheet, "VEC2", 2),
        JOINTS_0: accessor(joints, "VEC4", 4),
        WEIGHTS_0: accessor(weights, "VEC4", 4, { normalized: true }),
        // slot, choice, dye (255: painted), fabric cell
        _PART: accessor(partOf, "VEC4", 4),
    };
    const nodes = data.skeleton.nodes.slice();
    const meshNode = nodes.push({ name: "Regulars kit", mesh: 0, skin: 0 }) - 1;
    const kit = {
        kit: 1,
        generator: "Oncyber Regulars 5",
        slots: SLOTS,
        dyes: data.names.dyes,
        names: {
            tops: data.names.tops,
            bottoms: data.names.bottoms,
            shoes: data.names.shoes,
            roles: data.names.roles,
        },
        sheet: {
            ...SHEET,
            fabric: "fabric.ktx2",
            prints: "prints.ktx2",
            printHeight: PRINT_HEIGHT,
            paint: "paint.ktx2",
        },
        painted: PAINTED,
        figures: Object.fromEntries(
            figures.map(({ name, choice }) => [name, choice])
        ),
        parts,
    };
    const json = {
        asset: { version: "2.0", generator: "Oncyber Regulars kit" },
        scene: 0,
        scenes: [{ nodes: [0, meshNode] }],
        nodes,
        skins: [
            {
                skeleton: 0,
                inverseBindMatrices: inverseBind,
                joints: data.skeleton.nodes.map((_node, i) => i),
            },
        ],
        meshes: [
            {
                name: "Regulars kit",
                primitives: [
                    {
                        attributes,
                        indices: index,
                        material: 0,
                        mode: 4,
                        extras: { regulars: kit },
                    },
                ],
            },
        ],
        materials: [
            {
                name: "Regulars",
                extensions: { KHR_materials_unlit: {} },
                pbrMetallicRoughness: {
                    baseColorFactor: [1, 1, 1, 1],
                    metallicFactor: 0,
                    roughnessFactor: 1,
                },
            },
        ],
        accessors,
        bufferViews,
        buffers: [{ byteLength: length }],
        extensionsUsed: ["VRM", "KHR_materials_unlit"],
        extensions: { VRM: data.vrm },
        extras: { regulars: { kit: 1 } },
    };
    let text = Buffer.from(JSON.stringify(json), "utf8");
    text = Buffer.concat([
        text,
        Buffer.alloc((4 - (text.length % 4)) % 4, 0x20),
    ]);
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(12 + 8 + text.length + 8 + length, 8);
    const chunk = (size, type) => {
        const head = Buffer.alloc(8);
        head.writeUInt32LE(size, 0);
        head.writeUInt32LE(type, 4);
        return head;
    };
    return Buffer.concat([
        header,
        chunk(text.length, 0x4e4f534a),
        text,
        chunk(length, 0x004e4942),
        ...chunks,
    ]);
}

/**
 * One level of 8-bit texels in a KTX2 file, Zstandard inside: one channel
 * (a grey sheet, read as numbers) or four (a painted sheet, sRGB colours).
 */
function buildKtx2(pixels, width, height, channels = 1) {
    const level = zlib.zstdCompressSync(pixels, {
        params: { [zlib.constants.ZSTD_c_compressionLevel]: 19 },
    });
    const pair = (key, value) => {
        const body = Buffer.from(`${key}\0${value}\0`, "utf8");
        const head = Buffer.alloc(4);
        head.writeUInt32LE(body.length, 0);
        return Buffer.concat([
            head,
            body,
            Buffer.alloc((4 - (body.length % 4)) % 4),
        ]);
    };
    // Sorted by key, as the format asks.
    const keyValues = Buffer.concat([
        pair("KTXorientation", "rd"),
        pair("KTXwriter", "Oncyber Regulars kit"),
    ]);
    // Basic data format descriptor: unsigned 8-bit samples, R or R G B A.
    const descriptor = Buffer.alloc(4 + 24 + 16 * channels);
    descriptor.writeUInt32LE(descriptor.length, 0);
    descriptor.writeUInt32LE(0, 4); // vendor 0, descriptor type 0
    descriptor.writeUInt16LE(2, 8); // version
    descriptor.writeUInt16LE(24 + 16 * channels, 10); // block size
    descriptor.writeUInt8(1, 12); // colour model RGBSDA
    descriptor.writeUInt8(1, 13); // primaries BT.709
    descriptor.writeUInt8(channels === 1 ? 1 : 2, 14); // transfer: linear, sRGB
    descriptor.writeUInt8(0, 15); // flags
    // texel block 1x1x1x1 (stored minus one), zero bytes per plane when the
    // level is supercompressed
    for (let channel = 0; channel < channels; channel++) {
        const sample = 28 + 16 * channel;
        descriptor.writeUInt16LE(8 * channel, sample); // bit offset
        descriptor.writeUInt8(7, sample + 2); // bit length minus one
        // channel R G B, or alpha (15), which is never sRGB-encoded (linear)
        descriptor.writeUInt8(channel === 3 ? 15 | 0x10 : channel, sample + 3);
        descriptor.writeUInt32LE(0, sample + 8); // lower
        descriptor.writeUInt32LE(255, sample + 12); // upper
    }
    const headerLength = 12 + 9 * 4 + 4 * 4 + 2 * 8 + 3 * 8;
    const descriptorOffset = headerLength;
    const keyValueOffset = descriptorOffset + descriptor.length;
    const levelOffset = keyValueOffset + keyValues.length;
    const header = Buffer.alloc(headerLength);
    Buffer.from([
        0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a,
    ]).copy(header, 0);
    let at = 12;
    for (const value of [
        channels === 1 ? 9 : 43, // VK_FORMAT_R8_UNORM, R8G8B8A8_SRGB
        1, // type size
        width,
        height,
        0, // depth
        0, // layers
        1, // faces
        1, // levels
        2, // supercompression: Zstandard
        descriptorOffset,
        descriptor.length,
        keyValueOffset,
        keyValues.length,
    ]) {
        header.writeUInt32LE(value, at);
        at += 4;
    }
    at += 16; // no supercompression global data
    header.writeBigUInt64LE(BigInt(levelOffset), at);
    header.writeBigUInt64LE(BigInt(level.length), at + 8);
    header.writeBigUInt64LE(BigInt(pixels.length), at + 16);
    return Buffer.concat([header, descriptor, keyValues, level]);
}

function readGlb(file) {
    const data = fs.readFileSync(file);
    const jsonLength = data.readUInt32LE(12);
    const json = JSON.parse(data.toString("utf8", 20, 20 + jsonLength));
    const bin = data.subarray(20 + jsonLength + 8);
    const array = (index) => {
        const accessor = json.accessors[index];
        const view = json.bufferViews[accessor.bufferView];
        const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[
            accessor.type
        ];
        const Type = {
            5121: Uint8Array,
            5123: Uint16Array,
            5125: Uint32Array,
            5126: Float32Array,
        }[accessor.componentType];
        const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
        return new Type(
            bin.buffer.slice(
                bin.byteOffset + start,
                bin.byteOffset +
                    start +
                    accessor.count * size * Type.BYTES_PER_ELEMENT
            )
        );
    };
    const image = (index) => {
        const view = json.bufferViews[json.images[index].bufferView];
        return bin.subarray(
            view.byteOffset || 0,
            (view.byteOffset || 0) + view.byteLength
        );
    };
    return { json, array, image };
}

/** 8-bit RGB, not interlaced: what the wardrobe page writes. */
function readPng(data) {
    let at = 8;
    let width = 0;
    let height = 0;
    const parts = [];
    while (at < data.length) {
        const size = data.readUInt32BE(at);
        const type = data.toString("ascii", at + 4, at + 8);
        const body = data.subarray(at + 8, at + 8 + size);
        if (type === "IHDR") {
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
            if (body[8] !== 8 || body[9] !== 2 || body[12] !== 0)
                throw new Error("Unexpected sheet format");
        } else if (type === "IDAT") parts.push(body);
        at += 12 + size;
    }
    const raw = zlib.inflateSync(Buffer.concat(parts));
    const stride = width * 3;
    const pixels = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)];
        const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let x = 0; x < stride; x++) {
            const left = x >= 3 ? pixels[y * stride + x - 3] : 0;
            const up = y ? pixels[(y - 1) * stride + x] : 0;
            const corner = y && x >= 3 ? pixels[(y - 1) * stride + x - 3] : 0;
            let predicted = 0;
            if (filter === 1) predicted = left;
            else if (filter === 2) predicted = up;
            else if (filter === 3) predicted = (left + up) >> 1;
            else if (filter === 4) {
                const p = left + up - corner;
                const a = Math.abs(p - left);
                const b = Math.abs(p - up);
                const c = Math.abs(p - corner);
                predicted = a <= b && a <= c ? left : b <= c ? up : corner;
            }
            pixels[y * stride + x] = (line[x] + predicted) & 255;
        }
    }
    return { width, height, pixels };
}

/** The page's colour rule: one dye (r, g, b, strength) and a shade. */
function tone(dye, shade, channel) {
    if (dye[3] === 0) {
        const t = Math.max(0, Math.min(1, shade - 0.27));
        return Math.round(
            Math.min(
                255,
                [237 + 50 * t, 48 + 154 * t, 27 + 57 * t * t][channel]
            )
        );
    }
    const s = dye[3] === 255 ? shade : 1 + (shade - 1) * (dye[3] / 255);
    return Math.min(
        255,
        Math.round(
            dye[channel] * Math.min(s, 1) +
                Math.max(s - 1, 0) * (dye[channel] * 0.79 + 50) +
                (1 - Math.min(1, s)) * [7, 7, 13][channel]
        )
    );
}

/** Rebuild every named Regular from kit + recipe; compare with its file. */
function verify(data, folder) {
    const position = typed(data.position, Float32Array);
    const normal = typed(data.normal, Float32Array);
    const sheet = typed(data.sheet, Float32Array);
    const meta = typed(data.meta, Uint8Array);
    const indices = typed(data.indices, Uint32Array);
    const fabric = bytes(data.fabric.data);
    const problems = [];
    for (const [name, file] of Object.entries(FILES)) {
        const recipe = data.recipes[name];
        const target = path.join(folder, file + ".vrm");
        if (!fs.existsSync(target)) {
            problems.push(`${name}: ${file}.vrm is missing`);
            continue;
        }
        const avatar = readGlb(target);
        const primitive = avatar.json.meshes[0].primitives[0];
        // What this look chooses in each slot (see SLOTS).
        const choice = [
            0,
            recipe.head,
            recipe.top,
            recipe.bottom,
            recipe.shoe,
            recipe.role ? data.names.roles.indexOf(recipe.role) + 1 : 0,
        ];
        const worn = data.parts.filter(
            (part) => choice[part.slot] === part.variant
        );
        const want = {
            position: avatar.array(primitive.attributes.POSITION),
            normal: avatar.array(primitive.attributes.NORMAL),
            sheet: avatar.array(primitive.attributes.TEXCOORD_0),
            joints: avatar.array(primitive.attributes.JOINTS_0),
            weights: avatar.array(primitive.attributes.WEIGHTS_0),
            indices: avatar.array(primitive.indices),
        };
        let v = 0;
        let i = 0;
        let same =
            want.position.length / 3 ===
                worn.reduce((n, part) => n + part.vertices[1], 0) &&
            want.indices.length ===
                worn.reduce((n, part) => n + part.indices[1], 0);
        for (const part of worn) {
            if (!same) break;
            for (let k = 0; k < part.indices[1]; k++, i++)
                same &&= want.indices[i] === indices[part.indices[0] + k] + v;
            for (let k = 0; k < part.vertices[1]; k++, v++) {
                const from = part.vertices[0] + k;
                for (let axis = 0; axis < 3; axis++)
                    same &&=
                        want.position[v * 3 + axis] ===
                            position[from * 3 + axis] &&
                        Object.is(
                            want.normal[v * 3 + axis],
                            normal[from * 3 + axis]
                        );
                for (let axis = 0; axis < 2; axis++)
                    same &&=
                        want.sheet[v * 2 + axis] === sheet[from * 2 + axis];
                same &&=
                    want.joints[v * 4] === meta[from * 5] &&
                    want.joints[v * 4 + 1] === meta[from * 5 + 1] &&
                    want.weights[v * 4 + 1] === meta[from * 5 + 2] &&
                    want.weights[v * 4] === 255 - meta[from * 5 + 2];
            }
        }
        if (!same) problems.push(`${name}: the shape differs from ${file}.vrm`);
        const atlas = readPng(avatar.image(0));
        const dyes = data.dyes[name];
        const print = recipe.role ? bytes(data.prints[recipe.role]) : null;
        let worst = 0;
        const compare = (x, y, dye, shade) => {
            for (let channel = 0; channel < 3; channel++)
                worst = Math.max(
                    worst,
                    Math.abs(
                        atlas.pixels[(y * atlas.width + x) * 3 + channel] -
                            tone(dye, shade, channel)
                    )
                );
        };
        for (const part of worn)
            for (const panel of part.panels) {
                const [left, top, width, height] = panel.at;
                const cellX = (panel.cell % 2) * SHEET.width;
                const cellY = (panel.cell >> 1) * SHEET.height;
                for (let y = top; y < top + height; y++)
                    for (let x = left; x < left + width; x++) {
                        const painted =
                            print && panel.dye === 7 && y < PRINT_HEIGHT
                                ? print[y * SHEET.width + x]
                                : 0;
                        compare(
                            x,
                            y,
                            dyes[painted || panel.dye],
                            fabric[
                                (cellY + y) * data.fabric.width + cellX + x
                            ] / 128
                        );
                    }
            }
        for (let row = 0; row < 64; row++)
            for (let x = 0; x < 96; x++)
                compare(
                    x,
                    SHEET.height - 64 + row,
                    dyes[row >> 2],
                    (x * 1.32) / 95
                );
        if (worst) problems.push(`${name}: colours differ by up to ${worst}`);
        console.log(
            `${name.padEnd(14)} ${String(v).padStart(5)} vertices ${String(
                i / 3
            ).padStart(5)} triangles  shape ${
                same ? "identical" : "DIFFERENT"
            }  colours ${worst ? "differ by " + worst : "identical"}`
        );
    }
    // A figure is copied from its file, so its shape cannot differ; say what
    // went in.
    for (const { name, avatar, paint } of data.figures) {
        const primitive = avatar.json.meshes[0].primitives[0];
        console.log(
            `${name.padEnd(14)} ${String(
                avatar.json.accessors[primitive.attributes.POSITION].count
            ).padStart(5)} vertices ${String(
                avatar.json.accessors[primitive.indices].count / 3
            ).padStart(5)} triangles  its own shape, painted sheet ${
                paint.width
            } x ${paint.height}`
        );
    }
    return problems;
}

const data = await runPage();
const paint = data.figures[0].paint;
const files = {
    "kit.glb": buildGlb(data),
    "fabric.ktx2": buildKtx2(
        bytes(data.fabric.data),
        data.fabric.width,
        data.fabric.height
    ),
    "prints.ktx2": buildKtx2(
        Buffer.concat(data.names.roles.map((role) => bytes(data.prints[role]))),
        SHEET.width,
        PRINT_HEIGHT * data.names.roles.length
    ),
    "paint.ktx2": buildKtx2(bytes(paint.data), paint.width, paint.height, 4),
};
const problems = verify(data, out);
for (const [name, content] of Object.entries(files)) {
    const target = path.join(out, name);
    if (check) {
        if (!fs.existsSync(target) || !fs.readFileSync(target).equals(content))
            problems.push(`${name} on disk is not what the page builds`);
    } else {
        fs.mkdirSync(out, { recursive: true });
        fs.writeFileSync(target, content);
    }
    console.log(
        `${name.padEnd(12)} ${(content.length / 1024).toFixed(0)} kB${
            check ? "" : " written"
        }`
    );
}
if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
}
console.log(
    `${data.parts.length} parts and ${data.figures.length} figure; every named Regular rebuilds exactly from kit and recipe.`
);
