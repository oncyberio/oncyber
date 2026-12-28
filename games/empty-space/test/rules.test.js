import assert from "node:assert/strict";
import test from "node:test";
import { EDGE, SPAWN, arrivalSpot, keepOnFloor } from "../src/rules.js";

test("people stay on the floor", () => {
    const inside = keepOnFloor({ x: 3, z: -7 });
    assert.deepEqual(inside, { x: 3, z: -7 });
    for (const [x, z] of [
        [EDGE * 2, 0],
        [0, -EDGE * 2],
        [-EDGE * 3, EDGE * 3],
    ]) {
        const at = keepOnFloor({ x, z });
        assert.ok(Math.abs(at.x) < EDGE && Math.abs(at.z) < EDGE);
    }
});

test("everyone arrives near the same place, not on top of each other", () => {
    const draws = [0, 0.25, 0.5, 0.75, 1];
    const spots = draws.map((draw) => arrivalSpot(() => draw));
    for (const spot of spots) {
        assert.ok(Math.hypot(spot.x - SPAWN.x, spot.z - SPAWN.z) < 3);
        assert.deepEqual(keepOnFloor({ ...spot }), spot);
    }
    assert.equal(new Set(spots.map(({ x, z }) => `${x} ${z}`)).size, 5);
});
