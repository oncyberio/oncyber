// Two visitors in a party, and the round chat button.
//   node chat.mjs 390x844 closed,open,say,picker,direct,party
import { focused, open, party, shot, size } from "./browser.mjs";

const [text = "1440x900", list = "closed,open,say,picker,direct,party,esc"] =
    process.argv.slice(2);
const { browser, page, visitor } = await open({ at: size(text) });
const friend = await party(page, visitor);
await friend.says("Hello from the other side");
await friend.says("Shall we play? I want to try the new free kicks");

const input = page.locator("[data-home-chat] .chat-input-bar input");
const write = async (line) => {
    await input.fill(line);
    await page.keyboard.press("Enter");
};
const tab = (name) => page.getByRole("button", { name }).first().click();
const steps = {
    closed: () => {},
    open: () => page.locator("[data-console-chat]").click(),
    say: async () => {
        await write("Yes, give me a minute");
        await friend.says("Take your time");
    },
    tile: async () => {
        await page.locator("[data-tile]").nth(1).click();
        await friend.says("That one?");
    },
    picker: () => page.locator("[data-home-chat] .chat-switcher").click(),
    direct: async () => {
        await page
            .locator('[data-home-chat] button[aria-label^="Message "]')
            .first()
            .click();
        await page.waitForTimeout(600);
        await write("Just us two");
    },
    many: async () => {
        for (let i = 1; i < 10; i++) await friend.says(`Line ${i}`);
    },
    party: () => page.locator("[data-console-party]").click(),
    esc: () => page.keyboard.press("Escape"),
    galleries: () => tab("Galleries"),
    create: () => tab("Create"),
    t: () => page.keyboard.press("t"),
    enter: () => page.keyboard.press("Enter"),
    tab: () => page.keyboard.press("Tab"),
    // Stands in for a phone's keyboard over the lower part of the window.
    lift: () =>
        page.evaluate(() => {
            const root = document.documentElement;
            root.dataset.keyboardOpen = "";
            root.style.setProperty(
                "--keyboard-lift",
                `${Math.round(innerHeight * 0.4)}px`
            );
            const keys = document.createElement("div");
            keys.style.cssText =
                "position:fixed;inset:auto 0 0;height:40vh;background:gray;z-index:99999";
            document.body.append(keys);
        }),
};
for (const [index, step] of list.split(",").entries()) {
    try {
        await steps[step]();
    } catch (error) {
        console.log(step, error.message.slice(0, 240));
    }
    await page.waitForTimeout(600);
    const seen = await page.evaluate(() => {
        const box = (name) => {
            const rect = document.querySelector(name)?.getBoundingClientRect();
            return (
                rect &&
                [rect.left, rect.top, rect.width, rect.height].map(Math.round)
            );
        };
        return {
            button: box("[data-console-chat]"),
            bar: box(".chat-composer"),
            log: box(".chat-log"),
            unread: document.querySelector("[data-console-chat] .unread")
                ?.textContent,
        };
    });
    console.log(step, JSON.stringify({ focus: await focused(page), ...seen }));
    await shot(page, `chat-${text}-${index + 1}-${step}`);
}
await browser.close();
