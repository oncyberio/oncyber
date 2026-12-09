import assert from "node:assert/strict";
import { test } from "node:test";
import {
    decodeDepthImage,
    depthToF,
    encodeDepthImage,
    fToDepth,
    project,
    walk,
} from "../src/hilbert.mjs";
import { bounds, gridMesh, levelOnFloor } from "../src/mesh.mjs";
import { reconstruct } from "../src/perception.mjs";
import { syntheticRoom } from "./synthetic.mjs";

test("the colour walk round-trips depth", () => {
    for (const d of [0, 0.3, 1, 2.5, 7, 20, 55]) {
        const f = depthToF(d);
        assert.ok(Math.abs(fToDepth(f) - d) < 1e-9 * Math.max(1, d));
        const [r, g, b] = walk(f);
        const p = project(r, g, b);
        assert.ok(Math.abs(fToDepth(p.f) - d) < 1e-6 * Math.max(1, d));
        assert.ok(p.off < 1e-9);
    }
    assert.deepEqual(walk(0), [0, 0, 0]);
    assert.equal(fToDepth(1), Infinity);
});

test("8-bit depth keeps about 1% at room distances", () => {
    const depth = Float32Array.from([0.5, 1, 2, 4, 8]);
    const back = decodeDepthImage(encodeDepthImage(depth, 5, 1)).depth;
    for (let i = 0; i < depth.length; i++)
        assert.ok(
            Math.abs(back[i] - depth[i]) / depth[i] < 0.012,
            `${depth[i]} -> ${back[i]}`,
        );
});

test("a synthetic room comes back at its size, upright", () => {
    const room = syntheticRoom();
    const scene = reconstruct(room.depthImage, room.normalImage, {
        iterations: 300,
    });
    // Stored normals are x right, y up, z toward camera: flips y and z.
    assert.deepEqual(scene.normalSigns, [1, -1, -1]);
    assert.ok(Math.abs(scene.fov - room.fov) <= 4, `fov ${scene.fov}`);
    assert.ok(Math.abs(scene.shift) < 0.3, `shift ${scene.shift}`);
    let err = 0;
    let count = 0;
    for (let i = 0; i < room.depth.length; i++) {
        if (!Number.isFinite(scene.depth[i])) continue;
        err += Math.abs(scene.depth[i] - room.depth[i]) / room.depth[i];
        count++;
    }
    assert.ok(err / count < 0.03, `mean depth error ${err / count}`);
    const mesh = gridMesh(scene, { stride: 2 });
    assert.ok(mesh.indices.length > 1000);
    const level = levelOnFloor(mesh);
    assert.ok(level, "floor found");
    assert.ok(Math.abs(level.tilt - 10) < 3, `tilt ${level.tilt}`);
    assert.ok(
        Math.abs(level.cameraHeight - 1.6) < 0.15,
        `eye ${level.cameraHeight}`,
    );
    const b = bounds(mesh.positions);
    assert.ok(Math.abs(b.size[0] - 6) < 0.5, `width ${b.size[0]}`);
    assert.ok(b.max[1] > 2.6 && b.max[1] < 3.3, `ceiling ${b.max[1]}`);
});
