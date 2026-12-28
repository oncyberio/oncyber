// The starter `oncyber new` writes is a complete contract game: nothing in
// it still names the template, and it passes every check that needs no
// browser as it is created.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createStarter, packageSpec, starterProblem } from "../lib/starter.mjs";
import {
    checkInterface,
    filesOf,
    replayGameplay,
    staticProblems,
} from "./made-game.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const dir = mkdtempSync(join(tmpdir(), "oncyber-starter-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const target = join(dir, "sky-run");
const made = createStarter({ target, id: "sky-run", name: "Sky Run" });
const read = (file) => readFileSync(join(target, file), "utf8");
const TEXT = /\.(m?js|json|html|css|md)$/;

/** `lookOf` and what the check says of a game that wears the rooftop's. */
const interfaceCheck = () =>
    import(join(repo, "scripts/games/interface-check.mjs"));

test("the starter has every file a game is held to, and none of the template's leftovers", () => {
    for (const file of [
        "BRIEF.md",
        "README.md",
        ".gitignore",
        "game.json",
        "bot.json",
        "scenario.json",
        "index.html",
        "package.json",
        "vite.config.js",
        "src/game.js",
        "src/host.js",
        "src/leaving.js",
        "src/renderer.js",
        "src/rules.js",
        "src/sound.js",
        "src/type.css",
        "src/world.js",
        "test/gameplay.mjs",
        "test/rules.test.js",
        "public/licenses/three-MIT.txt",
    ])
        assert.ok(existsSync(join(target, file)), file);
    assert.deepEqual(made.files, filesOf(target));
    for (const file of ["package-lock.json", "node_modules", ".check", "dist"])
        assert.ok(!existsSync(join(target, file)), file);
    for (const file of made.files.filter((file) => TEXT.test(file)))
        assert.doesNotMatch(
            read(file),
            /empty-space|Empty Space|%[A-Z]+%/,
            file
        );
});

test("the starter is named as asked, and speaks as itself", () => {
    assert.match(read("src/game.js"), /createPoseSender\(/);
    assert.match(read("README.md"), /oncyber docs multiplayer/);
    assert.match(read("README.md"), /oncyber docs rounds/);
    const manifest = JSON.parse(read("game.json"));
    assert.equal(manifest.name, "Sky Run");
    // The site sets a published game's rooms itself.
    assert.deepEqual(manifest.page, { crowdLabel: "in the space" });
    const pkg = JSON.parse(read("package.json"));
    assert.equal(pkg.name, "sky-run");
    // Its id, and the site its commands talk to: oncyber.io.
    assert.deepEqual(pkg.oncyber, { id: "sky-run", site: "oncyber" });
    assert.equal(pkg.scripts.build, "vite build");
    assert.equal(pkg.scripts.test, "node --test test/*.test.js");
    assert.match(pkg.devDependencies.oncyber, /^file:/);
    assert.ok(pkg.dependencies.three);
    assert.match(read("src/host.js"), /game: "sky-run"/);
    assert.match(read("index.html"), /<title>Sky Run — Oncyber<\/title>/);
    assert.match(
        read("BRIEF.md"),
        /^# Brief: Sky Run\n\n> \*\*Starter brief\.\*\*/
    );
    assert.match(read("README.md"), /^# Sky Run\n/);
    checkInterface(target);
});

test("it is one empty place for everyone: walking, no rounds, nothing drawn over it", async () => {
    const manifest = JSON.parse(read("game.json"));
    assert.equal(manifest.format, "world");
    assert.ok(manifest.party.shared);
    assert.equal(manifest.locomotion, "lobby");
    assert.ok(!("results" in manifest) && !("saved" in manifest));
    assert.deepEqual(manifest.runtime.assets, []);
    // No look to wear by mistake: a game gets its own (UI_STARTER).
    const { lookOf, starterReport } = await interfaceCheck();
    const rooftop = join(repo, "games/cli/starter/experience");
    assert.deepEqual(
        starterReport(lookOf(rooftop), lookOf(target), "the page").warnings,
        []
    );
    assert.match(read("src/ui.html"), /<div class="hud" id="hud"><\/div>/);
});

test("the config is a few lines, and game.json is the template's own text", () => {
    const config = read("vite.config.js");
    assert.match(config, /from "oncyber\/vite"/);
    assert.ok(config.split("\n").length < 10);
    // Written over, a list like "sizes" would take a line for each number,
    // and the rounds patch (docs/games/rounds.md) would not fit.
    assert.equal(
        read("game.json"),
        readFileSync(join(repo, "games/empty-space/game.json"), "utf8")
            .split("empty-space")
            .join("sky-run")
            .split("Empty Space")
            .join("Sky Run")
    );
});

test("as created, the starter passes the brief, party, bot and contract checks", async () => {
    const { briefWarnings } = await import(
        join(repo, "scripts/games/process.mjs")
    );
    assert.deepEqual(await staticProblems(repo, target, "sky-run"), []);
    // It passes, and is told to write its own brief: the check knows the
    // starter's by the note `oncyber new` puts on top of it.
    assert.deepEqual(
        briefWarnings(read("BRIEF.md")).map((warning) => warning.code),
        ["BRIEF_STARTER"]
    );
});

test("the starter's own tests pass where it was created", () => {
    const run = spawnSync(process.execPath, ["--test", "test/rules.test.js"], {
        cwd: target,
        encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
});

test("walking off the floor is not possible, across a save too", async () => {
    const { idle, next } = await replayGameplay(target);
    assert.ok(next.z < idle.z, "a step towards the edge is a step");
    const { default: step } = await import(join(target, "test/gameplay.mjs"));
    let at = next;
    for (let i = 0; i < 600; i++) at = step(at, { up: 1 }, 1 / 60);
    const { EDGE } = await import(join(target, "src/rules.js"));
    assert.ok(at.z > -EDGE && at.z < 1 - EDGE, `${at.z}`);
});

test("an id or a name that would not survive is refused, and nothing is overwritten", () => {
    assert.match(starterProblem({ id: "Sky", name: "x" }), /lowercase/);
    assert.match(starterProblem({ id: "ab", name: "x" }), /3 to 32/);
    assert.match(
        starterProblem({ id: "9lives", name: "x" }),
        /starting with a letter/
    );
    assert.match(
        starterProblem({ id: "sky-run", name: 'Sky "Run"' }),
        /plain text/
    );
    assert.match(starterProblem({ id: "sky-run", name: "<b>" }), /plain text/);
    assert.equal(
        starterProblem({ id: "sky-run", name: "Sky Run 2: Night" }),
        null
    );
    // The site's own rules for an id, said at creation.
    assert.match(
        starterProblem({ id: "sky--run", name: "x" }),
        /single dashes/
    );
    assert.match(
        starterProblem({ id: "sky-run-", name: "x" }),
        /single dashes/
    );
    assert.match(starterProblem({ id: "sky-party", name: "x" }), /-party/);
    assert.throws(
        () => createStarter({ target, id: "sky-run" }),
        /already exists/
    );
    assert.throws(
        () => createStarter({ target: join(dir, "Bad"), id: "Bad" }),
        /lowercase/
    );
    assert.ok(!existsSync(join(dir, "Bad")));
});

test("installed from npm, a new game names this package by its version", () => {
    // Never by a folder: npx's cache, or node_modules here, is gone on
    // another machine, in CI or after a clone.
    assert.equal(
        packageSpec("/tmp/anywhere/game", { packed: true, version: "0.2.0" }),
        "^0.2.0"
    );
});

test("from a checkout, a new game names this package by where it is", () => {
    assert.match(
        packageSpec(join(repo, "games/some-game")),
        /^file:\.\.\/cli$/
    );
    assert.match(
        packageSpec("/somewhere/far/away/from/here/game"),
        /^file:\/.*games\/cli$/
    );
});

test("--experience writes a furnished place: a rooftop with a look of its own", async () => {
    const place = join(dir, "sun-deck");
    const made = createStarter({
        target: place,
        id: "sun-deck",
        name: "Sun Deck",
        experience: true,
    });
    const at = (file) => join(place, file);
    const read = (file) => readFileSync(at(file), "utf8");
    for (const file of [
        "BRIEF.md",
        "README.md",
        ".gitignore",
        "game.json",
        "bot.json",
        "scenario.json",
        "index.html",
        "src/game.js",
        // The template's own, under a place's files.
        "src/host.js",
        "src/leaving.js",
        "src/renderer.js",
        "src/rules.js",
        "src/type.css",
        "src/world.js",
        "test/gameplay.mjs",
        "test/rules.test.js",
        "public/models/sculpture.glb",
        "public/licenses/Cinzel-OFL-1.1.txt",
        "public/licenses/three-MIT.txt",
    ])
        assert.ok(existsSync(at(file)), file);
    assert.deepEqual(made.files, filesOf(place));
    for (const file of made.files.filter((file) => TEXT.test(file)))
        assert.doesNotMatch(
            read(file),
            /empty-space|Empty Space|Rooftop|%[A-Z]+%|round\.js|match\.js/,
            file
        );
    const manifest = JSON.parse(read("game.json"));
    checkInterface(place);
    assert.match(read("src/ui.html"), /data-hud="title-card"/);
    assert.equal(manifest.name, "Sun Deck");
    assert.equal(manifest.format, "world");
    assert.deepEqual(manifest.runtime.input.camera.keyboard, ["KeyQ"]);
    assert.equal(manifest.runtime.input.camera.gamepad, "right-stick-press");
    assert.equal(manifest.locomotion, "lobby");
    assert.deepEqual(manifest.runtime.input.jump.keyboard, ["Space"]);
    assert.ok(manifest.party.shared);
    assert.ok(!("results" in manifest) && !("saved" in manifest));
    assert.ok(manifest.runtime.assets.includes("models/sculpture.glb"));
    const pkg = JSON.parse(read("package.json"));
    assert.deepEqual(pkg.oncyber, { id: "sun-deck", site: "oncyber" });
    assert.deepEqual(await staticProblems(repo, place, "sun-deck"), []);
    const tests = spawnSync(process.execPath, ["--test"], {
        cwd: place,
        encoding: "utf8",
    });
    assert.equal(tests.status, 0, tests.stdout + tests.stderr);
    const { idle, next } = await replayGameplay(place);
    assert.ok(next.x > idle.x && next.z < idle.z);
    assert.ok(Math.abs(Math.hypot(next.x, next.z) - 1.4) < 1e-10);
    assert.match(read("README.md"), /--experience/);
    assert.match(read("README.md"), /oncyber docs multiplayer/);
    assert.match(read("src/game.js"), /createPoseSender\(/);
    assert.match(read("BRIEF.md"), /\*\*Starter brief\.\*\*/);
    // It wears the rooftop's look, and is told so.
    const { lookOf, starterReport } = await interfaceCheck();
    const { marks, warnings } = starterReport(
        lookOf(join(repo, "games/cli/starter/experience")),
        lookOf(place),
        "`npx oncyber docs interface`"
    );
    assert.deepEqual(marks, ["palette", "typeface"]);
    assert.deepEqual(
        warnings.map((warning) => warning.code),
        ["UI_STARTER"]
    );
});
