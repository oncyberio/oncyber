#!/usr/bin/env node
// Builds the player avatars: Regulars after the great ones of the court.
//
//   node tasks/regulars/players.mjs [zenith] [reed] [onyx] [rex] [bramble] \
//       [--out <folder>]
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
import { bodyOf, buildSkin } from "./players/body.mjs";
import { CLOTHES, CLOTHES_BOX } from "./players/dye.mjs";
import {
    Mesh,
    UNIT,
    buildPng,
    buildVrm,
    readPng,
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
import { buildNumber } from "./players/number.mjs";
import { refit } from "./players/refit.mjs";
import { buildShins, buildSleeve, paintSmall } from "./players/sleeves.mjs";
import * as alien from "./players/alien.mjs";
import { bramble } from "./players/bramble.mjs";
import { onyx } from "./players/onyx.mjs";
import { person } from "./players/person.mjs";
import { reed } from "./players/reed.mjs";
import { rex } from "./players/rex.mjs";
import { snake } from "./players/snake.mjs";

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
    zenith: { recipe: () => alien, build: TALL },
    reed: {
        recipe: () => snake(reed),
        build: {
            hips: 1,
            shoulder: 1.48,
            half: 0.15,
            arm: 0.67,
            reach: 1.0323,
            top: 1.9703,
        },
        slim: 0.95,
    },
    onyx: {
        recipe: () => snake(onyx),
        build: {
            hips: 0.955,
            shoulder: 1.395,
            half: 0.159,
            arm: 0.645,
            reach: 0.965,
            top: 1.85,
        },
        slim: 0.97,
    },
    rex: {
        recipe: () => person(rex),
        build: {
            hips: 0.975,
            shoulder: 1.445,
            half: 0.186,
            arm: 0.628,
            reach: 0.975,
            top: 1.92,
        },
        slim: 1.12,
        hips: 1,
        legs: 1.19,
    },
    bramble: {
        recipe: () => person(bramble),
        build: {
            hips: 0.925,
            shoulder: 1.37,
            half: 0.171,
            arm: 0.624,
            reach: 0.96,
            top: 1.83,
        },
        slim: 1.08,
        hips: 1.02,
        legs: 1.17,
    },
};

const regular = readRegular(path.join(models, "summer.vrm"));

/**
 * Their clothes are the same, so one picture of the light on them is enough
 * for all: the first player's.
 */
const [FIRST] = Object.keys(PLAYERS);
function lightOfClothes() {
    const file = [outFolder, models]
        .map((folder) => path.join(folder, "clothes.png"))
        .find((file) => fs.existsSync(file));
    return readPng(fs.readFileSync(file));
}

function make({ recipe, build, ...shape }) {
    const started = Date.now();
    const { look, buildHead, buildTail, colourOf, neckOf, loose } = recipe();
    const { hem, legs, sleeve, number } = look;
    const first = look.id === FIRST;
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
    const head = step("head", () => buildHead(mesh, { top }));
    const cut = cutJersey(body);
    const skin = step("skin", () =>
        buildSkin(mesh, skeleton, {
            body,
            colour: colourOf(top),
            covered: cut.covers,
            ends: neck?.ends,
            sleeve,
        })
    );
    if (head.neck) step("neck", () => head.neck(skin.rim));
    step("jersey", () => buildJersey(mesh, skeleton, cut));
    const trousers = step("trousers", () => buildTrousers(mesh, hem));
    if (number) step("number", () => buildNumber(mesh, trousers, number));
    if (sleeve) step("sleeve", () => buildSleeve(mesh, skeleton, sleeve));
    step("legs", () => buildShins(mesh, skeleton, legs, trousers.hem));
    const paintShoes = step("shoes", () =>
        buildShoes(mesh, skeleton, look.lining)
    );
    if (look.cuff !== false) step("cuff", () => buildCuff(mesh, skeleton));
    if (buildTail) step("tail", () => buildTail(mesh));

    const dyes = { ...WEAR, ...look.dyes, ...colours };
    const { sheet, pixels, clothes } = bake(mesh, {
        dyes,
        painters: {
            ...head.painters,
            trunk: skin.paint,
            jersey: paintJersey,
            band: paintBand,
            trousers: paintTrousers,
            shoes: paintShoes,
            small: paintSmall(sleeve ?? legs?.[0]),
        },
        clothes: first ? null : lightOfClothes(),
        loose,
    });
    if (build !== TALL) refit(mesh, skeleton, own, shape);
    const { file, min, max } = buildVrm({
        regular,
        skeleton: own,
        mesh,
        sheet,
        pixels,
        name: look.name,
        eyes: build.top / UNIT - look.eyes,
        recipe: {
            player: look.id,
            build,
            clothes: Object.fromEntries(
                Object.keys(CLOTHES).map((name) => [name, dyes[name]])
            ),
        },
    });
    fs.writeFileSync(path.join(outFolder, `${as ?? look.id}.vrm`), file);
    if (first)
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
