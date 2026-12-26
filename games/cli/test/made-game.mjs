// What the tests ask of a game folder `oncyber new` wrote.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

/** Every file in the folder, as "src/game.js", sorted. */
export function filesOf(folder, at = folder) {
    return readdirSync(at)
        .flatMap((name) =>
            statSync(join(at, name)).isDirectory()
                ? filesOf(folder, join(at, name))
                : [relative(folder, join(at, name)).split("\\").join("/")]
        )
        .sort();
}

/** Plays test/gameplay.mjs one step, saves it as JSON, and goes on. */
export async function replayGameplay(folder) {
    const { action, default: step } = await import(
        pathToFileURL(join(folder, "test/gameplay.mjs")).href
    );
    const manifest = JSON.parse(
        readFileSync(join(folder, "game.json"), "utf8")
    );
    assert.ok(Object.hasOwn(manifest.runtime.input, action));
    const held = { [action]: 1 };
    const idle = step(undefined, { [action]: 0 }, 1 / 60);
    const first = step(undefined, held, 1 / 60);
    assert.notDeepEqual(first, idle);
    const saved = JSON.stringify(first);
    const next = step(first, held, 1 / 60);
    assert.deepEqual(step(JSON.parse(saved), held, 1 / 60), next);
    assert.notDeepEqual(next, JSON.parse(saved));
    return { idle, next };
}

/** The game talks to its interface, and only the interface to the page. */
export function checkInterface(folder) {
    const read = (file) => readFileSync(join(folder, "src", file), "utf8");
    const game = read("game.js");
    const ui = read("ui.js");
    assert.match(game, /import \{ createUi \} from "\.\/ui\.js"/);
    assert.doesNotMatch(game, /\bdocument\.|\bquerySelector\(/);
    assert.match(ui, /from "\.\/ui\.html\?raw"/);
    assert.match(ui, /from "\.\/ui\.css\?inline"/);
    assert.doesNotMatch(ui, /from "\.\/(?:game|rules|round|match|play)\.js"/);
}

/** Every check that needs no browser, as a publish runs them. */
export async function staticProblems(repo, folder, id) {
    const from = (file) => import(join(repo, "scripts/games", file));
    const { readGameFiles, staticFindings } = await from("process.mjs");
    const { contractFindings } = await from("contract-check.mjs");
    const { checkListing } = await from("listing.mjs");
    const manifest = JSON.parse(
        readFileSync(join(folder, "game.json"), "utf8")
    );
    return [
        ...(await staticFindings({ manifest, files: readGameFiles(folder) })),
        ...contractFindings({
            root: repo,
            id,
            manifest,
            source: folder,
            listed: true,
        }).findings,
        ...checkListing(manifest).findings,
    ];
}
