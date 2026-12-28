import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { buildShirts } from "./regular-shirts.mjs";
import {
    shirtMasks,
    shirtPath,
    shirts,
} from "../features/avatar-picker/regularShirts.ts";

async function readModel(file) {
    const src = await readFile(file);
    assert.equal(src.toString("ascii", 0, 4), "glTF");
    assert.equal(src.readUInt32LE(8), src.length);
    const end = 20 + src.readUInt32LE(12);
    const json = JSON.parse(src.toString("utf8", 20, end));
    assert.equal(src.readUInt32LE(end), src.length - end - 8);
    const bin = src.subarray(end + 8);
    assert.equal(json.buffers[0].byteLength, bin.length);
    const view = json.bufferViews[json.images[0].bufferView];
    const png = bin.subarray(
        view.byteOffset,
        view.byteOffset + view.byteLength
    );
    const pixels = await sharp(png).ensureAlpha().raw().toBuffer();
    // The sizes are allowed to change with PNG compression, nothing else.
    delete json.buffers[0].byteLength;
    delete view.byteLength;
    return { json, rig: bin.subarray(0, view.byteOffset), pixels };
}

test("all public shirts preserve the base rig and every non-clothing row", async (t) => {
    const folder = await mkdtemp(join(tmpdir(), "oc-shirt-test-"));
    t.after(() => rm(folder, { force: true, recursive: true }));
    for (const id of Object.keys(shirtMasks)) {
        const original = await readModel(
            new URL(
                "../public/models/regulars/" +
                    id.slice("regulars-".length) +
                    ".vrm",
                import.meta.url
            )
        );
        await buildShirts(id, pathToFileURL(folder + "/"));
        const results = [];
        for (const index of shirts.keys()) {
            const path = shirtPath(id, index);
            if (!index) {
                assert.equal(path, undefined);
                continue;
            }
            const next = await readModel(join(folder, path));
            assert.deepEqual(next.json, original.json);
            assert.ok(next.rig.equals(original.rig), id + " changed rig");
            const row = 1024 * 4;
            for (const [from, to] of [
                [400, 860],
                [868, 896],
            ]) {
                assert.ok(
                    next.pixels
                        .subarray(row * from, row * to)
                        .equals(original.pixels.subarray(row * from, row * to)),
                    id + " changed non-shirt texture"
                );
            }
            const shirt = next.pixels.subarray(0, 400 * row);
            assert.ok(!shirt.equals(original.pixels.subarray(0, 400 * row)));
            assert.ok(!results.some((other) => other.equals(shirt)));
            results.push(shirt);
        }
    }
});
