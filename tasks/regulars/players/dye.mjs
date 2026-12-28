// The Regulars' colours: sixteen dyes, and one rule for how a dye looks in
// light and shadow. This file works in a page as well as here, and needs no
// other file, so a game can bring it along to put a player in the colours of
// a team while it runs:
//
//   dyeClothes(sheet, clothes, { shirt: "1d4ed8", trim: "ffffff" });
//
// `sheet` is the avatar's own picture and `clothes` is clothes.png, both as
// a canvas gives them (getImageData); `sheet` is changed. Colours left out
// are the ones in `CLOTHES`; the ones an avatar comes in are in its file,
// under extras.regulars.clothes. It works for every player in the jersey.

/** The sheet of an avatar, and the ramps of its dyes in the last rows. */
export const SHEET = { width: 1024, height: 896 };
export const RAMP = { top: SHEET.height - 64, width: 96, most: 1.32 };
/** The sixteen dyes, in the order of their ramps. */
export const DYES = [
    "skin",
    "leaf",
    "leaf2",
    "frame",
    "glass",
    "mark",
    "metal",
    "shirt",
    "trim",
    "button",
    "pants",
    "sock",
    "stripe",
    "kicks",
    "sole",
    "lace",
];
/** The colours the clothes come in: cloth, cords, logo and trousers. */
export const CLOTHES = {
    shirt: "2e2c33",
    trim: "e9e7e6",
    mark: "e9e7e6",
    pants: "2d2b32",
};
/** Where they are on the sheet: the jersey, and from `pants` the trousers. */
export const CLOTHES_BOX = { width: 704, height: 836, pants: 400 };

export const hex = (text) =>
    [0, 2, 4].map((at) =>
        parseInt(text.replace("#", "").slice(at, at + 2), 16)
    );

const DEEP = [7, 7, 13];
const lit = (dye, light) =>
    dye * Math.min(light, 1) + Math.max(light - 1, 0) * (dye * 0.79 + 50);
const byte = (x) => Math.min(255, Math.max(0, x));
/** The Regulars' colour rule: a dye at a shade (1 is the dye itself). */
export const tone = (dye, shade) =>
    DEEP.map((deep, i) =>
        byte(lit(dye[i], shade) + Math.max(1 - shade, 0) * deep)
    );
/** Folds that suit black are too strong on a colour: how much calmer they get. */
export const calmer = (dye) => 0.75 * Math.max(0, Math.max(...dye) / 255 - 0.2);
export const calm = (shade, much) => shade + (0.95 - shade) * much;

export function dyeClothes(sheet, clothes, colours = {}) {
    const dyes = Object.fromEntries(
        Object.entries(CLOTHES).map(([name, own]) => [
            name,
            hex(colours[name] ?? own),
        ])
    );
    const { shirt, trim, mark, pants } = dyes;
    const [to, from] = [sheet.data, clothes.data];
    for (let y = 0; y < clothes.height; y++) {
        const cloth = y < CLOTHES_BOX.pants ? shirt : pants;
        const much = calmer(cloth);
        for (let x = 0; x < clothes.width; x++) {
            // How much light cloth, cords and logo each give here.
            const at = (y * clothes.width + x) * 4;
            const a = (from[at] / 255) * RAMP.most;
            const b = (from[at + 1] / 255) * RAMP.most;
            const c = (from[at + 2] / 255) * RAMP.most;
            if (!(a + b + c)) continue;
            const left = Math.max(0, 1 - (b + c) / 0.93);
            const plain = a + (0.95 * left - a) * much;
            const dark = Math.max(0, 1 - plain - b - c);
            const put = (y * sheet.width + x) * 4;
            for (let i = 0; i < 3; i++)
                to[put + i] = byte(
                    lit(cloth[i], plain) +
                        lit(trim[i], b) +
                        lit(mark[i], c) +
                        dark * DEEP[i]
                );
        }
    }
    // The insides of the hems take their colour from the ramps.
    for (const [name, dye] of Object.entries(dyes))
        for (let x = 0; x < RAMP.width; x++) {
            const colour = tone(dye, (x * RAMP.most) / (RAMP.width - 1));
            for (let row = 0; row < 4; row++) {
                const y = RAMP.top + DYES.indexOf(name) * 4 + row;
                const put = (y * sheet.width + x) * 4;
                for (let i = 0; i < 3; i++) to[put + i] = colour[i];
            }
        }
    return sheet;
}
