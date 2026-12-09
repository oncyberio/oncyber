// A game's models, made light for visitors as the game is built.
//
// Every .glb and .gltf in a build is rewritten in place, under the same
// name, so the code that loads it changes nothing:
//
// - textures become KTX2 (Basis Universal): a fraction of the bytes on the
//   graphics card, uploaded without the stutter a PNG or JPEG costs. Colour
//   textures are ETC1S (small); normal maps UASTC (exact enough for light).
// - meshes are compressed with meshopt, after the copies of one thing are
//   merged and what nothing uses is dropped.
//
// Loading the result needs the KTX2 and meshopt decoders: the models kit
// (@oncyber/kit-models) sets both up. A model already rewritten is left
// alone, so building twice changes nothing.
//
// The tools are this package's own dependencies, loaded only when a build
// has a model.
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

/** Files this step rewrites. */
export const MODEL_FILE = /\.(glb|gltf)$/i;

/** The texture slots that hold directions, not colours: kept exact. */
const DATA_SLOTS = /normalTexture/;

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

/** RGBA pixels of a PNG or JPEG, for the KTX2 encoder. */
function decoder({ PNG, jpeg }) {
    return async (bytes) => {
        const buffer = Buffer.from(bytes);
        if (buffer[0] === 0x89 && buffer[1] === 0x50) {
            const image = PNG.sync.read(buffer);
            return {
                data: new Uint8Array(image.data),
                width: image.width,
                height: image.height,
            };
        }
        const image = jpeg.decode(buffer, {
            useTArray: true,
            formatAsRGBA: true,
            maxMemoryUsageInMB: 1024,
        });
        return { data: image.data, width: image.width, height: image.height };
    };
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

/**
 * Rewrite one model file in place.
 *
 * @returns {Promise<{ path: string, before: number, after: number,
 *   textures: number, meshes: boolean, skipped?: string, warnings: string[] }>}
 */
export async function optimizeModel(path, t, { root = "" } = {}) {
    const { core, extensions, functions } = t;
    const name = relative(root, path) || path;
    const before = statSync(path).size;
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
    const used = document
        .getRoot()
        .listExtensionsUsed()
        .map((extension) => extension.extensionName);
    const warnings = [];
    if (
        used.includes("EXT_meshopt_compression") ||
        used.includes("KHR_texture_basisu")
    )
        return {
            path: name,
            before,
            after: before,
            textures: 0,
            meshes: false,
            skipped: "already light",
            warnings,
        };
    if (used.includes("KHR_draco_mesh_compression"))
        return {
            path: name,
            before,
            after: before,
            textures: 0,
            meshes: false,
            skipped:
                "Draco-compressed: export it uncompressed and the build compresses it",
            warnings,
        };

    await document.transform(
        functions.dedup(),
        functions.prune(),
        functions.weld()
    );

    const decode = decoder(t);
    const root_ = document.getRoot();
    let textures = 0;
    for (const texture of root_.listTextures()) {
        const mime = texture.getMimeType();
        const image = texture.getImage();
        if (!image || !["image/png", "image/jpeg"].includes(mime)) continue;
        const size = imageSize(image);
        const label =
            texture.getURI() || texture.getName() || `texture ${textures + 1}`;
        if (size && Math.max(size.width, size.height) > LARGE_TEXTURE)
            warnings.push(
                `${name}: ${label} is ${size.width} x ${size.height}; ${LARGE_TEXTURE} on a side is plenty, and phones may refuse more`
            );
        const exact = slotsOf(texture, root_).some((slot) =>
            DATA_SLOTS.test(slot)
        );
        const encoded = await quietly(() =>
            t.encodeToKTX2(image, {
                isUASTC: exact,
                isNormalMap: exact,
                isKTX2File: true,
                generateMipmap: true,
                qualityLevel: 192,
                compressionLevel: 2,
                needSupercompression: true,
                isSetKTX2SRGBTransferFunc: !exact,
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

    const meshes = root_.listMeshes().length > 0;
    if (meshes)
        await document.transform(
            functions.reorder({ encoder: t.meshopt.MeshoptEncoder }),
            functions.quantize()
        );
    if (meshes)
        document
            .createExtension(extensions.EXTMeshoptCompression)
            .setRequired(true)
            .setEncoderOptions({
                method: extensions.EXTMeshoptCompression.EncoderMethod.FILTER,
            });

    if (/\.glb$/i.test(path))
        writeFileSync(path, await io.writeBinary(document));
    else await io.write(path, document);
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
        return `models: ${result.path} kept as it is (${result.skipped})`;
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
    const t = await tools();
    const results = [];
    for (const path of files) {
        try {
            const result = await optimizeModel(path, t, { root: folder });
            results.push(result);
            log(describe(result));
            for (const warning of result.warnings)
                log(`models: warning ${warning}`);
        } catch (error) {
            throw new Error(
                `models: ${relative(folder, path)} could not be made light: ${
                    error.message
                }. ` +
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
            outDir = join(config.root, config.build.outDir);
        },
        async closeBundle() {
            if (outDir) await optimizeModels(outDir);
        },
    };
}
