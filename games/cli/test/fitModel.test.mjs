// `oncyber fit`: a model from elsewhere, made to fit a game. Needs this
// package's own dependencies (npm ci).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { getBounds } from "@gltf-transform/functions";
import { PHONE_TRIANGLES, optimizeModels } from "../lib/models.mjs";
import { FitProblem, fitFile, fitLines, fitModel } from "../lib/fitModel.mjs";
import { SCENE_BUDGETS } from "../../../scripts/games/scene-profile.mjs";

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** A ball: its upper half red, its lower half blue, `rings` round. */
function ball(doc, { rings = 48, radius = 1, skin = false, loose = false }) {
    const positions = [];
    const colours = [];
    const joints = [];
    for (let y = 0; y <= rings; y++)
        for (let x = 0; x <= rings; x++) {
            const up = (y / rings) * Math.PI;
            // The seam's two columns and a pole's points are the same, exactly.
            const round = ((x % rings) / rings) * 2 * Math.PI;
            const out = y % rings ? Math.sin(up) * radius : 0;
            positions.push(
                Math.cos(round) * out,
                Math.cos(up) * radius,
                Math.sin(round) * out
            );
            colours.push(...(y < rings / 2 ? [1, 0, 0] : [0, 0, 1]));
            joints.push(y < rings / 2 ? 0 : 1, 0, 0, 0);
        }
    const indices = [];
    for (let y = 0; y < rings; y++)
        for (let x = 0; x < rings; x++) {
            const a = y * (rings + 1) + x;
            const b = a + rings + 1;
            if (y > 0) indices.push(a, a + 1, b + 1);
            if (y < rings - 1) indices.push(a, b + 1, b);
        }
    const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
    const accessor = (type, array) =>
        doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const spread = (values, size) =>
        loose
            ? indices.flatMap((i) => values.slice(i * size, i * size + size))
            : values;
    const primitive = doc
        .createPrimitive()
        .setAttribute(
            "POSITION",
            accessor("VEC3", new Float32Array(spread(positions, 3)))
        )
        .setAttribute(
            "COLOR_0",
            accessor("VEC3", new Float32Array(spread(colours, 3)))
        );
    if (!loose)
        primitive.setIndices(accessor("SCALAR", new Uint32Array(indices)));
    if (skin)
        primitive
            .setAttribute("JOINTS_0", accessor("VEC4", new Uint8Array(joints)))
            .setAttribute(
                "WEIGHTS_0",
                accessor(
                    "VEC4",
                    new Float32Array(joints.length).map((_, i) =>
                        i % 4 ? 0 : 1
                    )
                )
            )
            .addTarget(
                doc
                    .createPrimitiveTarget()
                    .setAttribute(
                        "POSITION",
                        accessor("VEC3", new Float32Array(positions))
                    )
            );
    return doc.createMesh().addPrimitive(primitive);
}

const glb = (doc) => io.writeBinary(doc);

async function primitives(bytes) {
    const doc = await io.readBinary(bytes);
    return doc
        .getRoot()
        .listMeshes()
        .flatMap((mesh) => mesh.listPrimitives());
}

const triangles = (primitive) => primitive.getIndices().getCount() / 3;

test("a model is brought under its budget, and keeps its size and its paint", async () => {
    const doc = new Document();
    doc.createScene().addChild(doc.createNode().setMesh(ball(doc, {})));
    const result = await fitModel(await glb(doc), { triangles: 600 });
    assert.equal(result.before, 48 * 47 * 2);
    assert.ok(result.after <= 600 && result.after > 400, `${result.after}`);
    assert.ok(result.error > 0 && result.error < 0.1, `${result.error}`);
    for (const side of result.size) assert.ok(Math.abs(side - 2) < 0.05);
    const [primitive] = await primitives(result.bytes);
    assert.equal(triangles(primitive), result.after);
    // Colours are the ones it came with, each on its own half.
    const position = primitive.getAttribute("POSITION");
    const colour = primitive.getAttribute("COLOR_0");
    assert.equal(colour.getCount(), position.getCount());
    for (let i = 0; i < position.getCount(); i++) {
        const red = position.getElement(i, [])[1] > 0.001;
        assert.deepEqual(colour.getElement(i, []), red ? [1, 0, 0] : [0, 0, 1]);
    }
});

test("every copy a scene places counts towards the budget", async () => {
    const doc = new Document();
    const mesh = ball(doc, {});
    const scene = doc.createScene();
    for (const x of [0, 3, 6, 9])
        scene.addChild(
            doc.createNode().setMesh(mesh).setTranslation([x, 0, 0])
        );
    const result = await fitModel(await glb(doc), { triangles: 2000 });
    assert.equal(result.before, 48 * 47 * 2 * 4);
    assert.ok(result.after <= 2000);
    const [primitive] = await primitives(result.bytes);
    assert.equal(triangles(primitive) * 4, result.after);
});

test("a small part keeps the shape a large one keeps", async () => {
    const doc = new Document();
    doc.createScene()
        .addChild(doc.createNode().setMesh(ball(doc, { radius: 1 })))
        .addChild(
            doc
                .createNode()
                .setMesh(ball(doc, { radius: 0.05 }))
                .setTranslation([0, 1, 0])
        );
    const result = await fitModel(await glb(doc), { triangles: 1500 });
    const [large, small] = await primitives(result.bytes);
    // The same error in metres: the small one needs far fewer.
    assert.ok(triangles(large) > triangles(small) * 3);
    assert.ok(triangles(small) >= 8);
});

test("a file saved as loose triangles is joined first", async () => {
    const doc = new Document();
    doc.createScene().addChild(
        doc.createNode().setMesh(ball(doc, { loose: true }))
    );
    const result = await fitModel(await glb(doc), { triangles: 600 });
    assert.ok(result.after <= 600, `${result.after}`);
});

test("skins and morph targets stay with their vertices", async () => {
    const doc = new Document();
    const mesh = ball(doc, { skin: true });
    const bones = [doc.createNode("hip"), doc.createNode("head")];
    const skin = doc.createSkin().addJoint(bones[0]).addJoint(bones[1]);
    const scene = doc.createScene();
    bones.forEach((bone) => scene.addChild(bone));
    scene.addChild(doc.createNode("body").setMesh(mesh).setSkin(skin));
    const result = await fitModel(await glb(doc), { triangles: 600 });
    const read = await io.readBinary(result.bytes);
    assert.equal(read.getRoot().listSkins()[0].listJoints().length, 2);
    const [primitive] = await primitives(result.bytes);
    const position = primitive.getAttribute("POSITION");
    const joints = primitive.getAttribute("JOINTS_0");
    const moved = primitive.listTargets()[0].getAttribute("POSITION");
    for (let i = 0; i < position.getCount(); i++) {
        const at = position.getElement(i, []);
        assert.equal(joints.getElement(i, [])[0], at[1] > 0.001 ? 0 : 1);
        assert.deepEqual(moved.getElement(i, []), at);
    }
});

test("--height and --stand place it, and touch no triangle", async () => {
    const doc = new Document();
    doc.createScene().addChild(
        doc
            .createNode()
            .setMesh(ball(doc, { radius: 50 }))
            .setTranslation([400, 20, -30])
    );
    const result = await fitModel(await glb(doc), { height: 1.8, stand: true });
    assert.equal(result.after, result.before);
    const read = await io.readBinary(result.bytes);
    const { min, max } = getBounds(read.getRoot().listScenes()[0]);
    const near = (value, wanted) =>
        assert.ok(Math.abs(value - wanted) < 1e-3, `${value} is not ${wanted}`);
    near(min[1], 0);
    near(max[1], 1.8);
    near(min[0] + max[0], 0);
    near(min[2] + max[2], 0);
});

test("a model already under its budget is not touched", async () => {
    const doc = new Document();
    doc.createScene().addChild(
        doc.createNode().setMesh(ball(doc, { rings: 8 }))
    );
    const result = await fitModel(await glb(doc), { triangles: 5000 });
    assert.equal(result.after, result.before);
    assert.equal(result.error, 0);
});

test("a budget out of reach is said, not hidden", () => {
    const lines = fitLines(
        { before: 9000, after: 400, error: 0.2, size: [1, 1, 1] },
        { from: "a.glb", to: "b.glb", wanted: { triangles: 100 } }
    );
    assert.match(lines.join("\n"), /warning +100 could not be reached/);
});

test("what it cannot keep, it does not write", async () => {
    const folder = mkdtempSync(join(tmpdir(), "oncyber-fit-"));
    const at = (name) => join(folder, name);
    writeFileSync(at("broken.glb"), "not a model");
    await assert.rejects(
        fitFile(at("broken.glb"), at("out.glb"), { triangles: 10 }),
        FitProblem
    );
    const doc = new Document();
    doc.createScene().addChild(doc.createNode().setMesh(ball(doc, {})));
    const good = await glb(doc);
    writeFileSync(at("good.glb"), good);
    await assert.rejects(
        fitFile(at("good.glb"), at("good.glb"), { triangles: 10 }),
        /would replace the original/
    );
    assert.equal(existsSync(at("out.glb")), false);
    assert.deepEqual(readFileSync(at("good.glb")), Buffer.from(good));
});

/** Rewrite a .glb's JSON, its bytes left alone. */
function withJson(bytes, change) {
    const file = Buffer.from(bytes);
    const length = file.readUInt32LE(12);
    const json = JSON.parse(file.toString("utf8", 20, 20 + length));
    change(json);
    const text = Buffer.from(JSON.stringify(json));
    const pad = Buffer.alloc((4 - (text.length % 4)) % 4, 0x20);
    const out = Buffer.concat([
        file.subarray(0, 20),
        text,
        pad,
        file.subarray(20 + length),
    ]);
    out.writeUInt32LE(out.length, 8);
    out.writeUInt32LE(text.length + pad.length, 12);
    return out;
}

const jsonOf = (bytes) => {
    let read;
    withJson(bytes, (json) => (read = json));
    return read;
};

test("what it doesn't know stays as it was", async () => {
    const doc = new Document();
    doc.createScene().addChild(
        doc.createNode("body").setMesh(ball(doc, { skin: true }))
    );
    const avatar = { humanoid: { humanBones: { hips: { node: 0 } } } };
    const bytes = withJson(await glb(doc), (json) => {
        json.extensionsUsed = ["VRMC_vrm", "VENDOR_thing"];
        json.extensions = { VRMC_vrm: avatar, VENDOR_thing: { a: 1 } };
        json.materials = [{ name: "skin", extensions: { VENDOR_thing: 2 } }];
    });
    const result = await fitModel(bytes, { triangles: 600 });
    const json = jsonOf(result.bytes);
    assert.deepEqual(json.extensions.VRMC_vrm, avatar);
    assert.deepEqual(json.extensions.VENDOR_thing, { a: 1 });
    assert.equal(json.materials[0].extensions.VENDOR_thing, 2);
    assert.ok(result.after <= 600);
    // An avatar's size is in its bones.
    await assert.rejects(fitModel(bytes, { height: 2 }), /it is an avatar/);
});

test("an avatar is as large as its bones make it", async () => {
    // Drawn in centimetres, brought to metres by a bone.
    const doc = new Document();
    const node = doc
        .createNode("body")
        .setMesh(ball(doc, { skin: true, radius: 90 }));
    const bones = doc.createNode("hips").setScale([0.01, 0.01, 0.01]);
    const head = doc.createNode("head");
    bones.addChild(head);
    node.setSkin(doc.createSkin().addJoint(bones).addJoint(head));
    doc.createScene().addChild(node).addChild(bones);
    const bytes = await glb(doc);
    const { size, after, before } = await fitModel(bytes, { seenFrom: 2 });
    assert.ok(Math.abs(size[1] - 1.8) < 0.01, `${size}`);
    assert.ok(after > before / 8, `${after} of ${before}`);
});

test("where two materials meet, no gap opens", async () => {
    // A ball in two halves, each a mesh of its own, sharing one edge.
    const doc = new Document();
    const mesh = ball(doc, {});
    const [whole] = mesh.listPrimitives();
    const all = whole.getIndices().getArray();
    const position = whole.getAttribute("POSITION");
    const upper = [];
    const lower = [];
    for (let i = 0; i < all.length; i += 3) {
        const corners = [...all.slice(i, i + 3)];
        const up = corners.every(
            (one) => position.getElement(one, [])[1] > -1e-6
        );
        (up ? upper : lower).push(...corners);
    }
    const buffer = doc.getRoot().listBuffers()[0];
    const half = (indices) =>
        whole
            .clone()
            .setIndices(
                doc
                    .createAccessor()
                    .setType("SCALAR")
                    .setArray(new Uint32Array(indices))
                    .setBuffer(buffer)
            );
    mesh.addPrimitive(half(upper)).addPrimitive(half(lower));
    mesh.removePrimitive(whole);
    doc.createScene().addChild(doc.createNode().setMesh(mesh));
    const result = await fitModel(await glb(doc), { triangles: 500 });
    assert.ok(result.after <= 500, `${result.after}`);
    // Every edge that belongs to one triangle only is a hole's rim: over
    // both halves there is none.
    const edges = new Map();
    for (const primitive of await primitives(result.bytes)) {
        const at = primitive.getAttribute("POSITION");
        const name = (one) =>
            at
                .getElement(one, [])
                .map((value) => (value + 0).toFixed(5))
                .join()
                .replaceAll("-0.00000", "0.00000");
        const corners = [...primitive.getIndices().getArray()].map(name);
        for (let i = 0; i < corners.length; i += 3)
            for (let c = 0; c < 3; c++) {
                const edge = [corners[i + c], corners[i + ((c + 1) % 3)]];
                const key = edge.sort().join("|");
                edges.set(key, (edges.get(key) ?? 0) + 1);
            }
    }
    assert.deepEqual(
        [...edges].filter(([, count]) => count !== 2),
        []
    );
});

test("--seen-from finds the count: fewer from further away", async () => {
    const doc = new Document();
    doc.createScene().addChild(doc.createNode().setMesh(ball(doc, {})));
    const bytes = await glb(doc);
    const near = await fitModel(bytes, { seenFrom: 2 });
    const far = await fitModel(bytes, { seenFrom: 40 });
    assert.ok(near.after <= near.before);
    assert.ok(far.after < near.after / 3, `${far.after} of ${near.after}`);
    // Half a line of a phone's screen, at that distance.
    assert.ok(far.error < 40 * 0.0006, `${far.error}`);
    // A budget still holds.
    const both = await fitModel(bytes, { seenFrom: 2, triangles: 300 });
    assert.ok(both.after <= 300);
});

test("the build warns of a model heavier than a phone's frame", async () => {
    assert.equal(PHONE_TRIANGLES, SCENE_BUDGETS.phoneTriangles);
    const folder = mkdtempSync(join(tmpdir(), "oncyber-fit-"));
    const doc = new Document();
    doc.createScene().addChild(
        doc.createNode().setMesh(ball(doc, { rings: 240 }))
    );
    const file = join(folder, "statue.glb");
    writeFileSync(file, await glb(doc));
    const [heavy] = await optimizeModels(folder, { log() {} });
    assert.match(
        heavy.warnings[0],
        /^statue\.glb has 114,720 triangles, .*`npx oncyber fit`/
    );
    // Fitted, the build takes it as any other model.
    const out = join(mkdtempSync(join(tmpdir(), "oncyber-fit-")), "s.glb");
    writeFileSync(file, await glb(doc));
    await fitFile(file, out, { triangles: 6000 });
    const [light] = await optimizeModels(join(out, ".."), { log() {} });
    assert.deepEqual(light.warnings, []);
    assert.equal(light.meshes, true);
});
