#!/usr/bin/env node
// Make rooms, items and skins in the cloud. See README.md.
//
//   node cli.mjs photo --prompt "a small brick courtyard at dusk" --out out/courtyard
//   node cli.mjs photo --image picture.png --out out/thing [--background]
//   node cli.mjs photo --maps out/thing --out out/thing     (rebuild, no model calls)
//   node cli.mjs kit examples/bunker.json [--out out/bunker] [--offline]
//   node cli.mjs material save out/bunker/maps --name "Bunker concrete"
//   node cli.mjs ktx2 out/bunker/room.glb                   (writes room.ktx2.glb)
//   node cli.mjs preview out/bunker/room.glb [--around]     (views from inside)
import { parseArgs } from "node:util";
import { compress } from "./src/commands.mjs";
import { GenerationProblem } from "./src/fal.mjs";
import { runKit } from "./src/kit.mjs";
import { listMaterials, saveMaterial } from "./src/library.mjs";
import { MODELS } from "./src/models.mjs";
import { photoToGlb } from "./src/photo.mjs";
import { preview } from "./src/preview.mjs";

const USAGE = `usage:
  photo  (--prompt <text> | --image <file or url> | --maps <dir>) --out <dir>
         [--name asset] [--background] [--fov <deg>] [--pbr] [--keep 0.25]
         [--resolution 1K|2K|4K] [--no-level] [--ktx2]
  kit    <spec.json> [--out <dir>] [--offline] [--seed 1] [--ktx2]
  material save <maps dir> --name <name> [--what <the material in words>]
         [--metalness 0..1] [--texels 256] [--tags a,b]
  material list
  ktx2   <file.glb> [--size 2048]
  preview <file.glb> [--around | --object] [--out sheet.jpg]
  photo and kit take --preview too: a sheet of views beside the GLB
  kit and material take --library <dir> (or ASSETS_LIBRARY): where kept
  materials live; a spec uses one with "material": "library:<slug>"`;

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
        pbr: { type: "boolean" },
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
        library: { type: "string" },
        what: { type: "string" },
        metalness: { type: "string" },
        texels: { type: "string" },
        tags: { type: "string" },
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
                pbr: values.pbr,
                keep: values.keep ? Number(values.keep) : undefined,
                resolution: values.resolution,
                level: !values["no-level"],
            },
            log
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
            library: values.library,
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
                    report.room.glb.replace(/\.glb$/, ".views.jpg")
                )
            ).out;
        else if (values.preview)
            report.preview = (
                await preview(
                    report.kit,
                    report.kit.replace(/\.glb$/, ".views.jpg"),
                    { mode: "object" }
                )
            ).out;
        console.log(JSON.stringify(report, null, 2));
    } else if (command === "material") {
        const dir = positionals[2];
        if (target === "list") {
            for (const m of await listMaterials(values.library))
                console.log(`${m.slug}\t${m.description || m.name}`);
        } else if (target === "save") {
            if (!dir || !values.name)
                throw new Error(
                    "material save <maps dir> --name <name> [--what <words>]"
                );
            console.log(
                JSON.stringify(
                    await saveMaterial({
                        maps: dir,
                        name: values.name,
                        description: values.what,
                        metalness: values.metalness
                            ? Number(values.metalness)
                            : 0,
                        texelsPerMeter: values.texels
                            ? Number(values.texels)
                            : 256,
                        tags: values.tags
                            ? values.tags.split(",").map((t) => t.trim())
                            : [],
                        models: MODELS,
                        library: values.library,
                    }),
                    null,
                    2
                )
            );
        } else throw new Error("material list | material save <maps dir>");
    } else if (command === "ktx2") {
        if (!target) throw new Error("give a .glb");
        console.log(
            await compress(target, {
                size: values.size ? Number(values.size) : 2048,
            })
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
            ).out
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
            : error.stack || error
    );
    process.exitCode = 1;
});
