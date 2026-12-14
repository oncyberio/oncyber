import { connectPage } from "@oncyber/game-runtime/page";
import { connectCommerce } from "@oncyber/game-runtime/commerce";

const page = connectPage({ arrival: { walkable: false } });
page.hello();
const manifest = await fetch("./game.json").then((res) => res.json());
const store = connectCommerce(manifest.commerce);
const button = document.querySelector("button");
const note = document.querySelector("output");
document.querySelector("strong").textContent = store.price("lemonade");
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
window.addEventListener("keydown", (event) => {
    if (event.code === "KeyE" && !event.repeat) void openBottle();
});
window.addEventListener("pagehide", store.dispose);
await page.identity();
page.ready();
