// The open chat when the lobby goes away, and its way back.
//   node chat-offline.mjs 390x844
import { open, shot, size } from "./browser.mjs";

const [text = "1440x900"] = process.argv.slice(2);
// Cuts every socket but Next's own, and refuses new ones, until told not to.
const cut = `(() => {
    const Real = window.WebSocket;
    const next = /_next|webpack/;
    const sockets = new Set();
    let off = false;
    window.WebSocket = class extends Real {
        constructor(url, ...rest) {
            const own = next.test(String(url));
            super(off && !own ? "ws://127.0.0.1:9" : url, ...rest);
            if (!own) sockets.add(this);
        }
    };
    window.__cut = (on) => {
        off = on;
        if (on) sockets.forEach((socket) => socket.close());
    };
})()`;
const { browser, page } = await open({ at: size(text), init: cut });
await page.waitForTimeout(4000);
await page.keyboard.press("t");
await page.waitForTimeout(800);
const retry = page.locator("[data-home-chat] .notice-primary");
const say = async (name) => {
    const seen = await page.evaluate(() => {
        const chat = document.querySelector("[data-home-chat]");
        const input = chat?.querySelector("form input");
        return {
            card: chat?.querySelector("[role=alert]")?.textContent,
            field: input?.placeholder,
            disabled: input?.disabled,
        };
    });
    console.log(name, JSON.stringify(seen));
    await shot(page, `offline-${text}-${name}`);
};
await say("open");
await page.evaluate(() => window.__cut(true));
for (let i = 0; i < 12 && !(await retry.count()); i++)
    await page.waitForTimeout(2500);
await say("gone");
await page.evaluate(() => window.__cut(false));
if (await retry.count()) await retry.click();
await page.waitForTimeout(4000);
await say("back");
await browser.close();
