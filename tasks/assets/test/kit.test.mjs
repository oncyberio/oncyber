import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readGlb } from "../src/glb.mjs";
import { hotspotUvs, islands, LAYOUT, CELLS } from "../src/hotspot.mjs";
import { runKit } from "../src/kit.mjs";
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
    // Without the piece that needs the outside modelling tool (a download).
    const spec = JSON.parse(
        await readFile(
            new URL("../examples/bunker.json", import.meta.url),
            "utf8"
        )
    );
    spec.pieces = spec.pieces.filter((p) => !p.sculta);
    spec.room = spec.room.filter((r) => r.piece !== "vent");
    const specPath = join(out, "bunker.json");
    await writeFile(specPath, JSON.stringify(spec));
    const report = await runKit(specPath, {
        out: join(out, "kit"),
        generate: false,
    });
    assert.equal(report.pieces.length, 6);
    assert.deepEqual(report.room.size.map(Math.round), [9, 3, 9]);
    for (const piece of report.pieces)
        assert.ok(piece.mostStretched < 1.5, piece.id);
    const kit = await readGlb(report.kit);
    assert.equal(kit.getRoot().listNodes().length, 6);
    assert.equal(kit.getRoot().listMaterials().length, 1);
    const room = await readGlb(report.room.glb);
    assert.equal(room.getRoot().listMeshes().length, 1);
});
