// Films Create, Game, and the avatar walking behind the glass: one held 1/60 s
// step per picture, so a slow machine films the true timing. Loading and
// stutter don't show. OUT=/tmp/walk node walk.mjs, then see README.md.
import fs from "node:fs";
import { open, size } from "./browser.mjs";
const at = size(process.env.SIZE || "1440x900@2");
const out = process.env.OUT || "/tmp/console-home-walk";
const FPS = +(process.env.FPS || 60);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const own = process.env.AVATAR
    ? `if (!sessionStorage.getItem("oncyber:travel-avatar")) sessionStorage.setItem("oncyber:travel-avatar", JSON.stringify({owner:"anonymous", avatar:{id:"own-avatar", name:"Own", url: location.origin + ${JSON.stringify(
          process.env.AVATAR
      )}}}));`
    : "";
const { browser, page } = await open({
    at,
    init:
        fs.readFileSync(new URL("./held-clock.js", import.meta.url), "utf8") +
        own,
});
if (process.env.LATE)
    await page.route("**/models/regulars/orange.vrm", async (r) => {
        await new Promise((d) => setTimeout(d, +process.env.LATE));
        await r.continue();
    });
page.on("console", (m) => {
    if (m.type() === "error") console.log("console:", m.text().slice(0, 200));
});
const cdp = await page.context().newCDPSession(page);
// Without this, a picture taken through this session comes at density 1.
await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: at.w,
    height: at.h,
    deviceScaleFactor: at.dpr,
    mobile: false,
});
await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Create" }).first().click();
if (own) await page.waitForTimeout(9000);
else
    await page.waitForSelector('[data-console-figure="live"]', {
        timeout: 90000,
    });
await page.waitForSelector("button.choice[data-game]");
const spot = (nth) =>
    page
        .locator("button.choice")
        .nth(nth)
        .boundingBox()
        .then((b) => [
            Math.round(b.x + b.width * 0.62),
            Math.round(b.y + b.height * 0.42),
        ]);
const from = await spot(1),
    to = await spot(0);
await page.mouse.move(from[0] + 40, from[1] - 60);
await page.waitForTimeout(500);
await page.mouse.move(...from);
await page.waitForTimeout(4500);
// The drawn cursor: a test browser has none of its own.
await page.evaluate(([x, y]) => {
    const el = document.createElement("div");
    el.id = "film-cursor";
    el.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:26px;height:26px;transform-origin:4px 3px;transform:translate(${
        x - 4
    }px,${y - 3}px)`;
    el.innerHTML =
        '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M4 2.5v18.2l4.9-4.6 3.1 7.2 3.3-1.4-3.1-7.1 6.7-.5z" fill="#000" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.append(el);
}, from);
await page.evaluate(() => window.__hold());
const log = [];
let n = 0;
const read = () =>
    page.evaluate(() => {
        const box = (el) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map((v) => +v.toFixed(2));
        };
        const stage = document.querySelector("[data-brief-stage]");
        const glass = document.querySelector(".brief-glass");
        const figure = document.querySelector("[data-console-figure]");
        return {
            t: +window.__clock().t.toFixed(2),
            shade: stage?.style.getPropertyValue("--shade") || null,
            glass: glass?.style.opacity || null,
            glassBox: box(glass),
            figure: box(figure),
            closeup: box(document.querySelector(".closeup")),
            live: figure?.dataset.consoleFigure,
            state: document.querySelector("[data-machine]")?.dataset.state,
            choices: document.querySelectorAll("button.choice").length,
            text: (
                document.querySelector("main h2, main h1")?.textContent || ""
            ).slice(0, 50),
            focus:
                document.activeElement?.getAttribute("aria-label") ||
                document.activeElement?.tagName,
        };
    });
async function snap(mark) {
    const { data } = await cdp.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 93,
        optimizeForSpeed: true,
    });
    fs.writeFileSync(
        `${out}/${String(n).padStart(4, "0")}.jpg`,
        Buffer.from(data, "base64")
    );
    log.push({ n, mark, ...(await read()) });
    n++;
}
const step = () => page.evaluate((ms) => window.__step(ms), 1000 / FPS);
const smooth = (x) => x * x * x * (x * (6 * x - 15) + 10);
const frames = (s) => Math.round(s * FPS);
const cursor = (x, y, press = 1) =>
    page.evaluate(
        ([x, y, s]) => {
            document.getElementById(
                "film-cursor"
            ).style.transform = `translate(${x - 4}px,${y - 3}px) scale(${s})`;
        },
        [x, y, press]
    );
const t0 = Date.now();
const save = (click) =>
    fs.writeFileSync(
        `${out}/log.json`,
        JSON.stringify({ click, fps: FPS, log })
    );
for (let i = 0; i < frames(0.6); i++) {
    await step();
    await snap();
}
for (let i = 1; i <= frames(0.6); i++) {
    const k = smooth(i / frames(0.6));
    const x = from[0] + (to[0] - from[0]) * k,
        y = from[1] + (to[1] - from[1]) * k;
    await page.mouse.move(x, y);
    await cursor(x, y);
    await step();
    await snap("move");
}
for (let i = 0; i < frames(1.15); i++) {
    await step();
    await snap();
}
await page.mouse.down();
await cursor(to[0], to[1], 0.84);
for (let i = 0; i < Math.max(1, frames(0.07)); i++) {
    await step();
    await snap("down");
}
await page.mouse.up();
await cursor(to[0], to[1], 1);
const click = n;
console.log("click at frame", click);
const after = frames(+(process.env.AFTER || 4.4));
for (let i = 0; i < after; i++) {
    await step();
    await snap(i === 0 ? "click" : undefined);
    if (n % 60 === 0) {
        save(click);
        console.log("frame", n, ((Date.now() - t0) / 1000).toFixed(0) + " s");
    }
}
save(click);
console.log("frames", n, "in", ((Date.now() - t0) / 1000).toFixed(0), "s");
await browser.close();
