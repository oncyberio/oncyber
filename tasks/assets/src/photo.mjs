// Picture to 3D: one picture (made from a prompt, or given) becomes a GLB
// through the perception model's metric depth and surface normals.
//
//   picture ─┬─ metric depth ──┐
//            ├─ surface normals ┼─ reconstruct ─ grid mesh ─ level ─ GLB
//            └─ (background) ───┘   (perception.mjs) (mesh.mjs)
//
// Every map is saved beside the GLB, so a step can be rerun from files
// (`maps`) without calling a model again.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { download, imageInput, run } from "./fal.mjs";
import {
    counts,
    material,
    meshNode,
    newDocument,
    scene,
    shrinkMeshes,
    texture,
    writeGlb,
} from "./glb.mjs";
import { readPixels, resized } from "./image.mjs";
import { bounds, gridMesh, levelOnFloor } from "./mesh.mjs";
import { MODELS } from "./models.mjs";
import { reconstruct } from "./perception.mjs";
import { detailNormalMap, ormFromRoughness } from "./surface.mjs";

const FILES = {
    color: "color.png",
    depth: "depth.png",
    normals: "normals.png",
    background: "background.png",
    backgroundDepth: "background-depth.png",
    backgroundNormals: "background-normals.png",
    albedo: "albedo.png",
    roughness: "roughness.png",
};

export const ALBEDO_PROMPT =
    "Convert this photo into its albedo map (diffuse base colour) for a PBR renderer, aligned " +
    "pixel for pixel. Remove all lighting: no shadows, no highlights, no glow from lamps, no " +
    "gradients across walls, floor or ceiling, no reflections. Every surface shows only its own " +
    "flat material colour and texture, as under perfectly even white light. Keep every shape, " +
    "edge, object and texture exactly where it is; do not add, remove or move anything.";

export const PHOTO_ROUGHNESS_PROMPT =
    "Convert this photo into its PBR roughness map, aligned pixel for pixel: grayscale only, " +
    "white is rough and matte (plaster, fabric, raw wood), black is smooth and glossy (glass, " +
    "polished floor, metal). Each surface gets the even grey of its material, ignoring the light " +
    "and shadows in the photo. Keep every shape and edge exactly in place.";

const ASPECTS = [
    "1:1",
    "4:3",
    "3:4",
    "3:2",
    "2:3",
    "16:9",
    "9:16",
    "5:4",
    "4:5",
];

/** The listed aspect ratio nearest a picture's own. */
export function nearestAspect(width, height) {
    const ratio = (a) => {
        const [w, h] = a.split(":").map(Number);
        return w / h;
    };
    return ASPECTS.reduce((best, a) =>
        Math.abs(Math.log(ratio(a) / (width / height))) <
        Math.abs(Math.log(ratio(best) / (width / height)))
            ? a
            : best
    );
}

/**
 * The filled-in background among a decomposition's layers: the one with
 * the fewest see-through pixels (the model does not always put it first).
 */
async function opaqueLayer(layers) {
    let best = null;
    for (const layer of layers) {
        const bytes = await download(layer.url);
        const { data, channels } = await readPixels(bytes);
        let clear = 0;
        if (channels === 4)
            for (let i = 3; i < data.length; i += 4) if (data[i] < 250) clear++;
        if (!best || clear < best.clear) best = { bytes, clear };
    }
    return best.bytes;
}

async function perceive(colorBytes, task, options, log) {
    const out = await run(
        MODELS.perception,
        {
            image_url: await imageInput(colorBytes),
            task,
            resolution: options.resolution ?? "2K",
            thinking_level: "high",
            ...(options.perceptionPrompt
                ? { prompt: options.perceptionPrompt }
                : {}),
        },
        { log }
    );
    return download(out.image.url);
}

/** Makes or loads every picture the reconstruction needs, saving each. */
export async function gatherMaps(options, log = () => {}) {
    const dir = options.out;
    await mkdir(dir, { recursive: true });
    const at = (name) => join(options.maps ?? dir, FILES[name]);
    const have = (name) => existsSync(at(name));
    const maps = {};
    if (have("color")) maps.color = await readFile(at("color"));
    else if (options.image) {
        maps.color = /^https?:/.test(options.image)
            ? await download(options.image)
            : await readFile(options.image);
    } else if (options.prompt) {
        log(`picture: ${options.prompt}`);
        const out = await run(
            MODELS.image,
            {
                prompt: options.prompt,
                aspect_ratio: options.aspect ?? "4:3",
                resolution: options.resolution ?? "2K",
                output_format: "png",
            },
            { log }
        );
        maps.color = await download(out.images[0].url);
    } else throw new Error("give a prompt, an image, or a folder of maps");
    await writeFile(join(dir, FILES.color), maps.color);
    const jobs = [];
    for (const [name, task] of [
        ["depth", "metric_depth"],
        ["normals", "surface_normals"],
    ]) {
        if (have(name)) maps[name] = await readFile(at(name));
        else
            jobs.push(
                perceive(maps.color, task, options, log).then((b) => {
                    maps[name] = b;
                })
            );
    }
    if (options.background) {
        if (have("background"))
            maps.background = await readFile(at("background"));
        else
            jobs.push(
                run(
                    MODELS.layers,
                    {
                        image_url: await imageInput(maps.color),
                        num_layers: 3,
                        resolution: options.resolution ?? "2K",
                    },
                    { log }
                ).then(async (out) => {
                    maps.background = await opaqueLayer(out.layers);
                })
            );
    }
    if (options.pbr) {
        // The picture without its light, and how rough each surface is.
        const { width, height } = await sharp(maps.color).metadata();
        for (const [name, prompt] of [
            ["albedo", ALBEDO_PROMPT],
            ["roughness", PHOTO_ROUGHNESS_PROMPT],
        ]) {
            if (have(name)) maps[name] = await readFile(at(name));
            else
                jobs.push(
                    imageInput(maps.color)
                        .then((input) =>
                            run(
                                MODELS.edit,
                                {
                                    prompt,
                                    image_urls: [input],
                                    aspect_ratio: nearestAspect(width, height),
                                    resolution: options.resolution ?? "2K",
                                    output_format: "png",
                                },
                                { log }
                            )
                        )
                        .then(async (out) => {
                            maps[name] = await download(out.images[0].url);
                        })
                );
        }
    }
    await Promise.all(jobs);
    if (maps.background) {
        const more = [];
        for (const [name, task] of [
            ["backgroundDepth", "metric_depth"],
            ["backgroundNormals", "surface_normals"],
        ]) {
            if (have(name)) maps[name] = await readFile(at(name));
            else
                more.push(
                    perceive(maps.background, task, options, log).then((b) => {
                        maps[name] = b;
                    })
                );
        }
        await Promise.all(more);
    }
    for (const [name, bytes] of Object.entries(maps))
        await writeFile(join(dir, FILES[name]), bytes);
    return maps;
}

async function sceneFrom(depthBytes, normalBytes, size, options) {
    const depth = await readPixels(depthBytes, size);
    const normals = normalBytes ? await readPixels(normalBytes, size) : null;
    return reconstruct(depth, normals, options);
}

/**
 * Pixels the background may fill: within `reach` (a share of the
 * picture's width) of a step in the main depth, and at least 3% further
 * away than the main surface there.
 */
export function behindSteps(main, bg, reach) {
    const { width, height, breaks } = main;
    const r = Math.max(2, Math.round(width * reach));
    const near = new Uint8Array(width * height);
    if (!breaks) return near;
    // Dilate the steps by r with two passes of a running window.
    const row = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        let last = -Infinity;
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            if (breaks.right[i] || breaks.down[i]) last = x;
            if (x - last <= r) row[i] = 1;
        }
        last = Infinity;
        for (let x = width - 1; x >= 0; x--) {
            const i = y * width + x;
            if (breaks.right[i] || breaks.down[i]) last = x;
            if (last - x <= r) row[i] = 1;
        }
    }
    for (let x = 0; x < width; x++) {
        let last = -Infinity;
        for (let y = 0; y < height; y++) {
            if (row[y * width + x]) last = y;
            if (y - last <= r) near[y * width + x] = 1;
        }
        last = Infinity;
        for (let y = height - 1; y >= 0; y--) {
            if (row[y * width + x]) last = y;
            if (last - y <= r) near[y * width + x] = 1;
        }
    }
    for (let i = 0; i < near.length; i++)
        if (!(bg.depth[i] > main.depth[i] * 1.03)) near[i] = 0;
    // Grown by a few pixels, to reach under the far side of each step:
    // the main surface is cut a grid cell wide there, and the background,
    // which agrees with it at that spot, closes the cut.
    const grow = Math.max(3, Math.round(width / 200));
    const wide = new Uint8Array(near.length);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            if (!near[y * width + x]) continue;
            for (let dy = -grow; dy <= grow; dy++) {
                const yy = y + dy;
                if (yy < 0 || yy >= height) continue;
                for (let dx = -grow; dx <= grow; dx++) {
                    const xx = x + dx;
                    if (xx >= 0 && xx < width) wide[yy * width + xx] = 1;
                }
            }
        }
    return wide;
}

/** The whole pipeline. Returns the report it also writes as report.json. */
export async function photoToGlb(options, log = () => {}) {
    const maps = await gatherMaps(options, log);
    const color = await readPixels(maps.color);
    // The maps are pixel-aligned with the picture; work at a size that keeps
    // the solve quick (1024 on the long side) and sample colour by UV.
    const long = options.workSize ?? 1024;
    const k = Math.min(1, long / Math.max(color.width, color.height));
    const size = {
        width: Math.round(color.width * k),
        height: Math.round(color.height * k),
    };
    log("reconstructing");
    const main = await sceneFrom(maps.depth, maps.normals, size, options);
    const doc = newDocument();
    const colorTexture = texture(
        doc,
        "color",
        await resized(maps.color, options.textureSize ?? 2048),
        "image/jpeg"
    );
    // A picture already holds its light, so by default it is drawn as is.
    // With `pbr` it also answers to new light: the picture stays as the
    // light the room already has (emissive), and on top of it sit the
    // surface's own colour, fine relief and roughness.
    let mat;
    if (options.pbr) {
        const side = options.textureSize ?? 2048;
        const relief = detailNormalMap(main.normals, size.width, size.height);
        const rough = await sharp(maps.roughness)
            .resize(size.width, size.height, { fit: "fill" })
            .greyscale()
            .raw()
            .toBuffer();
        const rawPng = (data) =>
            sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
                raw: { width: size.width, height: size.height, channels: 3 },
            })
                .png()
                .toBuffer();
        const normalBytes = await rawPng(relief);
        const ormBytes = await rawPng(ormFromRoughness(rough));
        await writeFile(join(options.out, "normal.png"), normalBytes);
        await writeFile(join(options.out, "orm.png"), ormBytes);
        mat = material(
            doc,
            "picture",
            {
                baseColor: texture(
                    doc,
                    "albedo",
                    await sharp(maps.albedo)
                        .resize(color.width, color.height, { fit: "fill" })
                        .resize(side, side, {
                            fit: "inside",
                            withoutEnlargement: true,
                        })
                        .jpeg({ quality: 88, mozjpeg: true })
                        .toBuffer(),
                    "image/jpeg"
                ),
                emissive: colorTexture,
                normal: texture(doc, "normal", normalBytes, "image/png"),
                orm: texture(doc, "orm", ormBytes, "image/png"),
            },
            { doubleSided: true }
        );
    } else
        mat = material(
            doc,
            "picture",
            { baseColor: colorTexture },
            { unlit: !options.lit, doubleSided: true }
        );
    const mesh = gridMesh(main, { stride: options.stride });
    const level = options.level === false ? null : levelOnFloor(mesh);
    const nodes = [meshNode(doc, "surface", mesh, mat)];
    let background = null;
    if (maps.backgroundDepth) {
        // Same camera; the layer's depth is scaled to agree with the main
        // depth where the two see the same surface, then pushed back 1% so
        // it only shows through holes.
        const bg = await sceneFrom(
            maps.backgroundDepth,
            maps.backgroundNormals,
            size,
            {
                ...options,
                fov: main.fov,
                calibrate: false,
            }
        );
        const ratios = [];
        for (let i = 0; i < bg.depth.length; i += 7) {
            const a = main.depth[i];
            const b = bg.depth[i];
            if (a > 0 && b > 0 && Math.abs(a / b - 1) < 0.15)
                ratios.push(a / b);
        }
        ratios.sort((x, y) => x - y);
        const scale = (ratios[Math.floor(ratios.length / 2)] || 1) * 1.01;
        bg.depth = bg.depth.map((d) => d * scale);
        bg.focal = main.focal;
        const bgMat = material(
            doc,
            "background",
            {
                baseColor: texture(
                    doc,
                    "background",
                    await resized(maps.background, options.textureSize ?? 2048),
                    "image/jpeg"
                ),
            },
            { unlit: !options.lit && !options.pbr, doubleSided: true }
        );
        if (options.pbr)
            bgMat
                .setEmissiveTexture(bgMat.getBaseColorTexture())
                .setEmissiveFactor([1, 1, 1])
                .setBaseColorFactor([0.6, 0.6, 0.6, 1]);
        // Only where it is needed: near the foreground's steps (what a step
        // to the side can uncover) and behind what the picture shows. The
        // layer is a repainting and never lines up exactly, so anywhere
        // else it would show as a second, shifted copy of the room.
        const bgMesh = gridMesh(bg, {
            stride: options.stride,
            mask: behindSteps(main, bg, options.fillReach ?? 0.08),
        });
        if (level) {
            // Turn the background with the surface: level the two joined,
            // finding the floor on the surface's (untouched) copy only.
            const fresh = gridMesh(main, { stride: options.stride });
            const split = fresh.positions.length;
            const joined = {
                positions: Float32Array.from([
                    ...fresh.positions,
                    ...bgMesh.positions,
                ]),
                normals: Float32Array.from([
                    ...fresh.normals,
                    ...bgMesh.normals,
                ]),
            };
            levelOnFloor(joined, { floorFrom: split / 3 });
            bgMesh.positions = joined.positions.slice(split);
            bgMesh.normals = joined.normals.slice(split);
        }
        nodes.push(meshNode(doc, "background", bgMesh, bgMat));
        background = { scale, triangles: bgMesh.indices.length / 3 };
    }
    scene(doc, nodes);
    const before = counts(doc);
    await shrinkMeshes(doc, {
        ratio: options.keep ?? 0.25,
        error: options.error ?? 0.002,
    });
    const after = counts(doc);
    const out = join(
        options.out,
        options.name ? `${options.name}.glb` : "asset.glb"
    );
    await writeGlb(doc, out);
    const report = {
        glb: out,
        units: "metres (y up; floor at y = 0 when a floor was found)",
        picture: { width: color.width, height: color.height },
        camera: {
            fov: main.fov,
            depthShift: Number(main.shift.toFixed(3)),
            normalSigns: main.normalSigns,
            normalTurn: main.normalTurn,
            calibrationError: main.calibrationError,
        },
        floor: level,
        size: bounds(mesh.positions).size.map((v) => Number(v.toFixed(2))),
        triangles: { built: before.triangles, kept: after.triangles },
        dropped: mesh.dropped,
        background,
    };
    await writeFile(
        join(options.out, "report.json"),
        JSON.stringify(report, null, 2)
    );
    return report;
}
