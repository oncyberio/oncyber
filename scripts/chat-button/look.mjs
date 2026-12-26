// Pictures of the chat's corner on the local copy, in a test browser of its
// own. For looking at a change, not for CI. Setup and notes:
// docs/plans/chat-button/README.md.
//
//   node scripts/chat-button/look.mjs / 1440x900@2
//   node scripts/chat-button/look.mjs /<a gallery's link> 390x844@3
//   node scripts/chat-button/look.mjs /games/<id> 1440x900
//
// SHOTS=<folder> says where the pictures go; TOGGLE=<selector> is what opens
// the chat for the second picture (today's controls when left out).
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const { chromium } = createRequire(
    process.env.PLAYWRIGHT_FROM || import.meta.url
)("playwright");
const BASE = process.env.BASE || "http://localhost:13000";
const SHOTS = process.env.SHOTS || "/tmp/chat-button";
const [path = "/", size = "1440x900"] = process.argv.slice(2);
const [, w, h, dpr = 1] = size.match(/^(\d+)x(\d+)(?:@([\d.]+))?$/).map(Number);
const phone = Math.min(w, h) < 600;
const home = path === "/";
const game = path.startsWith("/games/");
const dock = "[data-experience-action]";
const toggle =
    process.env.TOGGLE ||
    (home
        ? "[data-console-chat]"
        : phone
        ? '[data-experience-action="chat"] > button'
        : ".chat-input-bar input");

const browser = await chromium.launch({
    args: process.env.GPU
        ? [`--use-angle=${process.env.GPU}`, "--enable-gpu"]
        : [
              "--use-angle=swiftshader",
              "--enable-unsafe-swiftshader",
              "--ignore-gpu-blocklist",
          ],
});
const context = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: dpr || 1,
    // The site turns away a headless browser's own name.
    userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
    ...(phone ? { hasTouch: true, isMobile: true } : {}),
});
await context.addInitScript((gap) => {
    // A test must never reach a controller someone is holding.
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => [],
    });
    try {
        localStorage.setItem("hasInfoTips", "true");
    } catch {
        // A game's own frame has no storage.
    }
    addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = "nextjs-portal{display:none!important}";
        document.head.append(style);
    });
    // Software drawing takes every core. Fewer frames leave time for the
    // art and the room, and frames this far apart never lower the
    // resolution (utils/frameBudget.js skips gaps over 250 ms).
    const frame = window.requestAnimationFrame.bind(window);
    let last = 0;
    window.requestAnimationFrame = (draw) =>
        frame(function wait(now) {
            if (now - last < gap) return frame(wait);
            last = now;
            draw(now);
        });
}, Number(process.env.FRAME_GAP ?? (home || game ? 0 : 600)));

const page = await context.newPage();
page.on("pageerror", (error) => console.log("page error:", error.message));
// The first visit after a change compiles the page.
await page.goto(BASE + path, {
    waitUntil: "domcontentloaded",
    timeout: 120_000,
});
const shot = async (name) => {
    mkdirSync(SHOTS, { recursive: true });
    const file = join(
        SHOTS,
        `${path.replace(/\W+/g, "-") || "home"}-${size}-${name}.png`
    );
    await page.screenshot({ path: file, timeout: 60_000 });
    console.log(file);
};

if (home) {
    await page.waitForSelector("[data-console-party]", { timeout: 60_000 });
    await page.waitForTimeout(5000);
} else if (game) {
    await page.waitForSelector(dock, { timeout: 60_000 });
    await page.waitForTimeout(2000);
} else {
    // A gallery starts on a click made after the pointer has moved.
    await page
        .waitForSelector(`#d-menu, #m-menu, ${dock}`, { timeout: 90_000 })
        .catch(() => console.log("no start screen yet"));
    await page.waitForTimeout(12_000);
    for (let i = 0; i < 8 && !(await page.$(dock)); i++) {
        if (phone) {
            // The joystick lesson of a first visit: push the stick up.
            const touch = await context.newCDPSession(page);
            const send = (type, y) =>
                touch.send("Input.dispatchTouchEvent", {
                    type,
                    touchPoints: type === "touchEnd" ? [] : [{ x: 58, y }],
                });
            const from = Math.round(h * 0.723);
            await send("touchStart", from);
            for (let up = 5; up <= 40; up += 5) {
                await send("touchMove", from - up);
                await page.waitForTimeout(250);
            }
            await page.waitForTimeout(1500);
            await send("touchEnd");
        } else {
            await page.mouse.move(w * 0.2 + i * 10, h * 0.35);
            await page.waitForTimeout(700);
            await page.mouse.click(w * 0.2 + i * 10, h * 0.35);
        }
        await page.waitForTimeout(3500);
    }
}
await shot("closed");
const button = page.locator(toggle).first();
if (await button.count()) {
    await button.click({ timeout: 8000 }).catch(() => button.focus());
    await page.waitForTimeout(home || game ? 900 : 4000);
    await shot("open");
} else console.log(`nothing matches ${toggle} yet`);
await browser.close();
