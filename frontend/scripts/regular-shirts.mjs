// Bake a small, finite set of public outfit models. The transport already
// carries a VRM URL, including to frames that know nothing about our picker.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
    shirtMasks,
    shirts,
    shirtPath,
} from "../features/avatar-picker/regularShirts.ts";

const root = new URL("../public/", import.meta.url);
const linear = Array.from({ length: 256 }, (_, i) => {
    const c = i / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const srgb = (x) =>
    Math.round(
        255 *
            Math.min(
                1,
                x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
            )
    );
const align = (n) => (n + 3) & ~3;

// Use the same luminance curve as the Home shader. Each of the eight
// single-material models dedicates the top 400 rows and two dye ramps
// to the shirt. Verify the layout against the picker's vertex masks.
function lightMap(id, gltf, bin, data, info) {
    const { width, height, channels } = info;
    assert(width === 1024 && height === 896 && channels === 4);
    const [first, end, gain] = shirtMasks[id];
    const cloth = (y) => y < 400 || (y >= 860 && y < 868);
    const uv =
        gltf.accessors[gltf.meshes[0].primitives[0].attributes.TEXCOORD_0];
    const view = gltf.bufferViews[uv.bufferView];
    assert(uv.componentType === 5126 && uv.type === "VEC2" && uv.count >= end);
    for (let i = 0; i < uv.count; i++) {
        const at =
            view.byteOffset + (uv.byteOffset || 0) + i * (view.byteStride || 8);
        const y = Math.floor(bin.readFloatLE(at + 4) * height);
        assert.equal(
            cloth(y),
            i >= first && i < end,
            id + " texture layout changed at " + i
        );
    }
    const light = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
        if (!cloth(y)) continue;
        for (let p = y * width; p < (y + 1) * width; p++) {
            const i = 4 * p;
            const luma =
                0.28 * linear[data[i]] +
                0.56 * linear[data[i + 1]] +
                0.16 * linear[data[i + 2]];
            light[p] = gain * Math.max(0.001, luma) ** 0.65;
        }
    }
    return light;
}

export async function buildShirts(id, output = root) {
    assert(Object.hasOwn(shirtMasks, id));
    const src = await readFile(
        new URL(
            "models/regulars/" + id.slice("regulars-".length) + ".vrm",
            root
        )
    );
    const size = src.readUInt32LE(12);
    const gltf = JSON.parse(src.toString("utf8", 20, 20 + size));
    const bin = src.subarray(28 + size);
    const image = gltf.bufferViews[gltf.images[0].bufferView];
    const start = image.byteOffset;
    // The embedded texture is last. Leave geometry, rig and all offsets alone.
    assert(gltf.images.length === 1 && gltf.images[0].mimeType === "image/png");
    assert.equal(align(start + image.byteLength), bin.length);
    const { data, info } = await sharp(
        bin.subarray(start, start + image.byteLength)
    )
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const light = lightMap(id, gltf, bin, data, info);
    for (const [index, shirt] of shirts.entries()) {
        const path = shirtPath(id, index);
        if (!path) continue;
        const dye = shirt.paint
            .slice(1)
            .match(/../g)
            .map((c) => linear[parseInt(c, 16)]);
        for (let p = 0; p < light.length; p++) {
            if (!light[p]) continue;
            for (let k = 0; k < 3; k++)
                data[4 * p + k] = srgb(dye[k] * light[p]);
        }
        const png = await sharp(data, { raw: info })
            .png({ compressionLevel: 3 })
            .toBuffer();
        image.byteLength = png.length;
        const length = align(start + png.length);
        gltf.buffers[0].byteLength = length;
        const json = Buffer.from(JSON.stringify(gltf));
        const offset = 20 + align(json.length);
        const out = Buffer.alloc(offset + 8 + length);
        src.copy(out, 0, 0, 20);
        out.writeUInt32LE(out.length, 8);
        out.writeUInt32LE(offset - 20, 12);
        json.copy(out, 20);
        out.fill(32, 20 + json.length, offset);
        out.writeUInt32LE(length, offset);
        out.write("BIN\0", offset + 4, "ascii");
        bin.copy(out, offset + 8, 0, start);
        png.copy(out, offset + 8 + start);
        const file = new URL(path.slice(1), output);
        await mkdir(new URL(".", file), { recursive: true });
        await writeFile(file, out);
    }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    for (const id of Object.keys(shirtMasks)) await buildShirts(id);
}
