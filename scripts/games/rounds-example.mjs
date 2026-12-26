#!/usr/bin/env node
// The rounds example (docs/games/rounds.md) as a whole game, to work on.
//
//   node scripts/games/rounds-example.mjs open games/rounds   # the starter with the rounds in it
//   node scripts/games/rounds-example.mjs save games/rounds   # write the example from that folder
//
// docs/games/examples/rounds holds what a game with rounds adds to the
// starter (src/, test/) and what it changes in the starter's own files
// (starter.patch). The patch is cut from the starter's lines, so when those
// change: open the example, put right what no longer fits, try it, save it.
import { execFileSync, spawnSync } from "node:child_process";
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { STARTER_ID } from "./layout.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const STARTER = join(repo, "games", STARTER_ID);
export const EXAMPLE = join(repo, "docs/games/examples/rounds");
const PATCH = "starter.patch";
/** Installed and generated files. */
const MADE = new Set([
    "node_modules",
    "dist",
    ".check",
    ".oncyber",
    ".device.log",
    "build.json",
]);
/** A game writes its own of these, or gets them from `oncyber new`. */
const OWN = new Set([
    "BRIEF.md",
    "README.md",
    "package.json",
    "package-lock.json",
    "vite.config.js",
]);
const HEADER = `What a game with rounds changes in the empty starter's own files
(docs/games/rounds.md). From the game's folder:

    git apply node_modules/oncyber/sdk/docs/games/examples/rounds/${PATCH}

`;

const filesOf = (folder) =>
    existsSync(folder)
        ? readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
              if (MADE.has(entry.name)) return [];
              const path = join(folder, entry.name);
              return entry.isDirectory()
                  ? filesOf(path).map((file) => join(entry.name, file))
                  : [entry.name];
          })
        : [];
const copy = (from, to) => {
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to);
};

/**
 * Write the starter into `folder` with the example added to it. Returns the
 * files where a change no longer fits: git leaves what it could not place
 * beside each one, in `<file>.rej`.
 */
export function openExample(folder, example = EXAMPLE) {
    if (filesOf(folder).length) throw new Error(`${folder} is not empty`);
    for (const file of filesOf(STARTER))
        copy(join(STARTER, file), join(folder, file));
    for (const part of ["src", "test"])
        cpSync(join(example, part), join(folder, part), { recursive: true });
    spawnSync("git", ["apply", "--reject", join(example, PATCH)], {
        cwd: folder,
        stdio: "ignore",
    });
    return filesOf(folder)
        .filter((file) => file.endsWith(".rej"))
        .map((file) => file.slice(0, -".rej".length));
}

/** Write the example from `folder`: its new files, and the patch. */
export function saveExample(folder, example = EXAMPLE) {
    const files = filesOf(folder);
    const refused = files.filter((file) => file.endsWith(".rej"));
    if (refused.length)
        throw new Error(
            `put these in by hand and delete them first: ${refused.join(", ")}`
        );
    const starter = new Set(filesOf(STARTER));
    for (const part of ["src", "test"])
        rmSync(join(example, part), { recursive: true, force: true });
    const work = mkdtempSync(join(tmpdir(), "oncyber-rounds-patch-"));
    try {
        for (const file of files) {
            if (OWN.has(file)) continue;
            if (starter.has(file)) {
                copy(join(STARTER, file), join(work, "a", file));
                copy(join(folder, file), join(work, "b", file));
            } else if (/^(src|test)[/\\]/.test(file))
                copy(join(folder, file), join(example, file));
        }
        // Without git's own header lines: with them `git apply` skips every
        // file, silently, in a game that sits inside a larger repository.
        const { stdout } = spawnSync(
            "git",
            ["diff", "--no-index", "--no-prefix", "--no-color", "a", "b"],
            { cwd: work, encoding: "utf8" }
        );
        const lines = stdout
            .split("\n")
            .filter((line) => !/^(diff --git|index) /.test(line));
        writeFileSync(join(example, PATCH), HEADER + lines.join("\n"));
    } finally {
        rmSync(work, { recursive: true, force: true });
    }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
    const [what, folder] = process.argv.slice(2);
    if (!["open", "save"].includes(what) || !folder) {
        console.error(
            "usage: node scripts/games/rounds-example.mjs <open|save> <folder>"
        );
        process.exit(1);
    }
    const target = resolve(folder);
    const shown = relative(process.cwd(), target) || ".";
    if (what === "open") {
        const refused = openExample(target);
        console.log(
            refused.length
                ? `${shown}: some changes no longer fit. Put in by hand what is in ${refused
                      .map((file) => `${file}.rej`)
                      .join(", ")}, and delete those files.`
                : `${shown}: the starter with the rounds in it. Every change fits.`
        );
    } else {
        saveExample(target);
        execFileSync("git", ["status", "--short", EXAMPLE], {
            cwd: repo,
            stdio: "inherit",
        });
    }
}
