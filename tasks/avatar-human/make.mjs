// Makes things from the data build_person.py wrote.
//
//   node make.mjs vrm [name]              avatar files into out/vrm/
//   node make.mjs frames <name> [motion]  the bare body in motion, for a
//                                         cloth simulator, into out/frames/
//
// People are listed in people.json (PEOPLE=<file> for another list).
// For vrm: PICTURES=1 also saves each person's baked pictures, PLAIN=1
// keeps to plain floats (larger, for loaders without mesh quantization),
// LIGHT sets the skin triangles of the light file written beside each
// (7000; 0 for none).
// For frames: motions are "settle" and "walk"; RATE (frames a second,
// 300) and SECONDS set the length.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const need = createRequire(import.meta.url);
const { build } = need("esbuild");
const [mode, ...rest] = process.argv.slice(2);
const entry = { vrm: "main", frames: "frames" }[mode];
if (!entry || (mode === "frames" && !rest[0])) {
    console.error(
        "usage: node make.mjs vrm [name] | frames <name> [settle|walk]"
    );
    process.exit(1);
}
if (!fs.existsSync(path.join(HERE, "data/meta.json"))) {
    console.error("No data/ here yet: build it first (see README.md).");
    process.exit(1);
}
fs.mkdirSync(path.join(HERE, "out"), { recursive: true });
const script = path.join(HERE, `out/make-${entry}.mjs`);
await build({
    entryPoints: [path.join(HERE, `make/${entry}.ts`)],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: script,
    target: "node22",
    logLevel: "error",
    external: ["sharp"],
});
const run = spawnSync(
    process.execPath,
    [
        script,
        path.join(HERE, "data"),
        process.env.PEOPLE ?? path.join(HERE, "people.json"),
        path.join(HERE, "out", mode),
        ...(mode === "vrm" ? [rest[0] ?? ""] : rest),
    ],
    { stdio: "inherit", cwd: HERE }
);
process.exit(run.status ?? 1);
