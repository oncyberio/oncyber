import test from "node:test";
import assert from "node:assert/strict";
import { mobileGlassBudget } from "../src/mobileGlass.ts";

function clock() {
    const budget = mobileGlassBudget();
    let now = 0;
    budget.sample(now);
    return {
        pause(ms) {
            budget.pause();
            budget.sample((now += ms));
        },
        gap(ms) {
            budget.sample((now += ms));
        },
        play(fps, seconds) {
            const changes = [];
            for (let i = 1; i <= fps * seconds; i++) {
                const next = budget.sample(now + Math.round((i * 1000) / fps));
                if (next !== undefined) changes.push([i / fps, next]);
            }
            now += seconds * 1000;
            return changes;
        },
    };
}

test("a single bad second or a steady 45 fps keeps glass on", () => {
    const c = clock();
    assert.deepEqual(c.play(120, 2), []);
    assert.deepEqual(c.play(30, 1), []);
    assert.deepEqual(c.play(45, 10), []);
    assert.deepEqual(c.play(44, 5), [[2, true]]);
    assert.deepEqual(c.play(54, 10), []);
    assert.deepEqual(c.play(55, 10), [[8, false]]);
});

test("loading gaps and menus break streaks without turning blur back on", () => {
    const c = clock();
    c.play(30, 1);
    c.gap(900);
    assert.deepEqual(c.play(30, 2), [[2, true]]);
    assert.deepEqual(c.play(60, 7), []);
    c.pause(100);
    assert.deepEqual(c.play(60, 7), []);
    assert.deepEqual(c.play(48, 1), []);
    assert.deepEqual(c.play(120, 9), [[8, false]]);
});

test("if restoring glass slows play, wait longer before trying again", () => {
    const c = clock();
    for (const wait of [8, 16, 32, 60, 60]) {
        assert.deepEqual(c.play(30, 2), [[2, true]]);
        assert.deepEqual(c.play(60, wait), [[wait, false]]);
    }
    c.play(60, 20);
    assert.deepEqual(c.play(30, 2), [[2, true]]);
    assert.deepEqual(c.play(60, 8), [[8, false]]);
});
