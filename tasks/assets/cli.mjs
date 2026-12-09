#!/usr/bin/env node
// Make rooms, items and skins in the cloud. See README.md.
//
//   node cli.mjs photo --prompt "a small brick courtyard at dusk" --out out/courtyard
//   node cli.mjs photo --image picture.png --out out/thing [--background]
//   node cli.mjs photo --maps out/thing --out out/thing     (rebuild, no model calls)
//   node cli.mjs kit examples/bunker.json [--out out/bunker] [--offline]
//   node cli.mjs ktx2 out/bunker/room.glb                   (writes room.ktx2.glb)
//   node cli.mjs preview out/bunker/room.glb [--around]     (views from inside)
import { parseArgs } from "node:util";
import { compress } from "./src/commands.mjs";
import { GenerationProblem } from "./src/fal.mjs";
import { runKit } from "./src/kit.mjs";
import { photoToGlb } from "./src/photo.mjs";
import { preview } from "./src/preview.mjs";

const USAGE = `usage:
  photo  (--prompt <text> | --image <file or url> | --maps <dir>) --out <dir>
         [--name asset] [--background] [--fov <deg>] [--lit] [--keep 0.25]
         [--resolution 1K|2K|4K] [--no-level] [--ktx2]
  kit    <spec.json> [--out <dir>] [--offline] [--seed 1] [--ktx2]
  ktx2   <file.glb> [--size 2048]
  preview <file.glb> [--around | --object] [--out sheet.jpg]
  photo and kit take --preview too: a sheet of views beside the GLB`;

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        prompt: { type: "string" },
        image: { type: "string" },
        maps: { type: "string" },
        out: { type: "string" },
        name: { type: "string" },
        background: { type: "boolean" },
        fov: { type: "string" },
        lit: { type: "boolean" },
        keep: { type: "string" },
        resolution: { type: "string" },
        "no-level": { type: "boolean" },
        offline: { type: "boolean" },
        seed: { type: "string" },
        size: { type: "string" },
        ktx2: { type: "boolean" },
        preview: { type: "boolean" },
        around: { type: "boolean" },
        object: { type: "boolean" },
        help: { type: "boolean", short: "h" },
    },
});

const log = (line) => console.error(`  ${line}`);
const [command, target] = positionals;

async function main() {
    if (values.help || !command) return console.log(USAGE);
    if (command === "photo") {
        if (!values.out) throw new Error("--out <dir> is needed");
        const report = await photoToGlb(
            {
                prompt: values.prompt,
                image: values.image,
                maps: values.maps,
                out: values.out,
                name: values.name,
                background: values.background,
                fov: values.fov ? Number(values.fov) : undefined,
                lit: values.lit,
                keep: values.keep ? Number(values.keep) : undefined,
                resolution: values.resolution,
                level: !values["no-level"],
            },
            log,
        );
        if (values.ktx2)
            report.ktx2 = await compress(report.glb, { size: 2048 });
        console.log(JSON.stringify(report, null, 2));
    } else if (command === "kit") {
        if (!target) throw new Error("give the kit's spec file");
        const report = await runKit(target, {
            out: values.out,
            generate: !values.offline,
            seed: values.seed ? Number(values.seed) : 1,
            resolution: values.resolution,
            log,
        });
        if (values.ktx2) {
            report.kitKtx2 = await compress(report.kit);
            if (report.room) report.room.ktx2 = await compress(report.room.glb);
        }
        if (values.preview && report.room)
            report.room.preview = (
                await preview(
                    report.room.glb,
                    report.room.glb.replace(/\.glb$/, ".views.jpg"),
                )
            ).out;
        else if (values.preview)
            report.preview = (
                await preview(
                    report.kit,
                    report.kit.replace(/\.glb$/, ".views.jpg"),
                    { mode: "object" },
                )
            ).out;
        console.log(JSON.stringify(report, null, 2));
    } else if (command === "ktx2") {
        if (!target) throw new Error("give a .glb");
        console.log(
            await compress(target, {
                size: values.size ? Number(values.size) : 2048,
            }),
        );
    } else if (command === "preview") {
        if (!target) throw new Error("give a .glb");
        const out = values.out ?? target.replace(/\.glb$/, ".views.jpg");
        console.log(
            (
                await preview(target, out, {
                    mode: values.object
                        ? "object"
                        : values.around
                          ? "around"
                          : "inside",
                })
            ).out,
        );
    } else {
        console.log(USAGE);
        process.exitCode = 1;
    }
}

main().catch((error) => {
    console.error(
        error instanceof GenerationProblem
            ? error.message
            : error.stack || error,
    );
    process.exitCode = 1;
});
