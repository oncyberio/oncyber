// When a game draws a picture, played against machines that keep up and
// machines that do not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createPace } from "../src/pace.ts";

/**
 * A screen that asks `hz` times a second and a chip that takes `cost(t)` ms
 * over a whole picture, one after the other. While two of them wait the
 * browser asks for no more. Says when each picture was seen.
 */
function play(pace, { hz, cost, seconds, from = 0, jitter = 0.1 }) {
    const gap = 1000 / hz;
    let free = 0,
        n = 1;
    const waiting = [],
        seen = [];
    const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
    for (
        let i = Math.round((from * 1000) / gap);
        i * gap < (from + seconds) * 1000;
        i++
    ) {
        const t = i * gap;
        while (waiting.length && waiting[0].done <= t)
            pace.took(waiting[0].done - waiting.shift().sent);
        if (waiting.length > 1 || !pace.beat(t + rnd() * jitter)) continue;
        const sent = t + 2;
        free = Math.max(free, sent) + cost(t / 1000, rnd) * pace.sharp ** 2;
        waiting.push({ sent, done: free });
        seen.push({
            t: t / 1000,
            at: Math.ceil(free / gap) * gap,
            sharp: pace.sharp,
        });
    }
    return seen;
}
/** Pictures a second between two times, and how many came out of step. */
const between = (seen, a, b) => {
    const some = seen.filter((s) => s.t >= a && s.t < b);
    const steps = some.slice(1).map((s, i) => s.at - some[i].at);
    const usual = [...steps].sort((x, y) => x - y)[
        Math.floor(steps.length / 2)
    ];
    return {
        fps: some.length / (b - a),
        uneven:
            steps.filter((s) => Math.abs(s - usual) > 1).length / steps.length,
        sharp: Math.min(...some.map((s) => s.sharp)),
    };
};

test("a machine that keeps up gives a fast screen all it asks for", () => {
    const seen = play(createPace(), { hz: 120, cost: () => 3.5, seconds: 120 });
    const all = between(seen, 2, 120);
    assert.ok(all.fps > 119, `${all.fps}`);
    assert.equal(all.sharp, 1);
});

test("busy with something else as well, it is an even 60 and not a stumble", () => {
    const busy = (t, rnd) => (t > 60 && t < 150 ? 9.5 + rnd() * 2.5 : 3.5);
    const seen = play(createPace(), { hz: 120, cost: busy, seconds: 260 });
    const [before, during, after] = [
        between(seen, 5, 60),
        between(seen, 65, 150),
        between(seen, 200, 260),
    ];
    assert.ok(before.fps > 119);
    assert.ok(Math.abs(during.fps - 60) < 1.5, `${during.fps}`);
    assert.ok(during.uneven < 0.01, `${during.uneven}`);
    assert.ok(after.fps > 119, `${after.fps}`);
    assert.equal(
        Math.min(before.sharp, during.sharp, after.sharp),
        1,
        "none of it cost any sharpness"
    );
});

test("it does not keep trying what keeps failing", () => {
    // The chip says it has room each time it is asked, and never does.
    const pace = createPace();
    pace.took = () => {};
    const seen = play(pace, {
        hz: 120,
        cost: (t, rnd) => 9.5 + rnd() * 2,
        seconds: 1200,
    });
    const tries = seen
        .filter((s, i) => i > 2 && s.at - seen[i - 1].at < 12 && s.t > 10)
        .map((s) => Math.round(s.t / 10));
    assert.ok(new Set(tries).size < 14, `${[...new Set(tries)]}`);
});

test("too slow for 60 it loses sharpness, not evenness, and gets it back", () => {
    const seen = play(createPace(), {
        hz: 60,
        cost: (t) => (t < 60 ? 24 : 8),
        seconds: 200,
    });
    const [during, after] = [between(seen, 25, 60), between(seen, 170, 200)];
    assert.ok(
        during.fps > 58 && during.uneven < 0.03,
        `${during.fps} ${during.uneven}`
    );
    assert.ok(during.sharp < 1 && during.sharp >= 0.7, `${during.sharp}`);
    assert.equal(after.sharp, 1);
});

test("every kind of screen gets a whole number of its own steps", () => {
    const slow = (t, rnd) => 11.5 + rnd() * 3;
    for (const [hz, fps] of [
        [60, 60],
        [75, 75],
        [90, 90],
        [144, 72],
        [165, 82.5],
        [240, 80],
    ]) {
        const seen = play(createPace(), { hz, cost: slow, seconds: 60 });
        const end = between(seen, 40, 60);
        assert.ok(Math.abs(end.fps - fps) < 6, `${hz}: ${end.fps}`);
    }
});

test("a stop for loading is nobody's fault", () => {
    const pace = createPace();
    play(pace, { hz: 120, cost: () => 3, seconds: 10 });
    for (let i = 0; i < 8; i++) pace.beat(10100 + i * 400);
    const seen = play(pace, { hz: 120, cost: () => 3, seconds: 10, from: 14 });
    assert.ok(between(seen, 14.5, 24).fps > 119);
    assert.equal(pace.sharp, 1);
});

test("a phone is asked for no more than 60", () => {
    const seen = play(createPace({ top: 60 }), {
        hz: 120,
        cost: () => 4,
        seconds: 30,
    });
    assert.ok(Math.abs(between(seen, 3, 30).fps - 60) < 1);
});
