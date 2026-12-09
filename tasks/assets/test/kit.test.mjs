import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readGlb } from "../src/glb.mjs";
import { hotspotUvs, islands, LAYOUT, CELLS } from "../src/hotspot.mjs";
import { runKit } from "../src/kit.mjs";
import { bounds } from "../src/mesh.mjs";
import { bevelBox, triangulate } from "../src/shapes.mjs";

test("a bevelled box has 26 flat faces, all facing out", () => {
    const { positions } = triangulate(bevelBox([4, 3, 0.3], 0.03));
    const faces = islands(positions);
    assert.equal(faces.length, 26);
});

test("a 4 x 3 wall face takes a wide hotspot, upright", () => {
    const { positions } = triangulate(bevelBox([4, 3, 0.3], 0));
    const { uvs, islands: faces } = hotspotUvs(positions, { seed: 3 });
    const front = faces.find((f) => f.size[0] === 4 && f.size[1] === 3);
    assert.ok(front, JSON.stringify(faces));
    const [, , w, h] = LAYOUT[front.rect];
    assert.ok(w >= h, "a wide face gets a wide or square rectangle");
    assert.ok(!front.turned);
    for (const v of uvs) assert.ok(v >= 0 && v <= 1);
    assert.equal(CELLS, 8);
});

test("the example kit builds offline: kit, room and report", async () => {
    const out = await mkdtemp(join(tmpdir(), "kit-"));
    const specPath = new URL("../examples/bunker.json", import.meta.url)
        .pathname;
    const report = await runKit(specPath, {
        out: join(out, "kit"),
        generate: false,
    });
    assert.equal(report.pieces.length, 7);
    assert.deepEqual(report.room.size.map(Math.round), [9, 3, 9]);
    for (const piece of report.pieces)
        assert.ok(piece.mostStretched < 1.5, piece.id);
    const kit = await readGlb(report.kit);
    assert.equal(kit.getRoot().listNodes().length, 7);
    assert.equal(kit.getRoot().listMaterials().length, 1);
    const room = await readGlb(report.room.glb);
    assert.equal(room.getRoot().listMeshes().length, 1);
});

test("a three.js script piece: slots cut through a plate", async () => {
    const { scriptGeometry } = await import("../src/model.mjs");
    const { positions } = await scriptGeometry(
        new URL("../examples/pieces/vent.mjs", import.meta.url).pathname
    );
    const faces = islands(positions);
    // Front, back, 18 bevel faces, and four walls in each of seven slots.
    assert.ok(faces.length >= 7 * 4 + 2, String(faces.length));
    const { min, max } = bounds(positions);
    assert.deepEqual(
        max.map((v, k) => Number((v - min[k]).toFixed(3))),
        [1.2, 0.6, 0.1]
    );
});

test("a round part is one wrapped strip, shaded smooth, and a glow is split off", async () => {
    const { helpers, flatten } = await import("../src/model.mjs");
    const { shadedNormals } = await import("../src/hotspot.mjs");
    const g = flatten(helpers.cylinder(0.1, 0.5, 24));
    const positions = Float32Array.from(g.attributes.position.array);
    const smooth = Float32Array.from(g.attributes.smooth.array);
    const { islands: faces } = hotspotUvs(positions, {
        smooth,
        sourceUvs: Float32Array.from(g.attributes.uv.array),
    });
    // The side as one piece, and the two caps.
    assert.equal(faces.length, 3);
    const side = faces.find((f) => f.wrapped);
    assert.ok(Math.abs(side.size[0] - 2 * Math.PI * 0.1) < 0.02, side.size);
    assert.equal(side.size[1], 0.5);
    // On the side, a vertex normal points straight out from the axis.
    const normals = shadedNormals(positions, smooth);
    for (let i = 0; i < positions.length / 3; i++) {
        if (Math.abs(normals[i * 3 + 1]) > 0.5) continue;
        const r = Math.hypot(positions[i * 3], positions[i * 3 + 2]);
        const d =
            (normals[i * 3] * positions[i * 3] +
                normals[i * 3 + 2] * positions[i * 3 + 2]) /
            r;
        assert.ok(d > 0.999, String(d));
    }
    const lit = flatten(helpers.glow(helpers.ball(0.03), [1, 0.8, 0.5], 4));
    assert.equal(lit.attributes.glow.array[0], 4);
});

test("a material is kept in the library and used again without a model", async () => {
    const { listMaterials, saveMaterial } = await import("../src/library.mjs");
    const { placeholderAtlas } = await import("../src/kit.mjs");
    const dir = await mkdtemp(join(tmpdir(), "library-"));
    const maps = join(dir, "maps");
    await placeholderAtlas(maps);
    const library = join(dir, "library");
    const entry = await saveMaterial({
        maps,
        name: "Test Stone",
        description: "grey test stone",
        texelsPerMeter: 512,
        library,
        withPreview: false,
    });
    assert.equal(entry.slug, "test-stone");
    assert.deepEqual(
        (await listMaterials(library)).map((m) => m.slug),
        ["test-stone"]
    );
    const specPath = join(dir, "spec.json");
    await writeFile(
        specPath,
        JSON.stringify({
            name: "reuse",
            material: "library:test-stone",
            pieces: [{ id: "slab", box: [1, 0.1, 1] }],
        })
    );
    // generate: true would call a model if the library were not used.
    const report = await runKit(specPath, {
        out: join(dir, "out"),
        library,
    });
    assert.equal(report.pieces.length, 1);
    await assert.rejects(
        runKit(specPath, { out: join(dir, "out2"), library: join(dir, "no") }),
        /no material "test-stone"/
    );
});
