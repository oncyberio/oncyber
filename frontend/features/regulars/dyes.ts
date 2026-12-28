/**
 * The colours of a Regular.
 *
 * A recipe names four colours; the wardrobe turns them into sixteen dyes,
 * one per kind of surface (skin, shirt, laces, ...). A dye is a colour and
 * a strength: how much the surface's shade (folds of the fabric, the soft
 * shading of a head) moves that colour. Strength 0 is the one exception, a
 * surface that glows through a gradient of its own (Ember's flame).
 *
 * `regularTone` is the rule that turns a dye and a shade into the colour on
 * screen. The avatar files hold this rule baked into a picture per avatar;
 * drawn from the kit, the same rule runs for each pixel instead.
 *
 * tokens-ok-file: the Regulars' own colours, paint for 3D characters
 */
import type { RegularRecipe, RegularRole } from "./recipes";

/** What each of a look's sixteen dyes colours, in order. */
export const REGULAR_DYES = [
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
] as const;

/** r, g, b and strength, each 0 to 255. */
export type RegularDye = [number, number, number, number];

// leaf2, metal, button and stripe of each uniform
const UNIFORM_DYES: Record<RegularRole, readonly string[]> = {
    Entrance: ["641432", "f9c954", "fff7e6", "f67458"],
    Lemonade: ["27816e", "ffbe0a", "fff6da", "145238"],
    Boats: ["223d72", "ffc554", "fffdee", "dd3226"],
};

/** The sixteen dyes of a recipe, in the order of REGULAR_DYES. */
export function regularDyes(recipe: RegularRecipe): RegularDye[] {
    const { head, skin, shirt, pants, kicks, role } = recipe;
    for (const colour of [skin, shirt, pants, kicks])
        if (!/^[a-f0-9]{6}$/i.test(colour))
            throw new Error("Use six-digit sRGB hex");
    const trim = [shirt, shirt, shirt, head === 6 ? "ac3222" : "184de5"][
        recipe.top
    ];
    const [leaf2, metal, button, stripe] = (role && UNIFORM_DYES[role]) || [];
    return [
        skin,
        head === 7 ? "f9ebc0" : head === 5 ? "ffe38c" : "82be24",
        leaf2 || "b9d629",
        head === 7 ? "1c1b30" : head === 6 ? "251b22" : "211f20",
        "19171b",
        head === 7
            ? "fff2bd"
            : head === 6
            ? "ffedc0"
            : head === 5
            ? "fff69e"
            : "fffaf7",
        metal || "d5d1cf",
        shirt,
        role === "Lemonade" ? "fab832" : trim,
        button || "fdfbf5",
        pants,
        "fff7ec",
        stripe || (head === 6 ? "ac3222" : "2055da"),
        kicks,
        recipe.shoe === 1 ? "a7a29f" : "222129",
        recipe.shoe === 2 ? "605e63" : "fffaf9",
    ].map((colour, index) => {
        let strength = 255;
        // Two heads are lamps: their own light flattens the shade on them.
        if (head === 6) {
            if (index === 1) strength = 0;
            if (index === 0) strength = 196;
            if (index >= 7) strength = 211;
        }
        if (head === 5) {
            if (index === 0) strength = 143;
            else if (index >= 7 && index <= 10) strength = 156;
            else if (index > 10) strength = 194;
        }
        return [
            parseInt(colour.slice(0, 2), 16),
            parseInt(colour.slice(2, 4), 16),
            parseInt(colour.slice(4, 6), 16),
            strength,
        ] as RegularDye;
    });
}

/** Shade 1 leaves a dye as it is; the fabric sheet stores it as this. */
export const REGULAR_SHADE_ONE = 128;

/**
 * The colour of a dye under a shade, as sRGB 0 to 255 (not rounded).
 * Below 1 the dye darkens toward a deep blue-black; above 1 it lifts
 * toward a warm white.
 */
export function regularTone(
    dye: readonly number[],
    shade: number
): [number, number, number] {
    if (dye[3] === 0) {
        const t = Math.max(0, Math.min(1, shade - 0.27));
        return [
            Math.min(255, 237 + 50 * t),
            Math.min(255, 48 + 154 * t),
            Math.min(255, 27 + 57 * t * t),
        ];
    }
    const s = dye[3] === 255 ? shade : 1 + (shade - 1) * (dye[3] / 255);
    const low = Math.min(s, 1);
    const high = Math.max(s - 1, 0);
    const deep = [7, 7, 13];
    return [0, 1, 2].map((channel) =>
        Math.min(
            255,
            dye[channel] * low +
                high * (dye[channel] * 0.79 + 50) +
                (1 - low) * deep[channel]
        )
    ) as [number, number, number];
}
