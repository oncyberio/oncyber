// Home at any window sizes, with its first three games in turn.
//   node home.mjs 390x844 1440x900@2 5120x1440 [--flat]
import { open, shot, size } from "./browser.mjs";

const flat = process.argv.includes("--flat");
const sizes = process.argv.slice(2).filter((arg) => arg !== "--flat");
for (const text of sizes.length ? sizes : ["1440x900"]) {
    const { browser, page } = await open({ at: size(text), flat });
    for (let game = 0; game < 3; game++) {
        if (game) await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(3000);
        const seen = await page.evaluate(() => {
            const wall = document.querySelector(
                "[data-projection] canvas:last-child"
            );
            const image = document.querySelector(".poster img");
            return {
                title: document.querySelector("h1")?.textContent,
                wall: wall && [wall.width, wall.height],
                picture: image?.currentSrc?.split("/").pop(),
                scrolls:
                    document.documentElement.scrollWidth > window.innerWidth,
            };
        });
        console.log(text, JSON.stringify(seen));
        await shot(page, `home-${text}-${game + 1}`);
    }
    await browser.close();
}
