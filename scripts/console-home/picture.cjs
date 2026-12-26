// A game's wide picture for Home's screen, from one 3456 x 960 original.
//   node picture.cjs <original> <game id>
//   node picture.cjs <original> <game id> --card left,top,width,height <out.jpg>
// The first makes both files Home loads. The second cuts the game's own
// 1280 x 720 card from the same original (under 512 KB, as publishing asks).
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const [from, id, option, area, card] = process.argv.slice(2);
const folder = path.join(
    __dirname,
    "../../frontend/public/console-home/screens"
);
const LARGEST = 500e3;

async function screens() {
    const full = path.join(folder, `${id}.webp`);
    const small = path.join(folder, `${id}-2048.webp`);
    if (fs.statSync(from).size > LARGEST || !/\.webp$/.test(from))
        await sharp(from).webp({ quality: 74, effort: 6 }).toFile(full);
    else fs.copyFileSync(from, full);
    await sharp(from)
        .resize(2048)
        .webp({ quality: 80, effort: 6 })
        .toFile(small);
    return [full, small];
}

async function cut() {
    const [left, top, width, height] = area.split(",").map(Number);
    await sharp(from)
        .extract({ left, top, width, height })
        .resize(1280, 720)
        .jpeg({ quality: 88, mozjpeg: true })
        .toFile(card);
    return [card];
}

(async () => {
    for (const file of await (option === "--card" ? cut() : screens())) {
        const { width, height } = await sharp(file).metadata();
        console.log(file, `${width}x${height}`, fs.statSync(file).size);
    }
})();
