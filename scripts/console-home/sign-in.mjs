// Every state of the sign-in sidebar, with what has the focus in each.
//   node sign-in.mjs 1440x900 390x844
import { focused, open, shot, size } from "./browser.mjs";

const sizes = process.argv.slice(2);
for (const text of sizes.length ? sizes : ["1440x900"]) {
    const { browser, page } = await open({ at: size(text) });
    const say = async (name) => {
        await page.waitForTimeout(300);
        console.log(text, name.padEnd(12), await focused(page));
        await shot(page, `sign-in-${text}-${name}`);
    };
    const email = page.locator('[data-option="email"]');
    try {
        await page.waitForTimeout(1200);
        await page.locator("button.sign-in").click();
        await email.waitFor({ timeout: 20_000 });
        await say("options");
        await page.getByRole("button", { name: "More wallets" }).click();
        await say("wallets");
        await email.click();
        await page.keyboard.type("not an address");
        await page.keyboard.press("Enter");
        await page.waitForSelector('[data-beside="email"]', {
            timeout: 15_000,
        });
        await say("wrong");
        await page.keyboard.press("Escape");
        await say("back");
        await page.keyboard.press("Escape");
        await say("closed");
    } catch (error) {
        console.log(text, error.message.slice(0, 300));
        await shot(page, `sign-in-${text}-failed`);
    }
    await browser.close();
}
