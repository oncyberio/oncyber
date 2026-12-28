// Local headless comparison. Only the supplied source bundle is evaluated,
// with all page requests intercepted and no production services involved.
const { buildSync } = require("esbuild");
const { chromium } = require("playwright");
const { resolve } = require("node:path");
const { strict: assert } = require("node:assert");
const env = process.env;
const root = resolve(__dirname, "../..");
const game = resolve(env.LAB_HOTFOOT || "");
const file = (p) => JSON.stringify(p);
const source = buildSync({
    stdin: {
        contents: `
            import { runRollbackBenchmark } from ${file(resolve(game, "tools/rollback-bench.js"))};
            import * as current from './frontend/features/games/room/matchWire.ts';
            import { benchCodec } from './multiplayer/scripts/direct-codec.ts';
            ${env.WIRE_BASELINE ? "import * as baseline from " + file(resolve(env.WIRE_BASELINE)) + ";" : ""}
            globalThis.lab = {
                rollback: runRollbackBenchmark,
                codec: (iterations, rounds) => benchCodec({ ${env.WIRE_BASELINE ? "baseline," : ""} current }, iterations, rounds)
            };
        `,
        resolveDir: root,
    },
    write: false,
    platform: "browser",
    bundle: true,
}).outputFiles[0].text;
async function run(rate, index, iterations, warmup, mode) {
    const browser = await chromium.launch({ executablePath: env.CHROMIUM || undefined, args: ["--enable-precise-memory-info"] });
    try {
        const page = await browser.newPage();
        await page.route("**/*", (route) =>
            route.fulfill({
                status: 200,
                contentType: "text/html",
                headers: {
                    "cross-origin-opener-policy": "same-origin",
                    "cross-origin-embedder-policy": "require-corp",
                },
                body: "<!doctype html>",
            })
        );
        await page.goto("http://localhost/lab");
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate });
        await page.addScriptTag({ content: source });
        const result = await page.evaluate(
            ({ iterations, warmup, mode, rolling }) => {
                const before = performance.memory?.usedJSHeapSize;
                const codec = mode === "rollback" ? undefined : lab.codec(512, 31);
                const rollback = mode === "codec" ? undefined : lab.rollback({ iterations, warmup, rolling });
                return { isolated: crossOriginIsolated, before, after: performance.memory?.usedJSHeapSize, codec, rollback };
            },
            { iterations, warmup, mode, rolling: env.LAB_ROLLING === "1" }
        );
        console.log(JSON.stringify({ browser: browser.version(), rate, index, ...result }));
        if (result.rollback) {
            assert.equal(result.rollback.stateMismatches, 0);
            assert.equal(result.rollback.eventMismatches, 0);
        }
    } finally {
        await browser.close();
    }
}
async function main() {
    const count = Number(env.LAB_RUNS || 3);
    const rate = Number(env.LAB_THROTTLE || 1);
    const iterations = Number(env.LAB_ITERATIONS || 640);
    const warmup = Number(env.LAB_WARMUP || 128);
    const mode = env.LAB_MODE || "both";
    assert.ok(env.LAB_HOTFOOT && ["both", "rollback", "codec"].includes(mode));
    for (const n of [count, rate, iterations, warmup]) assert.ok(Number.isSafeInteger(n) && n > 0);
    for (let i = 1; i <= count; i++) await run(rate, i, iterations, warmup, mode);
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
