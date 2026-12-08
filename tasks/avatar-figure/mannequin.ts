/**
 * Draws a character made on the mannequin (frontend/features/
 * procedural-avatar/mannequin), the avatar base made in code, from fixed
 * cameras, and sets it beside a picture of the character.
 *
 *   cd tasks/avatar-figure && npm ci
 *   npm run mannequin -- --style aura
 *   npm run mannequin -- --style aura --reference picture.png
 *
 * It writes `out/mannequin-<style>/`: `bust` (head and shoulders from the
 * front, on white, as a reference of that kind is drawn), `face`,
 * `three-quarter`, `side`, `back`, `body`, `pose` (its arms down, head
 * turned: the skin weights at work), `crowd` (twenty-five visitors of it,
 * each with a palette of its own, in one draw) and `visitors` (six of
 * them close). With `--reference`, `compare-bust.png` is the picture and
 * the `bust` view side by side at the same height. The cameras are fixed,
 * so pictures from before and after a change are framed alike.
 *
 * `--set aura.flat=0.6` tries a change without editing the style (the
 * value is JSON; repeatable). `--views bust,face` draws only those.
 * `--level 1` draws a coarser level of detail. It prints the triangles
 * of each level and the draws each view took.
 *
 * `--glb model.glb --fit model.fit.json` draws another model (one a
 * generator made of the character, say) in the mannequin's place with
 * the same skin, so the two can be set side by side; `npm run outline`
 * writes the fit.
 *
 * Drawn by a headless browser's software WebGL, the same on any machine.
 */
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { bundlePage } from "./compare/bundle.ts";
import { VIEWS } from "./mannequin/views.ts";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const { values } = parseArgs({
    options: {
        style: { type: "string", default: "aura" },
        reference: { type: "string" },
        set: { type: "string", multiple: true, default: [] },
        views: { type: "string" },
        level: { type: "string", default: "0" },
        out: { type: "string" },
        glb: { type: "string" },
        fit: { type: "string" },
    },
});
// Another model drawn in the mannequin's place, with its skin: see
// outline.ts, which measures how to stand it there (--fit).
const glb = values.glb && path.resolve(values.glb);
const fit = values.fit
    ? readFileSync(path.resolve(values.fit), "utf8")
    : JSON.stringify({ scale: 1, offset: [0, 0, 0] });
const outDir = path.resolve(
    values.out || path.join(HERE, "out", `mannequin-${values.style}`)
);
mkdirSync(outDir, { recursive: true });
const reference = values.reference && path.resolve(values.reference);
if (reference && !existsSync(reference))
    throw new Error(`No picture at ${reference}`);

const need = createRequire(import.meta.url);
const { chromium } = need("playwright") as typeof import("playwright");
const bundle = await bundlePage(
    path.join(HERE, "mannequin/page.ts"),
    path.join(HERE, "out", "mannequin-page.js")
);

const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/page.js") return response.end(readFileSync(bundle));
    if (url.pathname === "/model.glb" && glb)
        return response.end(readFileSync(glb));
    if (url.pathname === "/reference" && reference)
        return response.end(readFileSync(reference));
    if (url.pathname.startsWith("/drawn/"))
        return response.end(
            readFileSync(path.join(outDir, path.basename(url.pathname)))
        );
    if (url.pathname === "/") {
        response.setHeader("content-type", "text/html");
        return response.end(
            "<!doctype html><style>html,body{margin:0;overflow:hidden;" +
                "background:#fff}canvas{display:block}</style><body>" +
                '<script src="/page.js"></script></body>'
        );
    }
    response.statusCode = 404;
    response.end();
}).listen(0);
const address = server.address();
const origin = `http://localhost:${
    typeof address === "object" ? address.port : 0
}`;
const browser = await chromium.launch({
    args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
    ],
});

const names = values.views ? values.views.split(",") : Object.keys(VIEWS);
let triangles: number[] = [];
for (const name of names) {
    const view = VIEWS[name];
    if (!view) throw new Error(`No view ${name}`);
    const page = await browser.newPage({
        viewport: { width: view.size[0], height: view.size[1] },
        deviceScaleFactor: 1,
    });
    page.on("pageerror", (error) => console.error(`  ${name}: ${error}`));
    const query = new URLSearchParams({
        view: name,
        style: values.style,
        level: values.level,
    });
    for (const change of values.set) query.append("set", change);
    if (glb) query.set("glb", fit);
    await page.goto(`${origin}/?${query}`, { timeout: 600_000 });
    await page.waitForFunction(
        "window.__mannequin && window.__mannequin.status",
        null,
        { timeout: 600_000 }
    );
    const result = (await page.evaluate("window.__mannequin")) as Record<
        string,
        any
    >;
    if (result.status !== "ready")
        throw new Error(`${name}: ${result.message}`);
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
    await page.close();
    triangles = result.triangles;
    console.log(
        `  ${name}.png: ${result.figures} figure${
            result.figures > 1 ? "s" : ""
        } in ${result.draws} draw${result.draws === 1 ? "" : "s"}` +
            (name === names[0]
                ? ` (mesh made in ${result.makeMs} ms on the page, ${result.vertices} vertices)`
                : "")
    );
}
console.log(
    `  levels: ${triangles.join(", ")} triangles, one material, no textures`
);

if (reference && names.includes("bust")) {
    // The picture and the drawing side by side, each the same height.
    const page = await browser.newPage({
        viewport: { width: 1800, height: 900 },
        deviceScaleFactor: 1,
    });
    await page.setContent(
        `<!doctype html><style>html,body{margin:0;background:#fff;display:flex}` +
            `img{height:900px;width:900px;object-fit:contain}</style>` +
            `<img src="${origin}/reference"><img src="${origin}/drawn/bust.png">`
    );
    await page.waitForFunction(() =>
        [...document.images].every((image) => image.complete)
    );
    await page.screenshot({ path: path.join(outDir, "compare-bust.png") });
    await page.close();
    console.log("  compare-bust.png");
}
await browser.close();
server.close();
console.log(`Wrote ${path.relative(process.cwd(), outDir)}`);
