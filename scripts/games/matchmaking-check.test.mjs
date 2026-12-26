import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { matchmakingWarnings } from "./matchmaking-check.mjs";

function build(files, run) {
    const out = mkdtempSync(join(tmpdir(), "matchmaking-"));
    try {
        mkdirSync(join(out, "assets"));
        for (const [name, text] of Object.entries(files))
            writeFileSync(join(out, name), text);
        run(out);
    } finally {
        rmSync(out, { recursive: true, force: true });
    }
}
const seats = { "assets/game.js": 'e==="table-limit"&&n.limited(t)' };

test("a game that seats strangers is asked to say so, once", () => {
    build(seats, (out) => {
        const [warning, ...more] = matchmakingWarnings(out, { party: {} });
        assert.equal(warning.code, "MATCHMAKING_UNDECLARED");
        assert.match(warning.message, /docs\/games\/matchmaking\.md/);
        assert.deepEqual(more, []);
        assert.equal(matchmakingWarnings(out).length, 1);
    });
});

test("either answer in game.json settles it", () => {
    build(seats, (out) => {
        for (const matchmaking of [true, false])
            assert.deepEqual(
                matchmakingWarnings(out, { party: { matchmaking } }),
                []
            );
    });
});

test("a game with no tables hears nothing", () => {
    build(
        { "assets/game.js": 'post("table")', "a.css": '"table-limit"' },
        (out) => assert.deepEqual(matchmakingWarnings(out), [])
    );
});

test("the word it looks for is the matchmaker's", () => {
    const source = readFileSync(
        new URL("../../games/runtime/src/matchmaking.ts", import.meta.url),
        "utf8"
    );
    assert.match(source, /kind === "table-limit"/);
});
