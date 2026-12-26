/**
 * Wardrobe Regulars share one set of parts.
 *
 * A Regular is a head, a top, a bottom, shoes and four colours, on one body
 * and one skeleton; a park worker is Luna in a uniform. The shapes of every
 * choice live once in the shared kit (`/models/regulars/kit.glb`, built by
 * `tasks/regulars`), and a look is drawn by naming its choices and colours.
 * That is what lets every Regular on screen be drawn together, and what
 * will let a visitor change clothes: a new look is a new recipe, never a
 * new file.
 *
 * The names, numbers and colours below are the wardrobe page's own.
 *
 * tokens-ok-file: the Regulars' own colours, paint for 3D characters
 */

export const REGULAR_TOPS = [
    "Camp shirt",
    "Mock neck",
    "Box tee",
    "Ringer",
] as const;
export const REGULAR_BOTTOMS = [
    "Culottes",
    "Cropped",
    "Bermudas",
    "Track shorts",
] as const;
export const REGULAR_SHOES = [
    "Canvas",
    "Chrome",
    "Blacktop",
    "Slip-on",
] as const;
/** Uniforms: a hat or apron over the outfit, and a print on the shirt. */
export const REGULAR_ROLES = ["Entrance", "Lemonade", "Boats"] as const;
export type RegularRole = (typeof REGULAR_ROLES)[number];

export const REGULAR_NAMES = [
    "Haze",
    "Orbit",
    "Summer",
    "Lime",
    "Orange",
    "Lemon",
    "Tide",
    "Lumen",
    "Ember",
    "Luna",
] as const;
export type RegularName = (typeof REGULAR_NAMES)[number];

export interface RegularRecipe {
    name: string;
    /** 0 to 7: which head, with its own eyewear and ornaments. */
    head: number;
    /** 0 to 3, see REGULAR_TOPS, REGULAR_BOTTOMS and REGULAR_SHOES. */
    top: number;
    bottom: number;
    shoe: number;
    /** Six-digit sRGB hex, no hash. */
    skin: string;
    shirt: string;
    pants: string;
    kicks: string;
    role?: RegularRole;
}

/**
 * A whole character with a shape and a painted sheet of its own, carried in
 * the kit as one part so that it is drawn with everyone else.
 */
export interface RegularFigure {
    figure: string;
}

export type RegularLook = RegularRecipe | RegularFigure;

export function isRegularFigure(look: RegularLook): look is RegularFigure {
    return typeof (look as RegularFigure).figure === "string";
}

// head, skin, shirt, pants, kicks, and the cut most of them wear throughout
const CHARACTERS: readonly (readonly [
    number,
    string,
    string,
    string,
    string,
    number
])[] = [
    [0, "f4eae0", "b1c4de", "373337", "fff9ef", 0],
    [1, "b48ff1", "2d2c49", "32304a", "c7c3c1", 1],
    [2, "f42a76", "fffaf2", "202e56", "232229", 3],
    [3, "c1dd2b", "39373a", "302d30", "2d2c31", 2],
    [3, "ff8121", "fff0d2", "354a3e", "f8f3e8", 0],
    [3, "ffde1f", "516cc6", "f1e4c8", "f7f5ec", 3],
    [4, "1646ed", "f5e7d1", "1d2841", "282a36", 2],
    [5, "ffe18b", "23222d", "344950", "fff3d7", 2],
    [6, "ff7137", "fff2d8", "302d35", "ac3222", 3],
    [7, "f5eac5", "353656", "282842", "f5eddd", 1],
];
// top, bottom, shoe for those who mix cuts
const MIXED: Partial<Record<RegularName, readonly [number, number, number]>> = {
    Luna: [1, 1, 0],
    Ember: [3, 1, 0],
    Lumen: [2, 0, 0],
    Tide: [2, 1, 3],
    Orange: [2, 1, 0],
    Lemon: [0, 2, 0],
};
// top, bottom, shoe, shirt, pants, kicks of Luna's three uniforms
const UNIFORMS: Record<
    RegularRole,
    readonly [number, number, number, string, string, string]
> = {
    Entrance: [1, 1, 2, "b62135", "292739", "232332"],
    Lemonade: [3, 0, 0, "fffaea", "27584e", "efb638"],
    Boats: [2, 2, 3, "fffcee", "273c6a", "e54432"],
};

/** One of the ten named Regulars. */
export function regularRecipe(name: RegularName): RegularRecipe {
    const row = CHARACTERS[REGULAR_NAMES.indexOf(name)];
    if (!row) throw new Error("Unknown Regular");
    const [head, skin, shirt, pants, kicks, cut] = row;
    const [top, bottom, shoe] = MIXED[name] ?? [cut, cut, cut];
    return { name, head, top, bottom, shoe, skin, shirt, pants, kicks };
}

/** Luna at work: one of the park's three uniforms. */
export function regularUniform(role: RegularRole): RegularRecipe {
    const uniform = UNIFORMS[role];
    if (!uniform) throw new Error("Unknown uniform");
    const [top, bottom, shoe, shirt, pants, kicks] = uniform;
    return {
        ...regularRecipe("Luna"),
        top,
        bottom,
        shoe,
        shirt,
        pants,
        kicks,
        role,
    };
}

/** Whether a recipe names choices and colours the kit can draw. */
export function isRegularRecipe(value: unknown): value is RegularRecipe {
    const recipe = value as RegularRecipe;
    const whole = (n: unknown, count: number) =>
        Number.isInteger(n) && (n as number) >= 0 && (n as number) < count;
    return (
        !!recipe &&
        whole(recipe.head, 8) &&
        whole(recipe.top, 4) &&
        whole(recipe.bottom, 4) &&
        whole(recipe.shoe, 4) &&
        [recipe.skin, recipe.shirt, recipe.pants, recipe.kicks].every(
            (colour) =>
                typeof colour === "string" && /^[a-f0-9]{6}$/i.test(colour)
        ) &&
        (recipe.role === undefined || REGULAR_ROLES.includes(recipe.role))
    );
}

/**
 * The wardrobe looks in `/models/regulars/`. Players with their own builds
 * and bind poses use their own files. The wardrobe files stay too:
 * they are what anything that cannot draw from the kit loads, and each one
 * is exactly its look drawn from the kit (`tasks/regulars` checks that).
 */
export const REGULAR_FILES: Readonly<Record<string, RegularLook>> = {
    ...Object.fromEntries(
        REGULAR_NAMES.map((name) => [name.toLowerCase(), regularRecipe(name)])
    ),
    "luna-entrance": regularUniform("Entrance"),
    "luna-lemonade": regularUniform("Lemonade"),
    "luna-boats": regularUniform("Boats"),
    pip: { figure: "Pip" },
};

const FILE = /^\/models\/regulars\/([a-z-]+)\.vrm$/;

/**
 * The look of a Regular's avatar address, or null for any other avatar.
 * Only the plain address counts: one with a query or a fragment is taken
 * as a file like any other, which is how a file and its look can be put
 * side by side.
 */
export function regularLookOf(
    url: string | null | undefined
): RegularLook | null {
    if (!url) return null;
    let path = url;
    if (!url.startsWith("/")) {
        try {
            const parsed = new URL(url);
            // An uploaded avatar on another host may share the same path.
            if (
                parsed.search ||
                parsed.hash ||
                parsed.username ||
                parsed.password ||
                (parsed.origin !== "https://oncyber.com" &&
                    parsed.origin !== "https://oncyber.io" &&
                    (typeof window === "undefined" ||
                        parsed.origin !== window.location.origin))
            )
                return null;
            path = parsed.pathname;
        } catch {
            return null;
        }
    }
    const file = FILE.exec(path)?.[1];
    return file && Object.prototype.hasOwnProperty.call(REGULAR_FILES, file)
        ? REGULAR_FILES[file]
        : null;
}

/** One name for a look: equal looks draw from the same row of colours. */
export function regularLookKey(look: RegularLook): string {
    if (isRegularFigure(look)) return "figure:" + look.figure;
    return [
        look.head,
        look.top,
        look.bottom,
        look.shoe,
        look.skin,
        look.shirt,
        look.pants,
        look.kicks,
        look.role || "",
    ]
        .join(":")
        .toLowerCase();
}
