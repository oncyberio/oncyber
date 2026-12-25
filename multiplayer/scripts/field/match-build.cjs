// The published level and visual assets are unnecessary for a rules trial.
const { readFileSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { buildSync } = require("esbuild");
const game = process.env.LAB_HOTFOOT;
if (!game || !process.argv[2]) throw new Error("Set LAB_HOTFOOT and supply an HTML output filename");
const js = buildSync({
    entryPoints: [resolve(__dirname, "match-client.js")],
    alias: { fixture: resolve(game), "lab-sdk": resolve(game, "node_modules/oncyber/sdk/games/runtime/src") },
    platform: "browser",
    target: "es2022",
    bundle: true,
    write: false,
    legalComments: "inline",
}).outputFiles[0].text;
const html = readFileSync(resolve(__dirname, "match.html"), "utf8").replace("/*BUNDLE*/", () => js.replace(/<\/script/gi, "<\\/script"));
writeFileSync(process.argv[2], html);
