// Optional offline runner. Reuse local tools without adding SDK dependencies.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Modules } from "./contacts.ts";

declare const kernels: typeof import("./timing.ts");
const require = createRequire(import.meta.url);
const { buildSync } = require("esbuild");
const { chromium } = require("playwright");
const bundle = buildSync({
    entryPoints: [fileURLToPath(new URL("./timing.ts", import.meta.url))],
    bundle: true,
    write: false,
    platform: "browser",
    globalName: "kernels",
    format: "iife",
}).outputFiles[0].text;

const binaries: Record<string, number[]> = {};
for (const key of ["cpp-base", "cpp-simd", "rust-base", "rust-simd"]) {
    const url = new URL("./build/" + key + ".wasm", import.meta.url);
    binaries[key] = Array.from(readFileSync(url));
}

const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    headless: true,
    args: ["--disable-background-networking"],
});
try {
    const page = await browser.newPage({
        offline: true,
        serviceWorkers: "block",
    });
    await page.route("**/*", (route: { abort(): Promise<void> }) =>
        route.abort()
    );
    await page.addScriptTag({ content: bundle });
    const results = await page.evaluate((bytes: Record<string, number[]>) => {
        const modules: Modules = {};
        for (const [key, values] of Object.entries(bytes)) {
            modules[key] = new WebAssembly.Module(new Uint8Array(values));
        }
        const checks = kernels.verify(modules);
        return { checks, ...kernels.benchmark(modules) };
    }, binaries);
    console.log(JSON.stringify({ chromium: browser.version(), ...results }));
} finally {
    await browser.close();
}
