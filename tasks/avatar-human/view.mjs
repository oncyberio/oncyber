// Shows a built person in a browser, or saves pictures of one.
//
//   node view.mjs serve [port]        open http://localhost:<port>
//   node view.mjs shots <specs.json>  one picture a spec, into out/
//
// Both need the data from build_person.py in data/, and the frontend's
// packages installed (the page is bundled against its three.js).
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const need = createRequire(import.meta.url);
const { build } = need("esbuild");
// The frontend's own three.js, wherever its packages were installed.
let three = "";
try {
    const frontend = createRequire(
        path.join(HERE, "../../frontend/package.json")
    );
    three = path.dirname(path.dirname(frontend.resolve("three/webgpu")));
} catch {}
const [mode, argument] = process.argv.slice(2);
if (mode !== "serve" && mode !== "shots") {
    console.error("usage: node view.mjs serve [port] | shots <specs.json>");
    process.exit(1);
}
if (!fs.existsSync(path.join(HERE, "data/meta.json"))) {
    console.error("No data/ here yet: build it first (see README.md).");
    process.exit(1);
}
if (!three) {
    console.error("Install the frontend's packages first: pnpm install");
    process.exit(1);
}

fs.mkdirSync(path.join(HERE, "out"), { recursive: true });
await build({
    entryPoints: [
        path.join(HERE, "view/page.ts"),
        path.join(HERE, "view/check.ts"),
    ],
    bundle: true,
    format: "iife",
    outdir: path.join(HERE, "out"),
    target: "es2022",
    logLevel: "error",
    alias: {
        "three/webgpu": path.join(three, "build/three.webgpu.js"),
        "three/tsl": path.join(three, "build/three.tsl.js"),
        "three/examples/jsm": path.join(three, "examples/jsm"),
        three: path.join(three, "build/three.webgpu.js"),
    },
});

const specs =
    mode === "shots" ? JSON.parse(fs.readFileSync(argument, "utf8")) : [];
// The lobby's own avatar code, for specs that ask for it. Its files use
// the frontend's path names, and one of its loaders asks where the page
// is, which a single script cannot say by itself.
const PUBLIC = path.join(HERE, "../../frontend/public");
if (specs.some((spec) => spec.lobby))
    await build({
        entryPoints: [path.join(HERE, "view/lobby.ts")],
        bundle: true,
        format: "iife",
        outdir: path.join(HERE, "out"),
        target: "es2022",
        logLevel: "error",
        tsconfig: path.join(HERE, "../../frontend/tsconfig.json"),
        define: { "import.meta.url": "__pageUrl" },
        banner: { js: "var __pageUrl = location.href;" },
        alias: {
            "three/webgpu": path.join(three, "build/three.webgpu.js"),
            "three/tsl": path.join(three, "build/three.tsl.js"),
            "three/examples/jsm": path.join(three, "examples/jsm"),
            three: path.join(three, "build/three.webgpu.js"),
        },
    });
const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/") {
        const spec = specs[Number(url.searchParams.get("i"))] ?? null;
        res.setHeader("content-type", "text/html");
        res.end(
            `<!doctype html><meta charset="utf-8"><title>Person</title><body><script>window.__spec=${JSON.stringify(
                spec
            )}</script><script src="/out/${
                spec?.lobby ? "lobby" : spec?.vrm ? "check" : "page"
            }.js"></script>`
        );
        return;
    }
    // The lobby's code fetches its motion clips and decoders by the paths
    // the app serves them at.
    const shared = ["lobby", "draco", "models"].includes(
        url.pathname.split("/")[1]
    );
    const root = shared ? PUBLIC : HERE;
    const file = path.join(root, path.normalize(url.pathname));
    const allowed = (
        shared ? ["lobby", "draco", "models"] : ["data", "out"]
    ).some((folder) => file.startsWith(path.join(root, folder) + path.sep));
    if (!allowed || !fs.existsSync(file)) {
        res.statusCode = 404;
        res.end();
        return;
    }
    res.end(fs.readFileSync(file));
});

if (mode === "serve") {
    const port = Number(argument) || 8123;
    server.listen(port, "127.0.0.1", () =>
        console.log(`http://localhost:${port}`)
    );
} else {
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const { chromium } = need("playwright");
    // Software rendering, so this runs on a machine with no graphics card.
    const browser = await chromium.launch({
        args: [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--ignore-gpu-blocklist",
        ],
    });
    for (let i = 0; i < specs.length; i++) {
        const spec = specs[i];
        const page = await browser.newPage({
            viewport: { width: spec.width, height: spec.height },
            deviceScaleFactor: 1,
        });
        page.on("pageerror", (error) =>
            console.log("[page]", String(error).slice(0, 600))
        );
        const began = Date.now();
        await page.goto(`http://localhost:${server.address().port}/?i=${i}`);
        await page.waitForFunction("window.__done || window.__error", null, {
            timeout: 600000,
        });
        const error = await page.evaluate("window.__error");
        if (error) console.log(spec.name, "failed:", error);
        else {
            await page.locator("canvas").screenshot({
                path: path.join(HERE, "out", spec.name + ".png"),
            });
            const seconds = ((Date.now() - began) / 1000).toFixed(1);
            console.log(
                spec.name,
                seconds + "s",
                JSON.stringify(await page.evaluate("window.__done"))
            );
        }
        await page.close();
    }
    await browser.close();
    server.close();
}
