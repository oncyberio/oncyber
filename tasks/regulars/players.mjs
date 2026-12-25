#!/usr/bin/env node
// Builds the player avatars: Regulars after the great ones of the court.
//
//   node tasks/regulars/players.mjs [zenith] [--out <folder>]
//
// In other colours, any of them on its own:
//
//   node tasks/regulars/players.mjs zenith --as zenith-blue \
//       --shirt 1d4ed8 --trim ffffff --mark ffffff --pants 101a33
//
// They belong to the Regulars: the same bones (taken from Summer's file), one
// sheet and one rule for colour. The rest is worked out from numbers:
//
//   PLAYERS   how tall each of them is and how long its arms are, in metres,
//             the same as in our basketball game
//   players/  body, outfit, a head for each of them, and the light
//
// Beside the avatars it writes clothes.png, with which a page can change the
// colours of the clothes while it runs: see players/dye.mjs.
//
// Nothing is modelled by hand: change a number, run it again.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bake } from "./players/bake.mjs";
import { bodyOf, buildShins, buildSkin } from "./players/body.mjs";
import { CLOTHES_BOX } from "./players/dye.mjs";
import {
    Mesh,
    UNIT,
    buildPng,
    buildVrm,
    readRegular,
    skeletonOf,
} from "./players/figure.mjs";
import {
    WEAR,
    buildCuff,
    buildJersey,
    buildShoes,
    buildTrousers,
    cutJersey,
    paintBand,
    paintJersey,
    paintTrousers,
} from "./players/outfit.mjs";
import { refit } from "./players/refit.mjs";
import * as alien from "./players/alien.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const option = (name, fallback) => {
    const at = args.indexOf(name);
    return at < 0 ? fallback : args.splice(at, 2)[1];
};
const models = path.join(here, "../../frontend/public/models/regulars");
const outFolder = path.resolve(option("--out", models));
/** Another name for the file, and other colours for the clothes. */
const as = option("--as", null);
const colours = Object.fromEntries(
    ["shirt", "trim", "mark", "pants"]
        .map((name) => [name, option("--" + name, null)])
        .filter(([, colour]) => colour)
);

/** The build the body and the clothes are drawn for. */
const TALL = {
    hips: 1.08,
    shoulder: 1.6,
    half: 0.1575,
    arm: 0.74,
    reach: 1.125,
    top: 2.12,
};
const PLAYERS = {
    zenith: { ...alien, build: TALL },
};

const regular = readRegular(path.join(models, "summer.vrm"));

function make({ look, build, slim, buildHead, buildTail, colourOf, neckOf }) {
    const started = Date.now();
    const skeleton = skeletonOf(regular, TALL);
    const own = skeletonOf(regular, build);
    const mesh = new Mesh();
    const count = {};
    const step = (name, f) => {
        const before = mesh.tris.length;
        const result = f();
        count[name] = mesh.tris.length - before;
        return result;
    };
    // The top of the head, as far above its joint as on the player.
    const top = skeleton.at("head")[1] + build.top / UNIT - own.at("head")[1];
    const neck = neckOf?.(top);
    const body = bodyOf(skeleton, neck);
    const paintHead = step("head", () => buildHead(mesh, { top }));
    const cut = cutJersey(body);
    const paintSkin = step("skin", () =>
        buildSkin(mesh, skeleton, {
            body,
            colour: colourOf(top),
            covered: cut.covers,
            ends: neck?.ends,
        })
    );
    step("jersey", () => buildJersey(mesh, skeleton, cut));
    step("trousers", () => buildTrousers(mesh));
    step("shins", () => buildShins(mesh, skeleton));
    const paintShoes = step("shoes", () => buildShoes(mesh, skeleton));
    step("cuff", () => buildCuff(mesh, skeleton));
    if (buildTail) step("tail", () => buildTail(mesh));

    const { sheet, pixels, clothes } = bake(mesh, {
        dyes: { ...WEAR, ...look.dyes, ...colours },
        painters: {
            head: paintHead,
            trunk: paintSkin,
            jersey: paintJersey,
            band: paintBand,
            trousers: paintTrousers,
            shoes: paintShoes,
        },
    });
    if (build !== TALL) refit(mesh, skeleton, own, slim);
    const { file, min, max } = buildVrm({
        regular,
        skeleton: own,
        mesh,
        sheet,
        pixels,
        name: look.name,
        eyes: build.top / UNIT - look.eyes,
        recipe: { player: look.id, build },
    });
    fs.writeFileSync(path.join(outFolder, `${as ?? look.id}.vrm`), file);
    fs.writeFileSync(
        path.join(outFolder, "clothes.png"),
        buildPng(clothes, CLOTHES_BOX.width, CLOTHES_BOX.height)
    );
    const metres = (x) => (x * UNIT).toFixed(3) + " m";
    console.log(
        `${look.name}: ${mesh.p.length} vertices, ${mesh.tris.length} triangles, ` +
            `${Math.round(file.length / 1024)} KB, ${(
                (Date.now() - started) /
                1000
            ).toFixed(1)} s
  ${Object.entries(count)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")}
  height ${metres(
      max[1] - Math.min(0, min[1])
  )}, fingertip to fingertip ${metres(max[0] - min[0])}
  hips ${metres(own.at("hips")[1])}, shoulders ${metres(
                own.at("leftUpperArm")[1]
            )}, shoulder to wrist ${metres(own.reach.arm)}`
    );
}

const wanted = args.length ? args : Object.keys(PLAYERS);
for (const id of wanted) make(PLAYERS[id]);
