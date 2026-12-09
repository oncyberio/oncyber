import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readGlb } from "../src/glb.mjs";
import { pngBytes } from "../src/image.mjs";
import { photoToGlb } from "../src/photo.mjs";
import { syntheticRoom } from "./synthetic.mjs";

test("maps on disk become a levelled, simplified GLB without calling a model", async () => {
    const room = syntheticRoom({ width: 256, height: 192 });
    const dir = await mkdtemp(join(tmpdir(), "assets-"));
    // Any picture will do for colour: shade by normal.
    const color = new Uint8Array(room.width * room.height * 3);
    for (let i = 0; i < room.width * room.height; i++)
        for (let k = 0; k < 3; k++)
            color[i * 3 + k] =
                80 + Math.round(room.normals[i * 3 + k] * 60 + 60);
    await writeFile(
        join(dir, "color.png"),
        await pngBytes({
            data: color,
            width: room.width,
            height: room.height,
            channels: 3,
        })
    );
    await writeFile(join(dir, "depth.png"), await pngBytes(room.depthImage));
    await writeFile(join(dir, "normals.png"), await pngBytes(room.normalImage));
    const report = await photoToGlb({ maps: dir, out: dir, name: "room" });
    assert.equal(report.camera.fov, 70);
    assert.ok(Math.abs(report.floor.tilt - 10) < 3);
    assert.ok(report.triangles.kept < report.triangles.built / 2);
    const doc = await readGlb(report.glb);
    const names = doc
        .getRoot()
        .listNodes()
        .map((n) => n.getName());
    assert.deepEqual(names, ["surface"]);
    const mat = doc.getRoot().listMaterials()[0];
    assert.ok(mat.getBaseColorTexture());
    assert.ok(mat.getExtension("KHR_materials_unlit"));
});

test("fine relief: a bump on a tilted wall shows, the wall's own tilt does not", async () => {
    const { detailNormalMap } = await import("../src/surface.mjs");
    const [w, h] = [128, 96];
    const normals = new Float32Array(w * h * 3);
    // A wall turned 30 degrees about y, facing the camera (z < 0).
    const wall = [Math.sin(Math.PI / 6), 0, -Math.cos(Math.PI / 6)];
    for (let i = 0; i < w * h; i++) normals.set(wall, i * 3);
    // One pixel leaning 15 degrees up from it.
    const a = Math.PI / 12;
    const at = 48 * w + 64;
    normals.set(
        [wall[0] * Math.cos(a), -Math.sin(a), wall[2] * Math.cos(a)],
        at * 3
    );
    const map = detailNormalMap(normals, w, h);
    const flat = [map[0], map[1], map[2]];
    assert.deepEqual(flat, [128, 128, 255]);
    // Leaning toward the picture's up: green above the middle.
    assert.ok(map[at * 3 + 1] > 150, String(map[at * 3 + 1]));
    assert.ok(Math.abs(map[at * 3] - 128) < 6);
});
