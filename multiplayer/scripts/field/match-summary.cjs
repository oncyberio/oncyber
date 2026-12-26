// These two lab exports have only unquoted numeric and enum fields.
// Pair within each session. A rerun on the same route is a new pair.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const assert = require("node:assert/strict");
function read(name) {
    const [header, ...lines] = readFileSync(join(__dirname, name), "utf8").trim().split(/\r?\n/);
    const keys = header.split(",");
    return lines.map((line) => {
        const fields = line.split(",");
        assert.equal(fields.length, keys.length);
        return Object.fromEntries(keys.map((key, i) => [key, fields[i]]));
    });
}
function aggregate(rows) {
    const sum = (k) => rows.reduce((s, r) => s + Number(r[k]), 0);
    const median = (k) => {
        const a = rows.map((r) => Number(r[k])).sort((x, y) => x - y);
        return Number(((a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2).toFixed(4));
    };
    return {
        trials: rows.length,
        attempts: 24 * rows.length,
        missed: sum("missed"),
        duplicates: sum("duplicate"),
        guestBytes: sum("sent"),
        refereeBytes: sum("refBytes"),
        combinedBytes: sum("sent") + sum("refBytes"),
        replayTicks: sum("ticks"),
        medianOfP95: Object.fromEntries(["dispatch", "ack", "updates", "rewind", "correction"].map((k) => [k, median(k)])),
    };
}
function compare(rows) {
    const select = (variant) => rows.filter((r) => r.variant === variant);
    return { baseline: aggregate(select("baseline")), improved: aggregate(select("improved")) };
}
module.exports = { read, compare };
if (require.main === module) {
    const concurrent = read("match-fly.csv"),
        isolated = read("match-isolated.csv");
    console.log(JSON.stringify({ concurrent: compare(concurrent), isolated: compare(isolated), both: compare([...concurrent, ...isolated]) }, null, 2));
}
