import { test } from "node:test";
import assert from "node:assert/strict";
import { createPicturePacer, createSportsMotion } from "../src/sportsMotion.ts";

const runner = (i, x, vx = 6) => ({ i, x, z: 0, vx, vz: 0, act: "run" });
const frame = (x = 0) => ({
    players: [runner(0, x), runner(1, 9, 0)],
    phase: "play",
    ball: { x: 9, z: 0, owner: 1 },
});
test("a runner coasts for a bounded distance in open space, with no change to the rules picture", () => {
    const motion = createSportsMotion(() => 10);
    const f = frame(),
        copy = structuredClone(f);
    assert.equal(motion.draw(f, 1 / 60), f);
    let x = 0;
    for (let i = 1; i <= 80; i++) {
        const v = motion.draw(f, 1 / 60, i / 60);
        assert.ok(v.players[0].x >= x && v.players[0].x <= 0.55);
        assert.equal(v.players[1].x, 9);
        assert.deepEqual(v.ball, f.ball);
        x = v.players[0].x;
    }
    assert.ok(x > 0.5);
    assert.equal(motion.stats().coasts, 1);
    assert.deepEqual(f, copy);
});
test("a nearby opponent, loose ball, wall, action, or locally driven runner cuts off the projection", () => {
    for (const type of ["rival", "loose", "wall", "action", "local"]) {
        const f = frame(),
            motion = createSportsMotion(() => (type === "wall" ? 0 : 5));
        if (type === "rival") f.players[1].x = 0.95;
        if (type === "loose") f.ball = { owner: -1, x: 0, z: 0 };
        if (type === "action") f.players[0].act = "shot";
        assert.equal(
            motion.draw(f, 1 / 60, 0.1, undefined, () => type === "local")
                .players[0].x,
            0
        );
    }
});
test("a late correction is absorbed once and expires at independent drawing rates", () => {
    for (const hz of [30, 60, 120]) {
        const m = createSportsMotion(() => 5);
        const f = frame();
        f.players[0].vx = 0;
        m.draw(f, 1 / hz);
        f.players[0].x = 0.4;
        assert.ok(m.draw(f, 1 / hz).players[0].x < 0.2);
        for (let i = 0; i < hz; i++) m.draw(f, 1 / hz);
        assert.equal(m.draw(f, 1 / hz).players[0].x, 0.4);
        assert.equal(m.stats().corrections, 1);
        assert.equal(m.draw(frame(7), 1 / hz).players[0].x, 7);
        m.draw({ ...f, phase: "over" }, 1 / hz);
        assert.equal(m.draw(f, 1 / hz), f);
    }
});
test("only the picture cadence changes. Phase and possession edges bypass the timer", () => {
    const f = frame(),
        p = createPicturePacer();
    const count = () =>
        Array.from({ length: 600 }, () => p.send(f, 1 / 60)).filter(Boolean)
            .length;
    assert.equal(count(), 180);
    f.ball.owner = -1;
    assert.equal(p.send(f, 0), true);
    assert.equal(p.send(f, 0), false);
    assert.equal(count(), 250);
    f.phase = "score";
    assert.equal(p.send(f, 0), true);
    assert.equal(count(), 150);
    p.reset();
    assert.ok(p.send(f, 0));
});

test("losing an input acknowledgement cannot teleport the local player and the held ball", () => {
    for (const hz of [30, 60, 120]) {
        const m = createSportsMotion(() => 0);
        const f = frame();
        const draw = () => m.draw(f, 1 / hz, 0, undefined, (i) => i === 1);
        draw();
        f.players[1].x = 7;
        f.ball.x = 7.2;
        const first = draw();
        assert.ok(first.players[1].x >= 9 - 5 / hz - 1e-6);
        assert.ok(Math.abs(first.ball.x - first.players[1].x - 0.2) < 1e-6);
        for (let n = 0; n < hz; n++) draw();
        assert.equal(draw().players[1].x, 7);
        assert.equal(f.ball.x, 7.2);
        f.players[1].x = 0;
        assert.equal(draw().players[1].x, 0);
    }
});

test("repeating the same missing picture cannot slowly push a dribbler or the ball", () => {
    const f = frame();
    f.players[1].vx = 7;
    const m = createSportsMotion(() => 10);
    m.draw(f, 1 / 60);
    for (let i = 1; i < 40; i++) {
        const v = m.draw(f, 1 / 60, i / 60);
        assert.equal(v.ball.x, f.ball.x);
        assert.equal(v.players[1], f.players[1]);
    }
    f.players[0].vx = 40;
    assert.ok(
        createSportsMotion(() => 0.3).draw(f, 1 / 60, 0.2).players[0].x <= 0.15
    );
});
