import assert from "node:assert/strict";
import { test } from "node:test";
import { between, createSteps } from "../src/steps.ts";

test("a turn changes speed continuously at every refresh rate", () => {
    for (const hz of [60, 90, 120, 144]) {
        let tick = 0;
        const steps = createSteps({ x: 0, v: -3 });
        for (let i = 1; i <= hz; i++) {
            const { past, current, fraction } = steps.draw(1 / hz, (dt) => {
                assert.equal(dt, 1 / 60);
                return { x: ++tick, v: tick - 3 };
            });
            const time = Math.max(0, (i * 60) / hz - 1);
            assert.ok(
                Math.abs(between(past.x, current.x, fraction) - time) < 1e-8
            );
            assert.ok(
                Math.abs(between(past.v, current.v, fraction) - time + 3) < 1e-8
            );
        }
        assert.equal(tick, 60);
    }
});
test("a cut clears both snapshots and the time left from before it", () => {
    const steps = createSteps(1);
    assert.deepEqual(steps.draw(2.5 / 60, () => 2).current, 2);
    steps.reset(99);
    assert.deepEqual(steps.draw(1 / 120, assert.fail), {
        past: 99,
        current: 99,
        fraction: 0.5,
    });
    for (const value of [NaN, -1, Infinity]) {
        assert.throws(() => steps.draw(value, assert.fail), RangeError);
        assert.throws(() => createSteps(1, value), RangeError);
    }
    assert.throws(() => createSteps(1, 0), RangeError);
});
