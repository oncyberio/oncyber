// Visitors in a browser, for the scripts beside this one. Needs Playwright
// where Node can find it (`npm i -D playwright`), and runs its own Chromium,
// never the Chrome on your machine.
//
// WebGL unless WEBGPU=1: a machine without a graphics card can't take
// pictures of a WebGPU page.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium } = createRequire(import.meta.url)("playwright");
const jwt = createRequire(`${repo}/frontend/package.json`)("jsonwebtoken");

const WEBGL = [
    "--enable-unsafe-swiftshader",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--ignore-gpu-blocklist",
    "--disable-features=WebGPU,WebGPUService",
    "--disable-blink-features=WebGPU",
];
// The site answers 403 to a headless browser's own name.
const DESKTOP =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const PHONE =
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

export const launch = () =>
    chromium.launch({
        args: process.env.WEBGPU ? ["--enable-unsafe-webgpu"] : WEBGL,
    });

/** A page of its own, with its errors printed under `name`. */
export async function visitor(
    browser,
    { name, w = 1280, h = 800, phone = false, scale = 1 }
) {
    const context = await browser.newContext({
        viewport: { width: w, height: h },
        deviceScaleFactor: scale,
        userAgent: phone ? PHONE : DESKTOP,
        hasTouch: phone,
        isMobile: phone,
    });
    const page = await context.newPage();
    page.on("console", (message) => {
        const text = message.text();
        if (message.type() !== "error") return;
        if (/net::|Failed to load resource|ReadPixels/.test(text)) return;
        console.log(`[${name}]`, text.slice(0, 300));
    });
    page.on("pageerror", (error) =>
        console.log(`[${name}] page error:`, error.message.slice(0, 300))
    );
    return page;
}

/** Signs a page in as the sample account of `pnpm dev:local`. */
export async function signIn(page, user = "demo-user-1") {
    const start = readFileSync(`${repo}/local-dev/start.mjs`, "utf8");
    const key =
        process.env.SECRET_JWT_KEY ||
        /SECRET_JWT_KEY \|\|\s*"([^"]+)"/.exec(start)[1];
    const session = jwt.sign({ user }, key, { expiresIn: "30d" });
    const at = { domain: "localhost", path: "/" };
    await page.context().addCookies([
        { name: "_CCA", value: user, ...at },
        { name: user, value: session, ...at },
    ]);
    return session;
}

/** Whether the page says `count` people are in the space, within a minute. */
export const together = (page, count) =>
    page
        .waitForFunction(
            (n) => document.body.innerText.includes(`${n} in the space`),
            count,
            { timeout: 120000, polling: 500 }
        )
        .then(
            () => true,
            () => false
        );
