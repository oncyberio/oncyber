import assert from "node:assert/strict";
import test from "node:test";
import { PLINTH, ROOF, SPAWN, keepOnRoof } from "../src/rules.js";

test("people stay on the roof", () => {
    assert.deepEqual(keepOnRoof({ x: 3, z: -7 }), { x: 3, z: -7 });
    const at = keepOnRoof({ x: ROOF * 4, z: -ROOF * 4 });
    assert.ok(Math.abs(at.x) < ROOF && Math.abs(at.z) < ROOF);
});

test("nobody walks through the sculpture, not even from its middle", () => {
    for (const from of [
        { x: 0.3, z: 0.4 },
        { x: 0, z: 0 },
    ]) {
        const at = keepOnRoof({ ...from });
        assert.ok(Math.abs(Math.hypot(at.x, at.z) - PLINTH) < 1e-9);
    }
});

test("visitors arrive on the roof, clear of the sculpture", () => {
    const { x, z } = SPAWN;
    assert.deepEqual(keepOnRoof({ x, z }), { x, z });
});
