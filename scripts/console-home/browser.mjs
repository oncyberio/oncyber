// Opens Home in a test browser of its own. See README.md.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const BASE = (process.env.BASE || "http://localhost:13000").replace(
    /\/$/,
    ""
);
const SHOTS =
    process.env.SHOTS || fileURLToPath(new URL("./shots", import.meta.url));

let chromium;
try {
    ({ chromium } = createRequire(
        process.env.PLAYWRIGHT_FROM || import.meta.url
    )("playwright"));
} catch {
    console.error(
        "Playwright not found. Install it, or set PLAYWRIGHT_FROM to a folder that has it."
    );
    process.exit(2);
}

/** "390x844@2" as width, height, density, and whether it is a phone. */
export function size(text) {
    const [, w, h, dpr = 1] = text
        .match(/^(\d+)x(\d+)(?:@([\d.]+))?$/)
        .map(Number);
    return { w, h, dpr: dpr || 1, phone: Math.min(w, h) < 600, text };
}

export const shot = (page, name) => {
    mkdirSync(SHOTS, { recursive: true });
    return page.screenshot({
        path: join(SHOTS, `${name}.png`),
        timeout: 60_000,
    });
};

const software = [
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
];
const none = [
    "--disable-gpu",
    "--disable-software-rasterizer",
    "--disable-3d-apis",
];

/** @param {{at: ReturnType<typeof size>, flat?: boolean, init?: string, context?: object}} options */
export async function open({ at, flat, init, context: extra }) {
    const browser = await chromium.launch({
        args: flat
            ? none
            : process.env.GPU
            ? [`--use-angle=${process.env.GPU}`, "--enable-gpu"]
            : software,
    });
    const visitor = async (view = at) => {
        const context = await browser.newContext({
            viewport: { width: view.w, height: view.h },
            deviceScaleFactor: view.dpr ?? 1,
            ...(view.phone ? { hasTouch: true, isMobile: true } : {}),
            ...extra,
        });
        await context.addInitScript(() => {
            // A test must never reach a controller someone is holding.
            Object.defineProperty(navigator, "getGamepads", {
                configurable: true,
                value: () => [],
            });
            // Next's own badge covers Home's corner.
            addEventListener("DOMContentLoaded", () => {
                const style = document.createElement("style");
                style.textContent = "nextjs-portal{display:none!important}";
                document.head.append(style);
            });
        });
        if (init) await context.addInitScript(init);
        const page = await context.newPage();
        page.on("pageerror", (e) =>
            console.log("page error:", e.message.slice(0, 240))
        );
        await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector("[data-console-party]", {
            timeout: 60_000,
        });
        return page;
    };
    return { browser, visitor, page: await visitor() };
}

/** Pretend PS5 controllers: __plug(0), __unplug(0), __press(0, button). */
export const controllers = `(() => {
    const pads = {};
    const button = (on) => ({ pressed: on, touched: on, value: +on });
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    window.__plug = (index) => {
        pads[index] = {
            id: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
            index, mapping: "standard", connected: true, timestamp: 1,
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, () => button(false)),
        };
        dispatchEvent(new Event("gamepadconnected"));
    };
    window.__unplug = (index) => {
        delete pads[index];
        dispatchEvent(new Event("gamepaddisconnected"));
    };
    window.__press = async (index, which) => {
        pads[index].buttons[which] = button(true);
        await wait(110);
        pads[index].buttons[which] = button(false);
        await wait(320);
    };
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => {
            const list = [];
            for (const index in pads) list[index] = pads[index];
            return Array.from(list, (pad) => pad ?? null);
        },
    });
})()`;

/** What has the focus, in the words a visitor would see. */
export const focused = (page) =>
    page.evaluate(() => {
        const at = document.activeElement;
        return (at?.getAttribute("aria-label") || at?.textContent || "")
            .trim()
            .slice(0, 48);
    });

/** Two visitors in one party: `page` made it, the other one joined. */
export async function party(page, visitor) {
    const enter = async (who) => {
        await who.locator("[data-console-party]").click();
        await who
            .getByRole("button", { name: "Invite with a link" })
            .waitFor({ timeout: 25_000 });
    };
    await enter(page);
    const friend = await visitor({ w: 1000, h: 640 });
    await enter(friend);
    await friend.keyboard.press("Escape");
    // The first invitation starts the party.
    await page
        .locator('[data-console-dialog] button[aria-label^="Invite "]')
        .first()
        .click();
    await friend.locator("article button").first().click();
    await page.waitForTimeout(1500);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    return {
        friend,
        /** The friend writes in the party. */
        async says(text) {
            const line = friend.locator(
                "[data-home-chat] .chat-input-bar input"
            );
            if (!(await line.isVisible())) {
                await friend.locator("[data-console-chat]").click();
                await line.waitFor();
            }
            await line.fill(text);
            await friend.keyboard.press("Enter");
            await friend.waitForTimeout(700);
        },
    };
}
