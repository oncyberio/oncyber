// The players' clothes can be put in other colours from clothes.png alone, so
// that picture must stay in step with the avatars it was made with.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { CLOTHES, CLOTHES_BOX, SHEET, dyeClothes, hex, tone } from "./dye.mjs";
import { readPng } from "./figure.mjs";

const MODELS = new URL(
    "../../../frontend/public/models/regulars/",
    import.meta.url
);

/** Every avatar in the players' clothes: its name, colours and sheet. */
const players = fs
    .readdirSync(MODELS)
    .filter((name) => name.endsWith(".vrm"))
    .map((name) => {
        const file = fs.readFileSync(new URL(name, MODELS));
        const size = file.readUInt32LE(12);
        const json = JSON.parse(file.toString("utf8", 20, 20 + size));
        const about = json.extras?.regulars;
        if (!about?.player) return null;
        const view = json.bufferViews[json.images[0].bufferView];
        const from = 28 + size + (view.byteOffset ?? 0);
        return {
            name,
            own: about.clothes,
            sheet: readPng(file.subarray(from, from + view.byteLength)),
        };
    })
    .filter(Boolean);
const clothes = readPng(fs.readFileSync(new URL("clothes.png", MODELS)));

/** The furthest apart two sheets are, where `where` says so. */
function apart(one, other, where = () => true) {
    let most = 0;
    for (let i = 0; i < one.data.length; i++) {
        const texel = i >> 2;
        if (!where(texel % one.width, (texel / one.width) | 0)) continue;
        most = Math.max(most, Math.abs(one.data[i] - other.data[i]));
    }
    return most;
}
const copy = (sheet) => ({ ...sheet, data: sheet.data.slice() });

test("the clothes are where the rule looks for them", () => {
    assert.ok(players.length > 0);
    assert.equal(clothes.width, CLOTHES_BOX.width);
    assert.equal(clothes.height, CLOTHES_BOX.height);
    for (const { sheet } of players) {
        assert.equal(sheet.width, SHEET.width);
        assert.equal(sheet.height, SHEET.height);
    }
});

for (const { name, own, sheet } of players) {
    test(`${name}: its own colours give the sheet it came with`, () => {
        // Two steps of 255 are the grain that keeps soft light from banding.
        assert.ok(apart(dyeClothes(copy(sheet), clothes, own), sheet) <= 2);
    });

    test(`${name}: another shirt leaves everything else alone`, () => {
        const shirt = "#1d4ed8";
        const blue = dyeClothes(copy(sheet), clothes, { ...own, shirt });
        const jersey = (x, y) => x < CLOTHES_BOX.width && y < CLOTHES_BOX.pants;
        const ramp = (x, y) => y >= SHEET.height - 64 && x < 96;
        assert.ok(apart(blue, sheet, jersey) > 100);
        const rest = (x, y) => !jersey(x, y) && !ramp(x, y);
        assert.ok(apart(blue, sheet, rest) <= 2);
    });
}

test("a dye at its own shade is the dye itself", () => {
    for (const colour of Object.values(CLOTHES))
        assert.deepEqual(tone(hex(colour), 1), hex(colour));
});
