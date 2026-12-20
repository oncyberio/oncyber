import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE } from "../lib/paths.mjs";

const repo = join(PACKAGE, "../..");
const version = JSON.parse(
    readFileSync(join(PACKAGE, "package.json"), "utf8")
).version;

// The docs name the version an agent needs: the one this package is, so a
// feature the docs use is never behind a version they say is enough.
test("every page that names the version it needs names this one", () => {
    for (const file of [
        "games/llms.txt",
        "games/cli/README.md",
        "frontend/content/docs/three-experiences.md",
        "frontend/content/docs/build-a-game.md",
    ]) {
        const text = readFileSync(join(repo, file), "utf8");
        for (const [, named] of text.matchAll(
            /oncyber (\d+\.\d+\.\d+) or newer/g
        ))
            assert.equal(named, version, `${file} names oncyber ${named}`);
    }
});
