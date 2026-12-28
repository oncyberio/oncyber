// docs/games/rounds.md adds rounds to a game just made: files to copy and a
// patch of the starter's own lines. Its commands are run here as written, so
// a change to the starter that the patch no longer fits shows up here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
    openExample,
    saveExample,
} from "../../../scripts/games/rounds-example.mjs";
import { createStarter } from "../lib/starter.mjs";
import {
    checkInterface,
    filesOf,
    replayGameplay,
    staticProblems,
} from "./made-game.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const dir = mkdtempSync(join(tmpdir(), "oncyber-rounds-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const target = join(dir, "sky-tag");
const read = (file) => readFileSync(join(target, file), "utf8");

before(() => {
    createStarter({ target, id: "sky-tag", name: "Sky Tag" });
    // Where the package keeps its docs in an installed game.
    mkdirSync(join(target, "node_modules/oncyber"), { recursive: true });
    symlinkSync(repo, join(target, "node_modules/oncyber/sdk"));
    const page = readFileSync(join(repo, "docs/games/rounds.md"), "utf8");
    const commands = page
        .match(/```sh\n([^]*?)```/)[1]
        .split("\n")
        .filter((line) => !line.startsWith("npm test"));
    assert.equal(commands.filter((line) => /^git apply/.test(line)).length, 1);
    const run = spawnSync("sh", ["-e", "-c", commands.join("\n")], {
        cwd: target,
        encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    rmSync(join(target, "node_modules"), { recursive: true });
});

test("the page's commands make a game with rounds of the starter", () => {
    const files = filesOf(target);
    for (const file of [
        "src/round.js",
        "src/match.js",
        "src/play.js",
        "test/round.test.js",
        "test/match.test.js",
    ])
        assert.ok(files.includes(file), file);
    const manifest = JSON.parse(read("game.json"));
    assert.equal(manifest.name, "Sky Tag");
    assert.equal(manifest.format, "match");
    assert.ok(!("shared" in manifest.party));
    assert.ok(manifest.results.match);
    assert.deepEqual(Object.keys(manifest.saved), ["best"]);
    checkInterface(target);
});

test("it passes every check that needs no browser", async () => {
    assert.deepEqual(await staticProblems(repo, target, "sky-tag"), []);
});

test("its tests pass, and a step onto the lit tile scores once", async () => {
    const run = spawnSync(process.execPath, ["--test"], {
        cwd: target,
        encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const { idle, next } = await replayGameplay(target);
    assert.equal(idle.round.scores.self, 0);
    assert.equal(next.round.scores.self, 1);
});

test("opened to work on and saved again, it is the same example", () => {
    const [work, saved, again] = ["work", "saved", "again"].map((name) =>
        join(dir, name)
    );
    assert.deepEqual(openExample(work), []);
    saveExample(work, saved);
    assert.deepEqual(openExample(again, saved), []);
    const contents = (folder) =>
        filesOf(folder).map((file) => [
            file,
            readFileSync(join(folder, file), "utf8"),
        ]);
    assert.deepEqual(contents(again), contents(work));
});
