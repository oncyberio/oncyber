import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const commerce = new URL("../features/games/commerce/", import.meta.url);
const media = new URL("../public/game-media/", import.meta.url);
const read = (name) =>
    JSON.parse(readFileSync(new URL(name, commerce), "utf8"));
const { products, birds, observation } = read("checkoutItems.json");
const stand = read("lemonade.json").commerce.products.lemonade;

// House items ship with the host, outside the SDK's release file list.
function check(item, path) {
    assert.equal(
        item?.image,
        "game-media/" + path,
        "Check artwork for " + path
    );
    const data = readFileSync(new URL(path, media));
    assert(
        data.length > 20 &&
            data.toString("ascii", 0, 4) === "RIFF" &&
            data.readUInt32LE(4) + 8 === data.length &&
            data.toString("ascii", 8, 12) === "WEBP",
        "Missing or truncated WebP artwork for " + path
    );
}

assert.equal(stand.image, products.lemonade.image, "Lemonade artwork differs");
// Only the host can opt into the official ERC-1155 metadata templates.
const scene =
    "https://birdsspaces.nyc3.cdn.digitaloceanspaces.com/sanctuaries/{sanctuary}/birds/{bird}/idle-01";
assert.equal(observation.image, scene + ".webp");
assert.equal(observation.animation_url, scene + ".mp4");
for (const id of Object.keys(products)) {
    assert.match(id, /^[a-z][a-z0-9-]*$/);
    check(products[id], id + ".webp");
}
assert.equal(Object.keys(birds).length, 100);
for (let id = 1; id <= 100; id++) check(birds[id], "birds/" + id + ".webp");
console.log("Verified checkout images for all park products and 100 birds.");
