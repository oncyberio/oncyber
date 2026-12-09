// The build makes a game's models light: KTX2 textures, meshopt meshes,
// the same file names. Needs this package's own dependencies (npm ci).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { PNG } from "pngjs";
import { describe, imageSize, optimizeModels } from "../lib/models.mjs";

function png(size, seed) {
    const image = new PNG({ width: size, height: size });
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
    assert.equal(result.path, join("models", "thing.glb"));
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

function glbJson(bytes) {
    const length = bytes.readUInt32LE(12);
    return JSON.parse(bytes.subarray(20, 20 + length).toString("utf8"));
}
