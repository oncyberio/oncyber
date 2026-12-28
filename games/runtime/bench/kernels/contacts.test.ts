import assert from "node:assert/strict";
import test from "node:test";
import { candidates, type Pair } from "./contacts.ts";
import { oracle } from "./cases.ts";
import { load } from "./modules.ts";
import { check, heldOut, timed } from "./verify.ts";

const modules = load();

test("strict boundary, crossing, stationary, moving away and extrema", () => {
    const cases: [Pair, number, number][] = [
        [[0, 0, 0, 0], 1, 1],
        [[700, 0, 0, 0], 0, 0],
        [[420, 560, -1, 0], 0, 1],
        [[1200, 0, -500, 0], 0, 0],
        [[1199, 0, -500, 0], 0, 1],
        [[-250, 700, 500, 0], 0, 0],
        [[-250, 699, 500, 0], 0, 1],
        [[-250, 701, 500, 0], 0, 0],
        [[-699, 0, -500, 0], 1, 1],
        [[-34000, 34000, 500, -500], 0, 0],
    ];
    for (const [pair, near, sweep] of cases) {
        assert.equal(oracle(pair, false), near);
        assert.equal(oracle(pair, true), sweep);
    }
    check(
        modules,
        cases.map(([pair]) => pair),
        cases.length
    );
});

test("held-out pairs, unaligned columns and scalar tails", () => {
    const tails = 3 * (1 + 3 + 7 + 15 + 17 + 65 + 257);
    assert.equal(heldOut(modules), (4096 + tails) * 16 * 2 * 12);
});

test("every timed flag for both workloads", () => {
    assert.equal(timed(modules), 2 * 3 * 2 * 4096 * 12);
});

test("reject overflows before crossing the ABI", () => {
    for (const pair of [
        [34001, 0, 0, 0],
        [0, -34001, 0, 0],
        [0, 0, 501, 0],
        [0, 0, 0, -501],
        [0.5, 0, 0, 0],
    ] as Pair[]) {
        assert.throws(() => candidates(modules, [pair], 1, true), RangeError);
    }
});
