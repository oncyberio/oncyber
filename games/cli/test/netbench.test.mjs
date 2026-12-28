// Exercise the CLI from an empty directory, without a project or login.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../lib/cli.mjs";

const small = [
    "--sessions=2",
    "--generations",
    "1",
    "--holdout=1",
    "--seed",
    "1",
];

function workspace(t) {
    const cwd = mkdtempSync(join(tmpdir(), "netbench-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const out = [];
    const err = [];
    t.mock.method(console, "log", (...parts) => out.push(parts.join(" ")));
    t.mock.method(console, "error", (...parts) => err.push(parts.join(" ")));
    async function run(args, status = 0) {
        out.length = err.length = 0;
        const result = await main(["netbench", ...args], { cwd, env: {} });
        const stderr = err.join("\n");
        assert.equal(result ?? 0, status, args.join(" ") + "\n" + stderr);
        return { stdout: out.join("\n"), stderr };
    }
    return { cwd, run };
}

test("help names the trusted local option and requires no experiment", async (t) => {
    const { run } = workspace(t);
    const { stdout } = await run(["./missing.mjs", "--help"]);
    assert.match(stdout, /oncyber netbench/);
    assert.match(stdout, /football.*basketball/);
    assert.match(stdout, /trusted/i);
    for (const flag of [
        "sessions",
        "generations",
        "holdout",
        "seed",
        "hz",
        "full-window",
        "verify",
        "json",
    ])
        assert.ok(stdout.includes("--" + flag));
});

test("usage mistakes return 2 with a command-specific hint", async (t) => {
    const { run } = workspace(t);
    for (const args of [
        [],
        ["football", "basketball"],
        ["experiment.js"],
        ["football", "--sessions"],
        ["football", "--json=true"],
        ["football", "--hz=90"],
        ["football", "--verify"],
        ["football", "--full-window=true"],
        ["football", "--verify=missing.json", "--sessions=2"],
        ["football", "--verify=missing.json", "--generations=2"],
        ["football", "--verify=missing.json", "--full-window"],
        ["football", "--verify=missing.json", "--holdout=9"],
    ]) {
        const { stderr } = await run(args, 2);
        assert.match(stderr, /usage: npx oncyber netbench /);
        assert.match(stderr, /netbench --help/);
    }
});

test("invalid numeric options fail before importing a local module", async (t) => {
    const { cwd, run } = workspace(t);
    writeFileSync(
        join(cwd, "trap.mjs"),
        'throw new Error("module was imported");'
    );
    for (const [key, value] of [
        ["sessions", "0"],
        ["sessions", "100001"],
        ["generations", "9"],
        ["holdout", "1.5"],
        ["holdout", "2001"],
        ["seed", "NaN"],
        ["seed", "1073741824"],
    ]) {
        const { stderr } = await run(["./trap.mjs", "--" + key, value], 2);
        assert.ok(stderr.split("\n")[0].includes("--" + key));
        assert.doesNotMatch(stderr, /module was imported/);
    }
    // A custom experiment owns its simulation rate, even at a valid 60 Hz.
    assert.match(
        (await run(["./trap.mjs", "--hz=60"], 2)).stderr.split("\n")[0],
        /simulation rate|--hz/
    );
});

test("built-in JSON repeats exactly and reports rejected candidates", async (t) => {
    const { cwd, run } = workspace(t);
    const args = [
        "basketball",
        "--hz=120",
        "--sessions=2",
        "--generations=2",
        "--holdout=1",
        "--seed=7",
        "--json",
        "--site=ignored",
    ];
    const { stdout } = await run(args);
    const report = JSON.parse(stdout);
    assert.equal((await run(args)).stdout, stdout);
    assert.equal(report.game, "basketball");
    assert.equal(report.hz, 120);
    assert.equal(report.fullWindow, false);
    assert.equal(report.seed, 7);
    assert.equal(report.distinctSeeds, 2);
    assert.equal(report.simulatedTraces, 28);
    assert.equal(report.candidates.length, 14);
    assert.equal(report.winners.length, 2);
    assert.equal(report.fullMatches, 2);
    assert.equal(report.gates.reference, true);
    assert.equal(report.gates.sample, false);
    assert.equal(report.recommendation, null);
    assert.deepEqual(readdirSync(cwd), []);
});

test("a safe rejection is a successful human-readable search", async (t) => {
    const { run } = workspace(t);
    const { stdout } = await run(["football", ...small]);
    assert.match(stdout, /football, 60 Hz/);
    assert.match(stdout, /Default.*bytes.*packets/);
    assert.match(stdout, /Finalist.*bytes.*packets/);
    assert.match(stdout, /Keep the existing schedule.*sample/);
});

function experiment(step, pair = "[i & 1, seed & 1]") {
    return `
        const seen = new Set();
        let serial = 0;
        export default {
            name: "local game",
            rules: {
                initial: 0, hz: 120, maxInput: 1,
                isState: Number.isSafeInteger,
                step(state, [a,b]) { return ${step}; }
            },
            inputs(seed) {
                if (seen.has(seed)) throw new Error("duplicate seed");
                seen.add(seed);
                return Array.from({ length: 120 }, (_, i) => ${pair});
            }
        };
    `;
}

test("a trusted .mjs resolves from the caller and chooses its own rate", async (t) => {
    const { cwd, run } = workspace(t);
    const name = "local #1.mjs";
    writeFileSync(join(cwd, name), experiment("state + a - b"));
    const { stdout } = await run([
        "./" + name,
        "--sessions=16",
        "--holdout=10",
        "--generations=1",
        "--seed=1",
        "--json",
    ]);
    const report = JSON.parse(stdout);
    assert.equal(report.game, "local game");
    assert.equal(report.hz, 120);
    assert.equal(report.control.timing.frames, 2400);
    assert.ok(Object.values(report.gates).every(Boolean));
    assert.equal(report.recommendation.hz, 120);
    assert.ok(report.finalist.bytes < report.control.bytes);
    assert.deepEqual(readdirSync(cwd), [name]);
});

test("invalid exports fail and broken replay parity returns 1", async (t) => {
    const { cwd, run } = workspace(t);
    const args = ["./bad.mjs", ...small, "--json"];
    writeFileSync(join(cwd, "empty.mjs"), "export default {};");
    await assert.rejects(run(["./empty.mjs", ...small]), /default export/);

    // Hidden mutable state makes each replay differ from the offline result.
    writeFileSync(join(cwd, "bad.mjs"), experiment("++serial"));
    const report = JSON.parse((await run(args, 1)).stdout);
    assert.equal(report.gates.reference, false);
    assert.equal(report.recommendation, null);
});

async function acceptedSearch(t) {
    const { cwd, run } = workspace(t);
    writeFileSync(join(cwd, "game.mjs"), experiment("state + a - b"));
    const { stdout } = await run([
        "./game.mjs",
        "--sessions=16",
        "--holdout=10",
        "--generations=1",
        "--seed=1",
        "--full-window",
        "--json",
    ]);
    const report = JSON.parse(stdout);
    assert.equal(report.fullWindow, true);
    assert.equal(report.recommendation.fullWindow, true);
    const path = join(cwd, "search report.json");
    writeFileSync(path, stdout);
    const verify = [
        "--verify",
        "search report.json",
        "--holdout=10",
        "--seed=1",
        "--json",
    ];
    return { cwd, run, report, path, verify };
}

test("verification replays the selected schedule on fresh seeds", async (t) => {
    const { run, report, verify } = await acceptedSearch(t);
    // The module's seed set also fails on any reused tape, including
    // accidental reuse of training seeds under a new report label.
    const result = JSON.parse((await run(["./game.mjs", ...verify])).stdout);
    assert.equal(result.seed, report.seed);
    assert.ok(result.testSeed >= report.testSeed + report.control.matches);
    assert.equal(result.simulatedTraces, 0);
    assert.equal(result.fullMatches, 20);
    assert.deepEqual(result.selected, report.recommendation);
    assert.deepEqual(result.recommendation, result.selected);
    assert.ok(Object.values(result.gates).every(Boolean));
});

test("verification refuses rejected or inconsistent search reports", async (t) => {
    const { run, report, path, verify } = await acceptedSearch(t);
    const args = ["./game.mjs", ...verify];
    writeFileSync(path, "{");
    await assert.rejects(run(args), SyntaxError);
    for (const change of [
        { recommendation: null },
        { gates: undefined },
        { gates: { ...report.gates, timing: false } },
        { winners: [] },
        { candidates: [] },
        { fullWindow: false },
        { hz: 60 },
        { recommendation: { ...report.recommendation, hz: 60 } },
    ]) {
        writeFileSync(path, JSON.stringify({ ...report, ...change }));
        await assert.rejects(
            run(args),
            /accepted search report|ROLLBACK_SCHEDULE_INVALID/
        );
    }
});

test("verification returns 1 when fresh tapes cannot justify the schedule", async (t) => {
    const { cwd, run, report, verify } = await acceptedSearch(t);
    // The same game and rate can yield no button changes on a new workload.
    writeFileSync(
        join(cwd, "quiet.mjs"),
        experiment("state + a - b", "[0, 0]")
    );
    const result = JSON.parse(
        (await run(["./quiet.mjs", ...verify], 1)).stdout
    );
    assert.deepEqual(result.selected, report.recommendation);
    assert.equal(result.gates.reference, true);
    assert.equal(result.gates.sample, false);
    assert.equal(result.recommendation, null);
});

test("retest prior failures exactly once and keep the whole prior run out of verification", async (t) => {
    const { cwd, run } = workspace(t);
    const filename = "failures.json";
    const start = 0x90000000 + 100;
    const arm = { matches: 100, failures: [{ seed: start + 10 }] };
    const prior = {
        version: 1,
        hz: 120,
        game: "local game",
        testSeed: start,
        control: arm,
        finalist: arm,
    };
    writeFileSync(join(cwd, "game.mjs"), experiment("state + a - b"));
    writeFileSync(join(cwd, filename), JSON.stringify([prior, prior]));
    const args = [
        "./game.mjs",
        "--sessions=16",
        "--holdout=10",
        "--generations=1",
        "--seed=1",
        "--full-window",
        "--regressions",
        filename,
        "--json",
    ];
    const report = JSON.parse((await run(args)).stdout);
    assert.ok(report.recommendation);
    assert.deepEqual(report.regressions.seeds, [start + 10]);
    assert.equal(report.distinctSeeds, 17);
    assert.equal(report.fullMatches, 21);
    assert.equal(report.simulatedTraces, 119);
    assert.deepEqual(report.regressions.replay.failures, []);
    writeFileSync(join(cwd, "result.json"), JSON.stringify(report));
    const verify = [
        "./game.mjs",
        "--verify=result.json",
        "--holdout=10",
        "--json",
    ];
    for (const seed of [91, 120, 199])
        await assert.rejects(
            run([...verify, "--seed=" + seed]),
            /fresh verification seeds/
        );
    const checked = JSON.parse((await run([...verify, "--seed=200"])).stdout);
    assert.equal(checked.testSeed, start + 100);
    assert.equal(checked.fullMatches, 20);
    await run([...verify, "--regressions", filename], 2);
    for (const invalid of [
        [],
        { ...prior, hz: 60 },
        { ...prior, game: "unknown" },
        { ...prior, testSeed: 100 },
        { ...prior, control: { ...arm, failures: [{ seed: start - 1 }] } },
    ]) {
        writeFileSync(join(cwd, filename), JSON.stringify(invalid));
        await assert.rejects(run(args), /verification reports|out of range/);
    }
});
