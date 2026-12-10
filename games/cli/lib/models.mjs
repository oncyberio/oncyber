// A game's models, made light for visitors as the game is built.
//
// Every .glb in a build is rewritten in place, under the same name, so the
// code that loads it changes nothing:
//
// - textures become KTX2 (Basis Universal): a fraction of the bytes on the
//   graphics card, uploaded without the stutter a PNG or JPEG costs. Colour
//   textures (base colour, emissive, sheen and specular colour) are ETC1S
//   with the sRGB transfer; every other map holds data (normals, roughness,
//   occlusion, ...) and is UASTC, linear.
// - meshes are compressed with meshopt, after the copies of one thing are
//   merged and what nothing uses is dropped. Empty nodes (spawn points,
//   markers), every vertex attribute and every material are kept: a game
//   may look them up by name.
//
// A .gltf is left as it is, with a warning: rewriting it would split it
// into sidecar files the game does not list. A Draco-compressed model
// fails the build: the game's frame cannot run a Draco decoder.
//
// Loading the result needs the KTX2 and meshopt decoders: the models kit
// (@oncyber/kit-models) sets both up. What a model already has (KTX2
// textures, meshopt meshes) is left alone, so building twice changes
// nothing.
//
// The tools are this package's own dependencies, loaded only when a build
// has a model.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

/** Files this step looks at: .glb is rewritten, .gltf gets a warning. */
export const MODEL_FILE = /\.(glb|gltf)$/i;

/**
 * The texture slots that hold colours, stored sRGB. Every other slot
 * (metallicRoughness, occlusion, clearcoat*, sheenRoughness, transmission,
 * thickness, specular, ...) holds data that three reads as linear.
 */
const COLOUR_SLOTS =
    /^(baseColor|emissive|sheenColor|specularColor|diffuse|specularGlossiness)Texture$/i;

/** The slots that hold directions. */
const NORMAL_SLOTS = /normalTexture$/i;

/** A path as the build's lines show it, with `/` on every system. */
const shown = (path) => path.split(sep).join("/");

/** Thrown for a model the build refuses: its message is the whole story. */
class ModelRefused extends Error {}

/** Textures larger than this on a side are worth a warning. */
export const LARGE_TEXTURE = 4096;

/** Every model file under `folder`, as absolute paths. */
export function findModels(folder) {
    const found = [];
    const walk = (dir) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const path = join(dir, entry.name);
            if (entry.isDirectory()) walk(path);
            else if (MODEL_FILE.test(entry.name)) found.push(path);
        }
    };
    walk(folder);
    return found.sort();
}

async function tools() {
    const [core, extensions, functions, encoder, meshopt, png, jpeg] =
        await Promise.all([
            import("@gltf-transform/core"),
            import("@gltf-transform/extensions"),
            import("@gltf-transform/functions"),
            import("ktx2-encoder"),
            import("meshoptimizer"),
            import("pngjs"),
            import("jpeg-js"),
        ]);
    await meshopt.MeshoptEncoder.ready;
    await meshopt.MeshoptDecoder.ready;
    return {
        core,
        extensions,
        functions,
        encodeToKTX2: encoder.encodeToKTX2,
        meshopt,
        PNG: png.PNG ?? png.default?.PNG,
        jpeg: jpeg.default ?? jpeg,
    };
}

/**
 * RGBA pixels of a PNG or JPEG, for the KTX2 encoder, at a size that is a
 * multiple of 4 on each side: block-compressed formats (BC, ETC, ASTC) are
 * made of 4 x 4 blocks, and a KTX2 of another size fails on some paths.
 */
function decoder({ PNG, jpeg }) {
    return async (bytes) => {
        const buffer = Buffer.from(bytes);
        let image;
        if (buffer[0] === 0x89 && buffer[1] === 0x50) {
            const png = PNG.sync.read(buffer);
            image = {
                data: new Uint8Array(png.data),
                width: png.width,
                height: png.height,
            };
        } else {
            const jpg = jpeg.decode(buffer, {
                useTArray: true,
                formatAsRGBA: true,
                maxMemoryUsageInMB: 1024,
            });
            image = { data: jpg.data, width: jpg.width, height: jpg.height };
        }
        return toBlocks(image);
    };
}

/** Up to the next multiple of 4. */
export const blockSize = (n) => Math.max(4, Math.ceil(n / 4) * 4);

/** RGBA pixels resampled (bilinear) to a multiple of 4 on each side. */
export function toBlocks({ data, width, height }) {
    const w = blockSize(width);
    const h = blockSize(height);
    if (w === width && h === height) return { data, width, height };
    const out = new Uint8Array(w * h * 4);
    const sx = width / w;
    const sy = height / h;
    for (let y = 0; y < h; y++) {
        const fy = Math.min(Math.max((y + 0.5) * sy - 0.5, 0), height - 1);
        const y0 = Math.floor(fy);
        const y1 = Math.min(y0 + 1, height - 1);
        const ty = fy - y0;
        for (let x = 0; x < w; x++) {
            const fx = Math.min(Math.max((x + 0.5) * sx - 0.5, 0), width - 1);
            const x0 = Math.floor(fx);
            const x1 = Math.min(x0 + 1, width - 1);
            const tx = fx - x0;
            for (let c = 0; c < 4; c++) {
                const at = (px, py) => data[(py * width + px) * 4 + c];
                const top = at(x0, y0) * (1 - tx) + at(x1, y0) * tx;
                const bottom = at(x0, y1) * (1 - tx) + at(x1, y1) * tx;
                out[(y * w + x) * 4 + c] = Math.round(
                    top * (1 - ty) + bottom * ty
                );
            }
        }
    }
    return { data: out, width: w, height: h };
}

/** The pixel size of a PNG or JPEG, without decoding it. */
export function imageSize(bytes) {
    const b = Buffer.from(bytes);
    if (b[0] === 0x89 && b[1] === 0x50)
        return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    // JPEG: walk the segments to the first frame header.
    let at = 2;
    while (at + 9 < b.length) {
        if (b[at] !== 0xff) break;
        const marker = b[at + 1];
        const length = b.readUInt16BE(at + 2);
        if (
            marker >= 0xc0 &&
            marker <= 0xcf &&
            ![0xc4, 0xc8, 0xcc].includes(marker)
        )
            return {
                width: b.readUInt16BE(at + 7),
                height: b.readUInt16BE(at + 5),
            };
        at += 2 + length;
    }
    return null;
}

/** The slots a texture is used in (baseColorTexture, normalTexture, ...). */
function slotsOf(texture, root) {
    return texture
        .getGraph()
        .listParentEdges(texture)
        .filter((edge) => edge.getParent() !== root)
        .map((edge) => edge.getName());
}

/** The `extensionsUsed` of a .glb, read from its JSON chunk. */
function glbExtensions(path) {
    const bytes = readFileSync(path);
    if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) return [];
    const length = bytes.readUInt32LE(12);
    try {
        const json = JSON.parse(
            bytes.subarray(20, 20 + length).toString("utf8")
        );
        return json.extensionsUsed ?? [];
    } catch {
        return [];
    }
}

/**
 * Rewrite one model file in place.
 *
 * @returns {Promise<{ path: string, before: number, after: number,
 *   textures: number, meshes: boolean, skipped?: string, warn?: boolean,
 *   warnings: string[] }>}
 */
export async function optimizeModel(path, t, { root = "" } = {}) {
    const name = shown(relative(root, path) || path);
    const before = statSync(path).size;
    const kept = (skipped, warn = false) => ({
        path: name,
        before,
        after: before,
        textures: 0,
        meshes: false,
        skipped,
        warn,
        warnings: [],
    });
    // Rewriting a .gltf splits it into .gltf, .bin and one file per
    // texture, named by slot: files the game does not list, which two
    // models in one folder would overwrite.
    if (!/\.glb$/i.test(path))
        return kept("export .glb to have it made light", true);
    if (glbExtensions(path).includes("KHR_draco_mesh_compression"))
        throw new ModelRefused(
            `models: ${name} is Draco-compressed, which a game cannot load (its frame cannot run a Draco decoder). ` +
                "Export it again without Draco compression: the build compresses its meshes with meshopt."
        );

    const { core, extensions, functions } = t;
    const io = new core.NodeIO()
        .setLogger(new core.Logger(core.Logger.Verbosity.ERROR))
        .registerExtensions(extensions.ALL_EXTENSIONS)
        .registerDependencies({
            "meshopt.encoder": t.meshopt.MeshoptEncoder,
            "meshopt.decoder": t.meshopt.MeshoptDecoder,
        });
    const document = await io.read(path);
    // Its notes on each step are not the creator's business.
    document.setLogger(new core.Logger(core.Logger.Verbosity.ERROR));
    const root_ = document.getRoot();
    const used = root_
        .listExtensionsUsed()
        .map((extension) => extension.extensionName);
    const warnings = [];
    const isImage = (texture) =>
        ["image/png", "image/jpeg"].includes(texture.getMimeType()) &&
        texture.getImage();
    // What is already done is left alone: meshopt meshes stay as they
    // are, KTX2 textures too. Only what is left is made light.
    const meshesDone =
        used.includes("EXT_meshopt_compression") ||
        root_.listMeshes().length === 0;
    const texturesLeft = root_.listTextures().some(isImage);
    if (
        (used.includes("EXT_meshopt_compression") ||
            used.includes("KHR_texture_basisu")) &&
        meshesDone &&
        !texturesLeft
    )
        return kept("already light");

    if (!meshesDone)
        await document.transform(
            // Materials are not merged: a game may change one by name.
            functions.dedup({
                propertyTypes: [
                    core.PropertyType.ACCESSOR,
                    core.PropertyType.MESH,
                    core.PropertyType.TEXTURE,
                ],
            }),
            // Empty nodes are spawn points and markers; an attribute no
            // texture uses (a second UV set, vertex colours) may be read
            // by the game.
            functions.prune({ keepLeaves: true, keepAttributes: true }),
            functions.weld()
        );

    const decode = decoder(t);
    let textures = 0;
    for (const texture of root_.listTextures()) {
        const image = isImage(texture);
        if (!image) continue;
        const size = imageSize(image);
        const label =
            texture.getURI() || texture.getName() || `texture ${textures + 1}`;
        if (size && Math.max(size.width, size.height) > LARGE_TEXTURE)
            warnings.push(
                `${name}: ${label} is ${size.width} x ${size.height}; ${LARGE_TEXTURE} on a side is plenty, and phones may refuse more`
            );
        const slots = slotsOf(texture, root_);
        const colour = slots.every((slot) => COLOUR_SLOTS.test(slot));
        const normal = slots.some((slot) => NORMAL_SLOTS.test(slot));
        const encoded = await quietly(() =>
            t.encodeToKTX2(image, {
                isUASTC: !colour,
                isNormalMap: normal,
                isKTX2File: true,
                generateMipmap: true,
                qualityLevel: 192,
                compressionLevel: 2,
                needSupercompression: true,
                isSetKTX2SRGBTransferFunc: colour,
                isPerceptual: colour,
                enableDebug: false,
                imageDecoder: decode,
            })
        );
        texture.setImage(encoded);
        texture.setMimeType("image/ktx2");
        if (texture.getURI())
            texture.setURI(
                texture.getURI().replace(/\.(png|jpe?g)$/i, ".ktx2")
            );
        textures++;
    }
    if (textures)
        document.createExtension(extensions.KHRTextureBasisu).setRequired(true);

    const meshes = !meshesDone;
    if (meshes) {
        await document.transform(
            functions.reorder({ encoder: t.meshopt.MeshoptEncoder }),
            functions.quantize()
        );
        document
            .createExtension(extensions.EXTMeshoptCompression)
            .setRequired(true)
            .setEncoderOptions({
                method: extensions.EXTMeshoptCompression.EncoderMethod.FILTER,
            });
    }

    writeFileSync(path, await io.writeBinary(document));
    return {
        path: name,
        before,
        after: statSync(path).size,
        textures,
        meshes,
        warnings,
    };
}

/** The basis encoder prints a few lines per texture: keep the build's output readable. */
async function quietly(run) {
    const log = console.log;
    const write = process.stdout.write;
    console.log = () => {};
    process.stdout.write = () => true;
    try {
        return await run();
    } finally {
        console.log = log;
        process.stdout.write = write;
    }
}

const mb = (bytes) =>
    bytes >= 1 << 20
        ? `${(bytes / (1 << 20)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** One line for a rewritten model. */
export function describe(result) {
    if (result.skipped)
        return `models: ${result.warn ? "warning " : ""}${
            result.path
        } kept as it is (${result.skipped})`;
    const parts = [];
    if (result.textures)
        parts.push(
            `${result.textures} texture${
                result.textures === 1 ? "" : "s"
            } to KTX2`
        );
    if (result.meshes) parts.push("meshes compressed");
    return `models: ${result.path} ${mb(result.before)} -> ${mb(result.after)}${
        parts.length ? ` (${parts.join(", ")})` : ""
    }`;
}

/**
 * Rewrite every model in a build folder. Prints a line for each.
 * @param {string} folder the build (dist/)
 * @param {{ log?: (line: string) => void }} [options]
 */
export async function optimizeModels(folder, { log = console.log } = {}) {
    const files = findModels(folder);
    if (!files.length) return [];
    // A build with only .gltf files has nothing to rewrite.
    const t = files.some((path) => /\.glb$/i.test(path)) ? await tools() : null;
    const results = [];
    for (const path of files) {
        try {
            const result = await optimizeModel(path, t, { root: folder });
            results.push(result);
            log(describe(result));
            for (const warning of result.warnings)
                log(`models: warning ${warning}`);
        } catch (error) {
            if (error instanceof ModelRefused) throw error;
            throw new Error(
                `models: ${shown(
                    relative(folder, path)
                )} could not be made light: ${error.message}. ` +
                    "Open it in a glTF viewer; if it loads there, build with oncyberGame({ models: false }) and say so in your BRIEF.md."
            );
        }
    }
    return results;
}

/**
 * The Vite plugin: after a build, the models in it are made light.
 * `oncyberGame({ models: false })` turns it off.
 */
export function lightModels() {
    let outDir = null;
    return {
        name: "oncyber:models",
        apply: "build",
        configResolved(config) {
            outDir = resolve(config.root, config.build.outDir);
        },
        async closeBundle() {
            if (outDir) await optimizeModels(outDir);
        },
    };
}
