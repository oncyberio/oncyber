/**
 * The kit Summer-style avatars are made from: Summer's own model and
 * picture, and a map of that picture (`/models/summer-kit.png`, written by
 * `tasks/summer-kit`) that says what each of its pixels is, so the picture
 * can be painted again in other colours with Summer's brushwork kept.
 *
 * Each pixel of the map holds:
 *
 * - two parts of the avatar (`SLOT`), one in each half of its first byte:
 *   the pixel is a mix of their colours, as a stroke's soft edge is;
 * - how far it is mixed towards the second, in its second byte;
 * - its shading, in its third: how much darker or lighter than that mix
 *   the painter made it (`shade`), so a fold or a highlight stays one;
 * - in its fourth, 255 if the map says what it is, 0 if nothing on the
 *   avatar shows it.
 *
 * Painted again in Summer's own colours, every pixel is Summer's.
 */

/** The parts of the picture with a colour of their own. */
export const SLOT = {
    /** Head, rays and hands. */
    SKIN: 0,
    /** Arms between sleeve and hand: skin, or the tee for long sleeves. */
    ARM: 1,
    /** Legs between shorts and socks: skin, or the bottoms for trousers. */
    LEG: 2,
    TEE: 3,
    /** The painted lines round the tee's edges. */
    LINES: 4,
    BOTTOMS: 5,
    SOCKS: 6,
    STRIPES: 7,
    SHOES: 8,
    LENS: 9,
    /** Marks on shades made for the avatar. */
    MARK: 10,
    /** The crosses painted on Summer's own shades. */
    PAINTED_MARK: 11,
    /** The print on the tee: Summer's, or the tee where there is none. */
    PRINT: 12,
} as const;
export const SLOTS = 13;

export type Rgb = [number, number, number];

/** A colour for each slot, or null for one painted as Summer is. */
export type SlotColours = (Rgb | null)[];

/**
 * A colour shaded: darker towards black below 1, lighter towards white
 * above it, as Summer's painter shaded each colour.
 */
export function shade(colour: number, by: number) {
    return by <= 1 ? colour * by : colour + (255 - colour) * (by - 1);
}

/** The third byte of a map's pixel as the shading it stands for. */
export const shadeOf = (byte: number) => (byte / 255) * 2;
export const shadeByte = (by: number) =>
    Math.round((Math.max(0, Math.min(2, by)) / 2) * 255);

/**
 * Paint the picture again: each pixel of `out` from the map's pixel and
 * the colour of its parts, or Summer's own pixel where every part it is
 * made of keeps Summer's colour. `print` keeps Summer's print; without it
 * the print is the tee. All three are RGBA, the same size.
 */
export function paintSummer(
    map: Uint8Array | Uint8ClampedArray,
    original: Uint8Array | Uint8ClampedArray,
    colours: SlotColours,
    print: boolean,
    out: Uint8Array | Uint8ClampedArray = new Uint8Array(map.length)
) {
    const tee = colours[SLOT.TEE];
    for (let i = 0; i < map.length; i += 4) {
        let a = map[i] & 15;
        const b = map[i] >> 4;
        if (map[i + 3] === 0 || (a === SLOT.PRINT && print)) {
            out[i] = original[i];
            out[i + 1] = original[i + 1];
            out[i + 2] = original[i + 2];
            out[i + 3] = 255;
            continue;
        }
        // The print taken off: the tee as it is under it.
        const printed = a === SLOT.PRINT;
        if (printed) a = SLOT.TEE;
        const first = printed ? tee : colours[a];
        const second = colours[b];
        if (!first && !second && !printed) {
            out[i] = original[i];
            out[i + 1] = original[i + 1];
            out[i + 2] = original[i + 2];
            out[i + 3] = 255;
            continue;
        }
        const from = first ?? SUMMER_SLOT_COLOURS[a];
        const to = second ?? SUMMER_SLOT_COLOURS[b];
        const t = map[i + 1] / 255;
        const by = shadeOf(map[i + 2]);
        for (let c = 0; c < 3; c++)
            out[i + c] = Math.round(shade(from[c] + (to[c] - from[c]) * t, by));
        out[i + 3] = 255;
    }
    return out;
}

/**
 * Each slot's colour in Summer's picture, as the map was made against:
 * where one part of a pixel is repainted and the other is not, the other
 * is this.
 */
export const SUMMER_SLOT_COLOURS: Rgb[] = [
    [211, 40, 99], // SKIN
    [212, 42, 102], // ARM
    [209, 36, 99], // LEG
    [244, 245, 230], // TEE
    [17, 90, 193], // LINES
    [16, 23, 47], // BOTTOMS
    [188, 188, 188], // SOCKS
    [2, 90, 194], // STRIPES
    [12, 11, 13], // SHOES
    [5, 4, 5], // LENS
    [244, 245, 230], // MARK
    [229, 229, 229], // PAINTED_MARK
    [244, 245, 230], // PRINT, read as the tee
];

/** What `tasks/summer-kit` writes beside the map. */
export interface SummerKitData {
    version: 1;
    /** The map's width and height, Summer's picture's. */
    size: number;
    /**
     * Which piece of Summer each triangle of its mesh is, one letter a
     * triangle in the mesh's order: `t` torso, `a` arm, `h` head, `r` ray,
     * `s` shades, `l` leg, `f` shoe.
     */
    pieces: string;
    /**
     * Shoes are painted from a strip of the map: for each corner of each
     * shoe triangle, in order, where on the map it is (u, v).
     */
    shoeUvs: number[];
    /** Where on the map plain colours are, for pieces made here (u, v). */
    swatches: { lens: [number, number]; mark: [number, number] };
    /** The head, in the mesh's own space. */
    head: { centre: [number, number, number]; radius: number };
    /** Summer's shades: their front, and the middle of each lens. */
    shades: {
        front: number;
        lenses: [[number, number, number], [number, number, number]];
        /** How high and wide the shades are. */
        top: number;
        bottom: number;
        width: number;
    };
}
