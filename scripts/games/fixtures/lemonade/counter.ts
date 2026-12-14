import { connectPage } from "@oncyber/game-runtime/page";
import { bindPageKeys } from "@oncyber/game-runtime/keys-browser";
import { GAME_MESSAGE_PREFIX } from "@oncyber/game-runtime/contract";
import { connectCommerce } from "@oncyber/game-runtime/commerce";

const page = connectPage({ arrival: { walkable: false } });
page.hello();
const manifest = await fetch("./game.json").then((res) => res.json());
const store = connectCommerce(manifest.commerce);
const button = document.querySelector<HTMLButtonElement>("#open-bottle");
const note = document.querySelector("output");
button.querySelector("kbd").textContent =
    manifest.input.openBottle.keyboard[0].slice(3);
button.querySelector("[data-price]").textContent = store.price("lemonade");
let bottles = 0;
async function openBottle() {
    if (store.pending) return;
    const result = await store.buy("lemonade");
    if (result.bought) {
        bottles++;
        note.textContent = "Bottle " + bottles + " opened";
        document
            .querySelector("svg")
            .animate(
                [
                    { transform: "rotate(-12deg) translateY(-12%)" },
                    { transform: "none" },
                ],
                { duration: 400 }
            );
    } else if (result.reason !== "cancelled") {
        note.textContent = "Couldn’t open this bottle";
    }
}
button.addEventListener("click", openBottle);
// The existing action owns both keyboard and tap. Checkout has no hotkey.
const keys = bindPageKeys({
    game: "lemonade-test",
    prefix: GAME_MESSAGE_PREFIX,
    input: manifest.input,
    action(name, value) {
        if (name === "openBottle" && value) button.click();
    },
});
window.addEventListener("pagehide", () => {
    keys.dispose();
    store.dispose();
});
await page.identity();
page.ready();
