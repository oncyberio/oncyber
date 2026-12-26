// Second controllers and Local players.
//   node players.mjs 1440x900 party,plug0,plug1,tap1b0
import { controllers, focused, open, shot, size } from "./browser.mjs";

const [text = "1440x900", list = "party,plug0,plug1,tap1b0"] =
    process.argv.slice(2);
const { browser, page } = await open({ at: size(text), init: controllers });
const sheet = () =>
    page.waitForSelector("[data-player-setup]", { timeout: 40_000 });
await page.waitForTimeout(2500);
for (const [index, step] of list.split(",").entries()) {
    const [, pad, button] = step.match(/^tap(\d)b(\d+)$/) ?? [];
    const [, change, which] = step.match(/^(plug|unplug)(\d)$/) ?? [];
    try {
        if (step === "party") {
            await page.locator("[data-console-party]").first().click();
            await page.waitForTimeout(700);
            await page.locator("[data-local-launch]").first().click();
            await sheet();
        } else if (step === "wait") await sheet();
        else if (change)
            await page.evaluate(
                ([change, which]) => window[`__${change}`](+which),
                [change, which]
            );
        else if (pad)
            await page.evaluate(
                ([pad, button]) => window.__press(+pad, +button),
                [pad, button]
            );
        else if (step.startsWith("key:"))
            await page.keyboard.press(step.slice(4));
        else if (step.startsWith("click:"))
            await page
                .getByRole("button", {
                    name: step.slice(6).replace(/_/g, " "),
                })
                .first()
                .click({ timeout: 5000 });
    } catch (error) {
        console.log(step, error.message.slice(0, 240));
    }
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => {
        const sheet = document.querySelector("[data-player-setup]");
        const scroll = sheet?.querySelector(".sidebar-scroll");
        return {
            title: sheet?.querySelector("h2")?.textContent,
            height: scroll && [scroll.clientHeight, scroll.scrollHeight],
        };
    });
    console.log(step, JSON.stringify({ focus: await focused(page), ...seen }));
    await shot(
        page,
        `players-${text}-${index + 1}-${step.replace(/\W/g, "_")}`
    );
}
await browser.close();
