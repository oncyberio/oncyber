const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const field = require("./fly-results.json");
const { review } = require("./match-review.cjs");

test("regional field controls include all six directions and retain the reported packet and byte totals", () => {
    assert.equal(new Set(field.rows.map(([a, b]) => a + "-" + b)).size, 6);
    for (const [a, b, ...rtts] of field.rows) {
        assert.notEqual(a, b);
        assert.ok(field.regions[a] && field.regions[b]);
        assert.ok(field.rows.some(([x, y]) => x === b && y === a));
        for (const row of rtts) {
            assert.equal(row.length, 4);
            assert.deepEqual(
                row,
                [...row].sort((a, b) => a - b)
            );
        }
    }
    for (const [kind, count] of Object.entries(field.packetsPerDirection)) {
        assert.equal(field.receivedAndEchoed[kind], field.rows.length * count);
        assert.equal(field.bytesPerDirection[kind] / count, { inputs: 176, snapshots: 418, events: 144 }[kind]);
    }
});

test("measured 1v1 pairs are matched by seed and roles, including the baseline deficit", () => {
    const [header, ...lines] = readFileSync(join(__dirname, "match-fly.csv"), "utf8").trim().split(/\r?\n/);
    const rows = lines.map((line) => {
        const fields = line.split(",");
        return Object.fromEntries(header.split(",").map((key, i) => [key, fields[i]]));
    });
    const pairs = rows.filter((r) => r.variant === "baseline");
    assert.equal(pairs.length, 6);
    assert.equal(rows.length, 12);
    for (const r of pairs) {
        const others = rows.filter((o) => o.variant === "improved" && o.ref === r.ref && o.guest === r.guest && o.seed === r.seed);
        assert.equal(others.length, 1);
        assert.ok(+others[0].dispatch < +r.dispatch);
        assert.ok(+others[0].ack < +r.ack);
        assert.ok(+others[0].sent < +r.sent);
    }
    assert.equal(
        rows.reduce((s, r) => s + Number(r.missed), 0),
        7
    );
    assert.deepEqual(
        rows.filter((r) => +r.missed > 0).map((r) => [r.variant, r.ref, r.guest, r.seed]),
        [["baseline", "sin", "iad", "7001"]]
    );
    for (const r of rows) {
        assert.equal(r.gaps, "0");
        assert.equal(r.scores, "True");
        assert.equal(r.replay, "True");
    }
});

test("successful transport and an equal score do not hide absent inputs or a mismatched replay", () => {
    const keys = Object.fromEntries(["shoot", "pass", "tackle", "through", "jump", "lob", "slide", "swap"].map((k) => [k, 3]));
    const page = { mode: "improved", seed: 7, taps: 24, motionTicks: 0, score: [0, 0], transport: { sent: 7, received: 7, bytes: 99, receivedBytes: 99, invalid: 0, compact: 5, sdk: { dropped: 0, limited: 0 } } };
    const host = { ...page, role: "referee", replayMatches: true, executed: { p0: keys, p1: { ...keys } }, missed: 0, duplicates: 0 };
    const guest = { ...page, role: "guest", dispatchMs: { n: 24 }, ackMs: { n: 24 } };
    assert.deepEqual(review(host, guest).failures, []);
    host.executed.p1.shoot--;
    host.replayMatches = false;
    assert.deepEqual(review(host, guest).failures, ["serial replay", "p1 shoot"]);
    assert.throws(() => review(host, { ...guest, seed: 8 }));
});
