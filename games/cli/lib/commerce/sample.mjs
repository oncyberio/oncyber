import { connectCommerce } from "./commerce.ts";
const { products } = await (await fetch("./room.json")).json();
const store = connectCommerce({ products });
const peer = document.querySelector("#peer");
const feedback = document.querySelector("#feedback");
async function run(promise) {
    feedback.textContent = "Waiting for host…";
    const result = await promise;
    feedback.textContent = result.items
        ? JSON.stringify(result.items)
        : result.reason ??
          (result.order ? "Confirmed · " + result.order.slice(0, 8) : "Done");
}
document.querySelector("#profile").onclick = () =>
    run(store.openProfile(peer.value));
document.querySelector("#inventory").onclick = () => run(store.inventory());
for (const [id, item] of Object.entries(products)) {
    const row = document.createElement("div");
    row.className = "row";
    const title = document.createElement("span");
    title.textContent = item.name + " · " + store.price(id);
    row.append(title);
    const add = (text, handler) => {
        const button = document.createElement("button");
        button.textContent = text;
        button.onclick = () => run(handler());
        row.append(button);
    };
    if (item.goalCents) add("Contribute", () => store.contribute(id));
    else {
        if (item.collectible) add("Collect", () => store.collect(id));
        else add("Buy", () => store.buy(id));
        if (!item.persistent && !item.collectible)
            add("Use", () => store.consume(id));
        if (item.giftable) add("Gift", () => store.gift(id, peer.value));
    }
    document.querySelector("#shelf").append(row);
}
window.addEventListener("message", ({ source, origin, data }) => {
    if (
        source !== parent ||
        origin !== location.origin ||
        data?.type !== "oncyber:game:peers"
    )
        return;
    const selected = peer.value;
    peer.replaceChildren(
        ...data.players.map((player) => new Option(player.name, player.id))
    );
    if (data.players.some((p) => p.id === selected)) peer.value = selected;
    document.querySelector("#profile").disabled = !peer.value;
    feedback.textContent = store.available ? "Ready" : "Unavailable";
});
window.addEventListener("pagehide", () => store.dispose());

parent.postMessage({ type: "oncyber:game:hello" }, location.origin);
