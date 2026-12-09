// A hotspot material's maps, made by the image models from the layout:
//
//   layout ─ edit ─ base colour ─┬─ surface normals ─┐
//                                ├─ metric depth ────┼─ normal map, ambient occlusion
//                                └─ edit ─ roughness ┘
//   prompt ─ image (transparent) ─ decals
//
// The normal map comes from the perception model rather than from asking
// an image model to paint one: a flat atlas seen head-on is a photo of a
// surface, and its camera-space normals are a tangent-space normal map
// already, aligned to the pixel. Depth gives height, and height gives
// ambient occlusion. Roughness is the one map asked for in words.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { decodeDepthImage } from "./hilbert.mjs";
import { download, imageInput, run } from "./fal.mjs";
import { layoutSvg } from "./hotspot.mjs";
import { MODELS } from "./models.mjs";
import { decodeNormals, orientNormals, turnNormals } from "./perception.mjs";
import { readPixels } from "./image.mjs";

export function basePrompt(material) {
    return [
        "Turn this layout into a hotspot texture atlas for a real-time PBR game engine.",
        "Every grey rectangle becomes one finished, self-contained patch of the same material,",
        "filling its rectangle exactly, edge to edge, with its own worn edges and bevel highlights",
        "along the rectangle's border. Keep every rectangle exactly where it is and the same size;",
        "keep the black gutters black.",
        "Each rectangle is ONE continuous piece: no seams, joints, plank lines, tiles or",
        "panel divisions inside a rectangle (the 3D model already has those as geometry).",
        "Grain and brushing run along the rectangle's long side.",
        `Material: ${material}.`,
        "Flat, evenly lit albedo seen straight on: no shadows, no light gradients, no perspective,",
        "no directional streaks, no text or logos. Large rectangles are big surfaces, the long thin",
        "strips are trims and edges.",
    ].join(" ");
}

export const ROUGHNESS_PROMPT =
    "Convert this texture into its PBR roughness map, aligned pixel for pixel: grayscale only, " +
    "white is rough and matte, black is smooth and glossy. Worn, polished or wet spots are darker, " +
    "dust, chips and porous areas lighter. Keep every shape exactly in place; keep gutters black.";

export function decalPrompt(what, material) {
    return (
        `A single tileable decal for a game: ${what}, as it would appear on ${material}. ` +
        "Seen straight on, centred, on a fully transparent background with soft natural alpha edges. " +
        "No surface behind it, no shadow, no frame, no text."
    );
}

/** Box blur on a float field (separable, `r` pixels, edges clamped). */
function blur(field, width, height, r) {
    const tmp = new Float32Array(field.length);
    const out = new Float32Array(field.length);
    const pass = (src, dst, w, h, stepIn, stepOut) => {
        for (let line = 0; line < h; line++) {
            let sum = 0;
            const at = (k) =>
                src[line * stepOut + Math.min(w - 1, Math.max(0, k)) * stepIn];
            for (let k = -r; k <= r; k++) sum += at(k);
            for (let k = 0; k < w; k++) {
                dst[line * stepOut + k * stepIn] = sum / (2 * r + 1);
                sum += at(k + r + 1) - at(k - r);
            }
        }
    };
    pass(field, tmp, width, height, 1, width);
    pass(tmp, out, height, width, width, 1);
    return out;
}

/**
 * Normal map (OpenGL / glTF convention: x right, y up, z out of the
 * surface) and ambient occlusion from the atlas's perception maps.
 */
export function surfaceMaps(depthImage, normalImage) {
    const { width, height } = depthImage;
    const depth = decodeDepthImage(depthImage).depth;
    const stored = decodeNormals(normalImage);
    const { signs, matrix, error } = orientNormals(
        stored,
        depth,
        width,
        height,
        40,
    );
    const n = turnNormals(stored, matrix);
    const normal = new Uint8Array(width * height * 3);
    for (let i = 0; i < width * height; i++) {
        // Camera frame (x right, y down, z forward, facing -z) to tangent.
        const t = [n[i * 3], -n[i * 3 + 1], -n[i * 3 + 2]];
        if (!(t[2] > 0.05)) t.splice(0, 3, 0, 0, 1);
        for (let k = 0; k < 3; k++)
            normal[i * 3 + k] = Math.round((t[k] * 0.5 + 0.5) * 255);
    }
    // Height is minus depth; cavities are lower than their surroundings.
    const finite = Array.from(depth)
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
    const span =
        finite[Math.floor(finite.length * 0.98)] -
            finite[Math.floor(finite.length * 0.02)] || 1;
    const heightField = Float32Array.from(depth, (d) =>
        Number.isFinite(d) ? -d / span : 0,
    );
    const ao = new Uint8Array(width * height);
    const near = blur(
        heightField,
        width,
        height,
        Math.max(2, Math.round(width / 256)),
    );
    const far = blur(
        heightField,
        width,
        height,
        Math.max(6, Math.round(width / 64)),
    );
    for (let i = 0; i < ao.length; i++) {
        const cavity =
            Math.max(0, near[i] - heightField[i]) * 2 +
            Math.max(0, far[i] - heightField[i]);
        ao[i] = Math.round(255 * Math.max(0.35, 1 - cavity * 1.5));
    }
    return {
        width,
        height,
        normal,
        ao,
        normalSigns: signs,
        orientationError: error,
    };
}

/** Packs occlusion (R), roughness (G) and metalness (B) the glTF way. */
export function packOrm(ao, roughness, width, height, metalness = 0) {
    const out = new Uint8Array(width * height * 3);
    for (let i = 0; i < width * height; i++) {
        out[i * 3] = ao[i];
        out[i * 3 + 1] = roughness[i];
        out[i * 3 + 2] = metalness;
    }
    return out;
}

const raw = (data, width, height, channels) =>
    sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
        raw: { width, height, channels },
    });

/**
 * Makes every map of a hotspot material into `out`: layout.png,
 * basecolor.png, normal.png, orm.png (+ the perception maps it came from).
 */
export async function makeAtlas({
    material,
    out,
    size = 2048,
    resolution = "2K",
    metalness = 0,
    log = () => {},
}) {
    await mkdir(out, { recursive: true });
    const layout = await sharp(Buffer.from(layoutSvg(size)))
        .png()
        .toBuffer();
    await writeFile(join(out, "layout.png"), layout);
    log("atlas: base colour");
    const base = await run(
        MODELS.edit,
        {
            prompt: basePrompt(material),
            image_urls: [await imageInput(layout)],
            aspect_ratio: "1:1",
            resolution,
            output_format: "png",
        },
        { log },
    );
    const baseBytes = await sharp(await download(base.images[0].url))
        .resize(size, size, { fit: "fill" })
        .png()
        .toBuffer();
    await writeFile(join(out, "basecolor.png"), baseBytes);
    return finishAtlas({ out, size, baseBytes, resolution, metalness, log });
}

/** The maps after the base colour (rerun alone from a saved basecolor.png). */
export async function finishAtlas({
    out,
    size,
    baseBytes,
    resolution = "2K",
    metalness = 0,
    log = () => {},
}) {
    log("atlas: normals, depth, roughness");
    const input = await imageInput(baseBytes);
    const [normals, depth, rough] = await Promise.all([
        run(
            MODELS.perception,
            {
                image_url: input,
                task: "surface_normals",
                resolution,
                thinking_level: "high",
            },
            { log },
        ),
        run(
            MODELS.perception,
            {
                image_url: input,
                task: "metric_depth",
                resolution,
                thinking_level: "high",
            },
            { log },
        ),
        run(
            MODELS.edit,
            {
                prompt: ROUGHNESS_PROMPT,
                image_urls: [input],
                aspect_ratio: "1:1",
                resolution,
                output_format: "png",
            },
            { log },
        ),
    ]);
    const files = {
        "atlas-normals.png": await download(normals.image.url),
        "atlas-depth.png": await download(depth.image.url),
        "roughness.png": await download(rough.images[0].url),
    };
    for (const [name, bytes] of Object.entries(files))
        await writeFile(join(out, name), bytes);
    return packAtlas({ out, size, files, metalness });
}

/** Turns saved perception maps and roughness into normal.png and orm.png. */
export async function packAtlas({ out, size, files, metalness = 0 }) {
    const at = { width: size, height: size };
    const maps = surfaceMaps(
        await readPixels(files["atlas-depth.png"], at),
        await readPixels(files["atlas-normals.png"], at),
    );
    const roughness = await sharp(files["roughness.png"])
        .resize(size, size, { fit: "fill" })
        .greyscale()
        .raw()
        .toBuffer();
    await writeFile(
        join(out, "normal.png"),
        await raw(maps.normal, size, size, 3).png().toBuffer(),
    );
    await writeFile(
        join(out, "orm.png"),
        await raw(
            packOrm(
                maps.ao,
                roughness,
                size,
                size,
                Math.round(Math.min(1, Math.max(0, metalness)) * 255),
            ),
            size,
            size,
            3,
        )
            .png()
            .toBuffer(),
    );
    return {
        normalSigns: maps.normalSigns,
        orientationError: maps.orientationError,
    };
}

/** One decal as a transparent PNG. */
export async function makeDecal({
    what,
    material,
    out,
    name,
    resolution = "1K",
    log = () => {},
}) {
    const result = await run(
        MODELS.image,
        {
            prompt: decalPrompt(what, material),
            background: "transparent",
            output_format: "png",
            aspect_ratio: "1:1",
            resolution,
        },
        { log },
    );
    const bytes = await download(result.images[0].url);
    await writeFile(join(out, `${name}.png`), bytes);
    return bytes;
}
