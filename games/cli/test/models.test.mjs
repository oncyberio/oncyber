// The build makes a game's models light: KTX2 textures, meshopt meshes,
// the same file names. Needs this package's own dependencies (npm ci).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import {
    ALL_EXTENSIONS,
    KHRMaterialsClearcoat,
} from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { PNG } from "pngjs";
import {
    describe,
    imageSize,
    lightModels,
    optimizeModels,
    toBlocks,
} from "../lib/models.mjs";

function png(size, seed, height = size) {
    const image = new PNG({ width: size, height });
    for (let i = 0; i < image.data.length; i++)
        image.data[i] = (i * seed + (i >> 9)) & 255;
    return PNG.sync.write(image);
}

/** A cube-ish model with a colour texture and a normal map. */
async function model(path) {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const positions = new Float32Array(3 * 300).map((_, i) => Math.sin(i));
    const uvs = new Float32Array(2 * 300).map((_, i) => (i % 7) / 7);
    const normals = new Float32Array(3 * 300)
        .fill(0)
        .map((_, i) => (i % 3 === 1 ? 1 : 0));
    const prim = doc
        .createPrimitive()
        .setAttribute(
            "POSITION",
            doc
                .createAccessor()
                .setType("VEC3")
                .setArray(positions)
                .setBuffer(buffer)
        )
        .setAttribute(
            "NORMAL",
            doc
                .createAccessor()
                .setType("VEC3")
                .setArray(normals)
                .setBuffer(buffer)
        )
        .setAttribute(
            "TEXCOORD_0",
            doc.createAccessor().setType("VEC2").setArray(uvs).setBuffer(buffer)
        )
        .setMaterial(
            doc
                .createMaterial("stone")
                .setBaseColorTexture(
                    doc
                        .createTexture("colour")
                        .setImage(png(256, 7))
                        .setMimeType("image/png")
                )
                .setNormalTexture(
                    doc
                        .createTexture("normal")
                        .setImage(png(128, 3))
                        .setMimeType("image/png")
                )
        );
    doc.createScene().addChild(
        doc.createNode("thing").setMesh(doc.createMesh().addPrimitive(prim))
    );
    writeFileSync(path, await new NodeIO().writeBinary(doc));
}

test("a build's models get KTX2 textures and compressed meshes, under the same name", async () => {
    const dist = mkdtempSync(join(tmpdir(), "oncyber-models-"));
    mkdirSync(join(dist, "models"));
    const file = join(dist, "models", "thing.glb");
    await model(file);
    const lines = [];
    const [result] = await optimizeModels(dist, {
        log: (line) => lines.push(line),
    });
    assert.equal(result.path, "models/thing.glb");
    assert.equal(result.textures, 2);
    assert.equal(result.meshes, true);
    assert.match(
        lines[0],
        /^models: models\/thing\.glb .* -> .* \(2 textures to KTX2, meshes compressed\)$/
    );

    const json = glbJson(readFileSync(file));
    assert.deepEqual(
        json.extensionsRequired.sort(),
        [
            "EXT_meshopt_compression",
            "KHR_mesh_quantization",
            "KHR_texture_basisu",
        ].sort()
    );
    assert.ok(json.images.every((image) => image.mimeType === "image/ktx2"));
    assert.ok(
        json.textures.every((texture) => texture.extensions?.KHR_texture_basisu)
    );

    // A second build leaves it as it is.
    const before = readFileSync(file);
    const [again] = await optimizeModels(dist, { log: () => {} });
    assert.equal(again.skipped, "already light");
    assert.deepEqual(readFileSync(file), before);
});

test("a build with no model does not load the tools", async () => {
    const dist = mkdtempSync(join(tmpdir(), "oncyber-models-"));
    writeFileSync(join(dist, "index.html"), "<!doctype html>");
    assert.deepEqual(await optimizeModels(dist, { log: assert.fail }), []);
});

test("image sizes are read without decoding", () => {
    assert.deepEqual(imageSize(png(64, 1)), { width: 64, height: 64 });
});

test("a model left alone says why", () => {
    assert.equal(
        describe({ path: "a.glb", skipped: "already light" }),
        "models: a.glb kept as it is (already light)"
    );
});

/** Read a built model back, with the meshopt decoder. */
async function readBack(file) {
    await MeshoptDecoder.ready;
    return new NodeIO()
        .registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({ "meshopt.decoder": MeshoptDecoder })
        .read(file);
}

/** The colour model and transfer function in a KTX2 file's descriptor. */
function ktx2Format(bytes) {
    const b = Buffer.from(bytes);
    const dfd = b.readUInt32LE(48);
    return {
        model: { 163: "ETC1S", 166: "UASTC" }[b[dfd + 12]] ?? b[dfd + 12],
        transfer: { 1: "linear", 2: "sRGB" }[b[dfd + 14]] ?? b[dfd + 14],
        width: b.readUInt32LE(20),
        height: b.readUInt32LE(24),
    };
}

/** A small triangle list with the given attributes added. */
function primitive(doc, buffer, extra = {}) {
    const n = 30;
    const accessor = (type, array) =>
        doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const prim = doc.createPrimitive().setAttribute(
        "POSITION",
        accessor(
            "VEC3",
            new Float32Array(3 * n).map((_, i) => Math.sin(i))
        )
    );
    for (const [name, [type, array]] of Object.entries(extra))
        prim.setAttribute(name, accessor(type, array));
    return prim;
}

test("a .gltf is kept as it is, with a warning", async () => {
    const dist = mkdtempSync(join(tmpdir(), "oncyber-models-"));
    const file = join(dist, "scene.gltf");
    const gltf = JSON.stringify({ asset: { version: "2.0" } });
    writeFileSync(file, gltf);
    const lines = [];
    const [result] = await optimizeModels(dist, {
        log: (line) => lines.push(line),
    });
    assert.equal(result.skipped, "export .glb to have it made light");
    assert.deepEqual(lines, [
        "models: warning scene.gltf kept as it is (export .glb to have it made light)",
    ]);
    assert.equal(readFileSync(file, "utf8"), gltf);
});

test("a Draco-compressed model fails the build, saying to export without Draco", async () => {
    const dist = mkdtempSync(join(tmpdir(), "oncyber-models-"));
    const doc = new Document();
    doc.createScene().addChild(doc.createNode("thing"));
    const glb = Buffer.from(await new NodeIO().writeBinary(doc));
    // Mark it as Draco-compressed in its JSON chunk.
    const length = glb.readUInt32LE(12);
    const json = JSON.parse(glb.subarray(20, 20 + length).toString("utf8"));
    json.extensionsUsed = ["KHR_draco_mesh_compression"];
    let text = JSON.stringify(json);
    text += " ".repeat((4 - (text.length % 4)) % 4);
    const header = Buffer.alloc(20);
    header.writeUInt32LE(0x46546c67, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(20 + text.length, 8);
    header.writeUInt32LE(text.length, 12);
    header.writeUInt32LE(0x4e4f534a, 16);
    writeFileSync(
        join(dist, "squashed.glb"),
        Buffer.concat([header, Buffer.from(text)])
    );
    await assert.rejects(optimizeModels(dist, { log: () => {} }), (error) => {
        assert.match(error.message, /squashed\.glb is Draco-compressed/);
        assert.match(error.message, /without Draco/);
        assert.doesNotMatch(error.message, /models: false/);
        return true;
    });
});

test("empty nodes, every attribute and named materials survive the build", async () => {
    const dist = mkdtempSync(join(tmpdir(), "oncyber-models-"));
    const file = join(dist, "level.glb");
    const doc = new Document();
    const buffer = doc.createBuffer();
    const n = 30;
    const mesh = (material) =>
        doc.createMesh().addPrimitive(
            primitive(doc, buffer, {
                TEXCOORD_0: ["VEC2", new Float32Array(2 * n).fill(0.5)],
                TEXCOORD_1: ["VEC2", new Float32Array(2 * n).fill(0.25)],
                COLOR_0: ["VEC4", new Float32Array(4 * n).fill(1)],
            }).setMaterial(material)
        );
    const scene = doc.createScene();
    scene.addChild(doc.createNode("spawn").setTranslation([1, 0, 2]));
    scene.addChild(doc.createNode("goal"));
    scene.addChild(
        doc.createNode("left").setMesh(mesh(doc.createMaterial("door")))
    );
    scene.addChild(
        doc.createNode("right").setMesh(mesh(doc.createMaterial("wall")))
    );
    writeFileSync(file, await new NodeIO().writeBinary(doc));

    const [result] = await optimizeModels(dist, { log: () => {} });
    assert.equal(result.meshes, true);
    const back = (await readBack(file)).getRoot();
    const nodes = back.listNodes().map((node) => node.getName());
    assert.ok(nodes.includes("spawn") && nodes.includes("goal"));
    assert.deepEqual(
        back
            .listMaterials()
            .map((material) => material.getName())
            .sort(),
        ["door", "wall"]
    );
    for (const prim of back.listMeshes().flatMap((m) => m.listPrimitives()))
        assert.deepEqual(prim.listSemantics().sort(), [
            "COLOR_0",
            "POSITION",
            "TEXCOORD_0",
            "TEXCOORD_1",
        ]);
});

test("colour maps are sRGB ETC1S; data maps are linear UASTC; sizes become a multiple of 4", async () => {
    const dist = mkdtempSync(join(tmpdir(), "oncyber-models-"));
    const file = join(dist, "maps.glb");
    const doc = new Document();
    const buffer = doc.createBuffer();
    const texture = (name, size, height) =>
        doc
            .createTexture(name)
            .setImage(png(size, name.length, height))
            .setMimeType("image/png");
    const clearcoat = doc
        .createExtension(KHRMaterialsClearcoat)
        .createClearcoat()
        .setClearcoatFactor(1)
        .setClearcoatRoughnessTexture(texture("coatRough", 16));
    const material = doc
        .createMaterial("metal")
        .setBaseColorTexture(texture("colour", 30, 18))
        .setEmissiveTexture(texture("glow", 16))
        .setNormalTexture(texture("normal", 16))
        .setMetallicRoughnessTexture(texture("metalRough", 16))
        .setOcclusionTexture(texture("ao", 16))
        .setExtension("KHR_materials_clearcoat", clearcoat);
    doc.createScene().addChild(
        doc.createNode("thing").setMesh(
            doc.createMesh().addPrimitive(
                primitive(doc, buffer, {
                    TEXCOORD_0: [
                        "VEC2",
                        new Float32Array(60).map((_, i) => (i % 5) / 5),
                    ],
                }).setMaterial(material)
            )
        )
    );
    writeFileSync(
        file,
        await new NodeIO().registerExtensions(ALL_EXTENSIONS).writeBinary(doc)
    );

    const [result] = await optimizeModels(dist, { log: () => {} });
    assert.equal(result.textures, 6);
    const back = (await readBack(file)).getRoot();
    const formats = Object.fromEntries(
        back.listTextures().map((t) => [t.getName(), ktx2Format(t.getImage())])
    );
    for (const name of ["colour", "glow"]) {
        assert.equal(formats[name].model, "ETC1S", name);
        assert.equal(formats[name].transfer, "sRGB", name);
    }
    for (const name of ["normal", "metalRough", "ao", "coatRough"]) {
        assert.equal(formats[name].model, "UASTC", name);
        assert.equal(formats[name].transfer, "linear", name);
    }
    // 30 x 18 is resampled to 32 x 20 before it is encoded.
    assert.equal(formats.colour.width, 32);
    assert.equal(formats.colour.height, 20);
});

test("resampling to a multiple of 4 keeps a flat colour flat", () => {
    const data = new Uint8Array(6 * 5 * 4).fill(90);
    const out = toBlocks({ data, width: 6, height: 5 });
    assert.equal(out.width, 8);
    assert.equal(out.height, 8);
    assert.ok(out.data.every((v) => v === 90));
    const same = toBlocks({ data, width: 8, height: 4 });
    assert.equal(same.data, data);
});

test("a model with KTX2 textures still gets its meshes compressed", async () => {
    const dist = mkdtempSync(join(tmpdir(), "oncyber-models-"));
    const file = join(dist, "half.glb");
    await model(file);
    // Make only the textures light: build once, then undo the meshes.
    await optimizeModels(dist, { log: () => {} });
    const document = await readBack(file);
    document
        .getRoot()
        .listExtensionsUsed()
        .filter((e) => e.extensionName === "EXT_meshopt_compression")
        .forEach((e) => e.dispose());
    writeFileSync(
        file,
        await new NodeIO()
            .registerExtensions(ALL_EXTENSIONS)
            .writeBinary(document)
    );
    assert.ok(
        !glbJson(readFileSync(file)).extensionsUsed.includes(
            "EXT_meshopt_compression"
        )
    );

    const [result] = await optimizeModels(dist, { log: () => {} });
    assert.equal(result.skipped, undefined);
    assert.equal(result.textures, 0);
    assert.equal(result.meshes, true);
    assert.ok(
        glbJson(readFileSync(file)).extensionsUsed.includes(
            "EXT_meshopt_compression"
        )
    );
});

test("a model with meshopt meshes still gets its PNG textures to KTX2", async () => {
    const dist = mkdtempSync(join(tmpdir(), "oncyber-models-"));
    const file = join(dist, "half.glb");
    await model(file);
    await optimizeModels(dist, { log: () => {} });
    // Put a PNG back, keeping the meshopt meshes.
    const document = await readBack(file);
    const texture = document.getRoot().listTextures()[0];
    texture.setImage(png(64, 5)).setMimeType("image/png");
    await MeshoptEncoder.ready;
    writeFileSync(
        file,
        await new NodeIO()
            .registerExtensions(ALL_EXTENSIONS)
            .registerDependencies({ "meshopt.encoder": MeshoptEncoder })
            .writeBinary(document)
    );
    const [result] = await optimizeModels(dist, { log: () => {} });
    assert.equal(result.skipped, undefined);
    assert.equal(result.textures, 1);
    assert.equal(result.meshes, false);
    const json = glbJson(readFileSync(file));
    assert.ok(json.extensionsUsed.includes("EXT_meshopt_compression"));
    assert.ok(json.images.every((image) => image.mimeType === "image/ktx2"));
    const back = (await readBack(file)).getRoot();
    assert.equal(
        back
            .listMeshes()[0]
            .listPrimitives()[0]
            .getAttribute("POSITION")
            .getCount(),
        300
    );
});

test("the plugin resolves an absolute outDir as it is", () => {
    const plugin = lightModels();
    const outDir = join(tmpdir(), "elsewhere", "dist");
    // Nothing is built: closeBundle on a missing folder would throw, so
    // only the resolution is checked, through the error it gives.
    plugin.configResolved({ root: "/game", build: { outDir } });
    return assert.rejects(plugin.closeBundle(), (error) => {
        assert.ok(String(error.message).includes(`'${outDir}'`), error.message);
        return true;
    });
});

function glbJson(bytes) {
    const length = bytes.readUInt32LE(12);
    return JSON.parse(bytes.subarray(20, 20 + length).toString("utf8"));
}
