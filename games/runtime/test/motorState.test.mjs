import assert from "node:assert/strict";
import test from "node:test";
import {
    BUDGET_MS,
    MOTOR_STILL,
    REST_MS,
    motorTransition,
} from "../src/motorState.ts";
import { leaseTriggers, SHAKE_LONGEST_MS } from "../src/padEffects.ts";

const play = (state, now, ms, level = 1) =>
    motorTransition(state, { type: "play", now, ms, level });

test("the motor machine: still, playing, still", () => {
    const rows = [
        // [event, phase after, granted]
        [{ type: "play", now: 1000, ms: 70, level: 0.5 }, "playing", 70],
        [{ type: "tick", now: 1050 }, "playing", 70],
        [{ type: "tick", now: 1070 }, "still", 70],
        [{ type: "play", now: 1100, ms: 5, level: 1 }, "still", 0],
        [{ type: "play", now: 1200, ms: 300, level: 1 }, "playing", 300],
        [{ type: "stop", now: 1250 }, "still", 0],
    ];
    let state = MOTOR_STILL;
    for (const [event, phase, granted] of rows) {
        state = motorTransition(state, event);
        assert.equal(state.phase, phase, JSON.stringify(event));
        assert.equal(state.granted, granted, JSON.stringify(event));
    }
    // An event that changes nothing returns the same object.
    assert.equal(motorTransition(state, { type: "tick", now: 1250 }), state);
});

test("a caller stuck asking every frame goes quiet, and stays quiet until it stops", () => {
    let state = MOTOR_STILL;
    let on = 0;
    let t = 0;
    for (; t < 60_000; t += 16) {
        state = play(state, t, 100, 1);
        if (state.granted) on = t;
    }
    // Full strength: about BUDGET_MS of vibration, then nothing for the
    // rest of the minute.
    assert.ok(on < BUDGET_MS + 200, `last played at ${on}`);
    assert.equal(state.phase, "resting");
    state = motorTransition(state, { type: "tick", now: t + REST_MS });
    assert.equal(state.phase, "still");
    assert.ok(play(state, t + REST_MS, 100).granted > 0);
});

test("no single effect outlasts the budget, however long it asks", () => {
    const state = play(MOTOR_STILL, 0, 60_000, 1);
    assert.ok(state.granted <= BUDGET_MS);
});

test("light buzzes last longer than full strength, and quiet earns time back", () => {
    let light = MOTOR_STILL;
    let lightOn = 0;
    for (let t = 0; t < 30_000; t += 50) {
        light = play(light, t, 60, 0.1);
        if (light.granted) lightOn = t;
    }
    assert.ok(lightOn > 2 * BUDGET_MS, `light buzz played until ${lightOn}`);
    // Short taps with gaps between never rest.
    let taps = MOTOR_STILL;
    for (let t = 0; t < 120_000; t += 200) {
        taps = play(taps, t, 70, 0.6);
        assert.equal(taps.granted, 70, `tap at ${t}`);
    }
});

test("a trigger shake ends by itself, and one asked for without a break is cut", () => {
    const shake = { right: { kind: "shake", ms: 2000 } };
    let { lease, effects } = leaseTriggers({}, shake, 0);
    assert.equal(effects.right.kind, "shake");
    assert.equal(lease.right.endsAt, 2000);
    // Renewed twice a second: on until the longest, then off while asked.
    let t = 1000;
    for (; t <= SHAKE_LONGEST_MS + 5000; t += 500) {
        ({ lease, effects } = leaseTriggers(lease, shake, t));
        if (t < SHAKE_LONGEST_MS)
            assert.equal(effects.right.kind, "shake", `at ${t}`);
        else assert.equal(effects.right.kind, "off", `at ${t}`);
        assert.ok(
            effects.right.kind === "off" ||
                lease.right.endsAt <= SHAKE_LONGEST_MS,
            `ends ${lease.right.endsAt}`
        );
    }
    // A break lets it start again.
    ({ effects } = leaseTriggers(lease, shake, t + 1500));
    assert.equal(effects.right.kind, "shake");
    // Setting the trigger to something else lets go of the lease.
    ({ lease } = leaseTriggers(lease, { right: { kind: "resist" } }, t + 1600));
    assert.equal(lease.right, undefined);
});
