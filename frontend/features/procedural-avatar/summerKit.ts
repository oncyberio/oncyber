/**
 * An avatar a visitor makes in Summer's style: Summer's own body, its
 * round head floating above the collar, with a choice of head, shades,
 * sleeves, legs and print, and a colour for each part of it. Kept free of
 * the code that builds it (`summer/`), so the picker can show the choices
 * without loading it.
 *
 * Every choice is a whole number, and the whole avatar is written in its
 * address (`/avatars/procedural/summer?kit=1.<choices>.<colours>`), so it
 * is saved as any avatar is, and everyone who sees it builds the same one.
 */

/** Summer's model, which every Summer-style avatar is made from. */
export const SUMMER_MODEL_URL = "/models/summer_unlit_fixed_scaled.vrm";

/** Colours every part can be: Summer's own among them. */
export const SUMMER_COLOURS = [
    { name: "Summer pink", colour: "#d32a63" },
    { name: "Red", colour: "#e0352b" },
    { name: "Orange", colour: "#f07a1a" },
    { name: "Yellow", colour: "#f4c81e" },
    { name: "Lime", colour: "#8fd13a" },
    { name: "Green", colour: "#1f9a52" },
    { name: "Teal", colour: "#139c99" },
    { name: "Sky", colour: "#43b2ec" },
    { name: "Blue", colour: "#115ac1" },
    { name: "Navy", colour: "#10172f" },
    { name: "Purple", colour: "#7a3ccf" },
    { name: "Lilac", colour: "#c39cee" },
    { name: "White", colour: "#f4f5e6" },
    { name: "Grey", colour: "#bcbcbc" },
    { name: "Brown", colour: "#7a4a2a" },
    { name: "Black", colour: "#050405" },
];

/** The parts with a shape to choose, and their shapes, Summer's first. */
export const SUMMER_SHAPES = {
    /** Rays round the head. */
    head: ["Sun", "Round", "Blaze", "Crown"],
    shades: ["Classic", "Round", "Visor", "Slim", "Heart", "None"],
    /** What is drawn on the lenses. */
    marks: ["Crosses", "Dots", "Plain"],
    sleeves: ["Short", "Long"],
    legs: ["Shorts", "Trousers"],
    /** On the front of the tee. */
    print: ["Flames", "None"],
} as const;

/** The parts with a colour of their own. */
export const SUMMER_PAINTS = [
    "skin",
    "tee",
    "lines",
    "bottoms",
    "socks",
    "stripes",
    "shoes",
    "lens",
    "mark",
] as const;

export type SummerShape = keyof typeof SUMMER_SHAPES;
export type SummerPaint = (typeof SUMMER_PAINTS)[number];
export type SummerKit = Record<SummerShape | SummerPaint, number>;

/** What each choice is called in the picker. */
export const SUMMER_LABELS: Record<SummerShape | SummerPaint, string> = {
    head: "Head",
    shades: "Shades",
    marks: "Marks",
    sleeves: "Sleeves",
    legs: "Legs",
    print: "Print",
    skin: "Skin",
    tee: "Tee",
    lines: "Lines",
    bottoms: "Bottoms",
    socks: "Socks",
    stripes: "Stripes",
    shoes: "Shoes",
    lens: "Lenses",
    mark: "Marks",
};

const colourAt = (name: string) =>
    SUMMER_COLOURS.findIndex((entry) => entry.name === name);

/** Summer as drawn. */
export function summerDefault(): SummerKit {
    return {
        head: 0,
        shades: 0,
        marks: 0,
        sleeves: 0,
        legs: 0,
        print: 0,
        skin: colourAt("Summer pink"),
        tee: colourAt("White"),
        lines: colourAt("Blue"),
        bottoms: colourAt("Navy"),
        socks: colourAt("Grey"),
        stripes: colourAt("Blue"),
        shoes: colourAt("Black"),
        lens: colourAt("Black"),
        mark: colourAt("White"),
    };
}

/** The order the address writes them in. */
const FIELDS = [
    ...(Object.keys(SUMMER_SHAPES) as SummerShape[]),
    ...SUMMER_PAINTS,
];
const limitOf = (field: SummerShape | SummerPaint) =>
    field in SUMMER_SHAPES
        ? SUMMER_SHAPES[field as SummerShape].length - 1
        : SUMMER_COLOURS.length - 1;

const VERSION = 1;

/** The `kit` value of an avatar's address. */
export function summerCode(kit: SummerKit) {
    return [VERSION, ...FIELDS.map((field) => kit[field])].join(".");
}

/**
 * The choices an address's `kit` value makes, each held within its range;
 * null if it is not one.
 */
export function readSummerCode(
    code: string | null | undefined
): SummerKit | null {
    if (!code) return null;
    const parts = code.split(".").map(Number);
    if (parts[0] !== VERSION || parts.length !== FIELDS.length + 1) return null;
    if (!parts.every(Number.isInteger)) return null;
    const kit = summerDefault();
    FIELDS.forEach((field, i) => {
        kit[field] = Math.min(limitOf(field), Math.max(0, parts[i + 1]));
    });
    return kit;
}

/** The choices that change its shape: two kits alike in these are one mesh. */
export function summerShapeKey(kit: SummerKit) {
    return [kit.head, kit.shades, kit.marks].join(".");
}
