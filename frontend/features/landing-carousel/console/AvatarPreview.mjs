// Rebuild with node frontend/features/landing-carousel/console/AvatarPreview.mjs.
// Keep the original CC0 rig, indices, material and metadata. Only the final
// PNG in this model is replaced, at the same dimensions.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const assets = new URL("../../../public/", import.meta.url);
const source = await readFile(new URL("models/regulars/orange.vrm", assets));
const end = 20 + source.readUInt32LE(12);
const scene = JSON.parse(source.toString("utf8", 20, end));
const [image] = scene.images;
const view = scene.bufferViews[image.bufferView];
const pixels = end + 8 + view.byteOffset;
if (
    scene.images.length !== 1 ||
    image.mimeType !== "image/png" ||
    pixels + view.byteLength < source.length - 3
)
    throw new Error("Expected one PNG at the end of the Orange model");

const webp = await sharp(source.subarray(pixels, pixels + view.byteLength))
    .webp({ quality: 90, effort: 6, smartSubsample: true })
    .toBuffer();
image.mimeType = "image/webp";
view.byteLength = webp.length;
scene.extensionsUsed.push("EXT_texture_webp");
scene.extensionsRequired = ["EXT_texture_webp"];
scene.textures[0] = {
    sampler: 0,
    extensions: { EXT_texture_webp: { source: 0 } },
};

// GLB chunks are aligned to four bytes. Preserve the little-endian headers.
function align(bytes, fill) {
    return Buffer.concat([
        bytes,
        Buffer.alloc((4 - (bytes.length % 4)) % 4, fill),
    ]);
}

const binary = align(
    Buffer.concat([source.subarray(end + 8, pixels), webp]),
    0
);
scene.buffers[0].byteLength = binary.length;
const json = align(Buffer.from(JSON.stringify(scene)), 32);
const header = source.subarray(0, 20);
header.writeUInt32LE(28 + json.length + binary.length, 8);
header.writeUInt32LE(json.length, 12);
const binHeader = source.subarray(end, end + 8);
binHeader.writeUInt32LE(binary.length, 0);
await writeFile(
    new URL("console-home/avatars/orange.glb", assets),
    Buffer.concat([header, json, binHeader, binary])
);
