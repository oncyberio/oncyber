// Assemble one private page. The HOTFOOT checkout provides the real rules.
// NODE_PATH=$LAB_HOTFOOT/node_modules node build.cjs /path/to/field.html
const { readFileSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { buildSync } = require("esbuild");
const game = process.env.LAB_HOTFOOT;
if (!game || !process.argv[2]) throw new Error("Set LAB_HOTFOOT and supply an HTML output filename");
function bundle(name, extra = {}) {
    return buildSync({
        entryPoints: [resolve(__dirname, name)],
        platform: "browser",
        target: "es2022",
        bundle: true,
        write: false,
        legalComments: "inline",
        ...extra,
    }).outputFiles[0].text;
}
const worker = bundle("worker.js", { alias: { "lab-rules": resolve(game, "tools/rollback-bench.js") } });
const js = bundle("client.js", { define: { LAB_WORKER: JSON.stringify(worker) } });
const html = readFileSync(resolve(__dirname, "page.html"), "utf8").replace("/*BUNDLE*/", () => js.replace(/<\/script/gi, "<\\/script"));
writeFileSync(process.argv[2], html);
