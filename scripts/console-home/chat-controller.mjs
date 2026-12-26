// The chat on Home with a pretend PS5 controller, from start to end.
//   node chat-controller.mjs 1440x900
import { controllers, focused, open, shot, size } from "./browser.mjs";

const [text = "1440x900"] = process.argv.slice(2);
const { browser, page } = await open({ at: size(text), init: controllers });
const press = async (button) => {
    await page.evaluate((button) => window.__press(0, button), button);
    await page.waitForTimeout(200);
};
const say = async (name) => {
    const seen = await page.evaluate(() => ({
        open:
            document.querySelector("[data-home-chat]")?.dataset.open !==
            undefined,
        picker: !!document.querySelector("[data-home-chat] .chat-contacts"),
        lines: document.querySelectorAll("[data-home-chat] .chat-message")
            .length,
        top: Math.round(
            document.querySelector("[data-home-chat] [role=log]")?.scrollTop
        ),
    }));
    console.log(
        name.padEnd(18),
        JSON.stringify({ focus: await focused(page), ...seen })
    );
};
await page.waitForTimeout(4000);
await page.evaluate(() => window.__plug(0));
await page.waitForTimeout(400);
await press(15);
await say("right, on the tiles");
await press(10);
await page.waitForTimeout(500);
await say("left stick: opens");
await shot(page, `pad-${text}-open`);
for (let line = 1; line < 13; line++) {
    await page.keyboard.type(`Line ${line}`);
    await press(0);
}
await say("cross: sends");
await press(12);
await press(12);
await say("up twice: scrolls");
await press(13);
await press(14);
await say("left: the switcher");
await press(0);
await page.waitForTimeout(500);
await say("cross: conversations");
await shot(page, `pad-${text}-picker`);
await press(1);
await say("circle: back");
await press(1);
await say("circle: closed");
await browser.close();
