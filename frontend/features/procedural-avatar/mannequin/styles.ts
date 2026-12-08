import * as THREE from "three/webgpu";
import type { MannequinStyle } from "./look";

/**
 * Aura: a smooth mannequin with a skin like an airbrushed aura, lavender
 * on the crown, coral in the face, orange and yellow down the chin and
 * neck, lilac and periwinkle on the shoulders and a breath of sage on the
 * chest; two wide almond eyes of white light, tilted a little; no other
 * feature. Its outline fades to white rather than darkening, and the
 * light hardly shapes it: the colours carry the look.
 *
 * Its palette is the colours of `aura.stops`; another palette is another
 * eight colours.
 */
export const AURA_STYLE: MannequinStyle = {
    id: "aura",
    name: "Aura",
    aura: {
        stops: [
            // Lavender and mauve over the crown, down to the brow.
            {
                colour: "#b8a2e6",
                at: "crown",
                offset: [0, -0.1, 0],
                reach: [0.7, 0.32],
            },
            // Pink and coral through the middle of the face.
            {
                colour: "#f4889a",
                at: "eyes",
                offset: [0, -0.08, 0.05],
                reach: [0.5, 0.2],
            },
            // Orange on the lower face.
            {
                colour: "#f79a5e",
                at: "mouth",
                offset: [0, 0.02, 0],
                reach: [0.42, 0.15],
            },
            // Warm yellow at the chin.
            {
                colour: "#f8cf63",
                at: "chin",
                offset: [0, -0.04, -0.03],
                reach: [0.32, 0.11],
            },
            // Orange again down the middle of the neck...
            { colour: "#f6a45c", at: "neck", reach: [0.16, 0.2] },
            // ...and yellow down its sides.
            {
                colour: "#f4d86e",
                at: "neck",
                offset: [0.17, -0.02, -0.2],
                reach: [0.16, 0.26],
            },
            // Lilac and pale periwinkle over the shoulders.
            {
                colour: "#b4b8f0",
                at: "shoulder",
                offset: [-0.1, 0, 0],
                reach: [0.55, 0.42],
            },
            // A faint sage green on the upper chest.
            {
                colour: "#c6d8b4",
                at: "chest",
                offset: [0, 0.08, 0],
                reach: [0.5, 0.3],
            },
        ],
        flat: 0.85,
        edge: "#ffffff",
        edgeGlow: 0.6,
    },
    eyes: {
        colour: "#ffffff",
        at: [0.19, 0],
        length: 0.2,
        height: 0.095,
        tilt: 10,
        glow: 0.08,
        glowStrength: 0.75,
    },
};

/** The characters there are on the mannequin, by id. */
export const MANNEQUIN_STYLES: Record<string, MannequinStyle> = {
    [AURA_STYLE.id]: AURA_STYLE,
};

/** A number from 0 to 1 that looks unrelated to the two it is made from. */
function chance(seed: number, salt: number) {
    let x = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
    x ^= Math.imul(salt + 1, 0xc2b2ae35);
    x ^= x >>> 15;
    x = Math.imul(x, 0x2c1b3c6d);
    x ^= x >>> 12;
    x = Math.imul(x, 0x297a2d39);
    x ^= x >>> 15;
    return (x >>> 0) / 4294967296;
}

/**
 * How far one visitor's palette may differ from its character's: the
 * whole palette turned round the colour wheel by up to this part of a
 * turn either way, each colour on its own by a fifth of that, all of it
 * a little more or less vivid; and the whole field slid up or down the
 * body by up to `AURA_DRIFT` head lengths.
 */
export const AURA_HUE_SPREAD = 0.05;
export const AURA_VIVID_SPREAD = 0.12;
export const AURA_DRIFT = 0.05;

function shifted(hex: string, hue: number, vivid: number) {
    const colour = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    colour.getHSL(hsl, THREE.SRGBColorSpace);
    colour.setHSL(
        (((hsl.h + hue) % 1) + 1) % 1,
        Math.min(1, Math.max(0, hsl.s * vivid)),
        hsl.l,
        THREE.SRGBColorSpace
    );
    return `#${colour.getHexString()}`;
}

/**
 * The same character a little different, for one visitor: its palette
 * turned, its colours a touch more or less vivid, its field slid up or
 * down. Only its look changes, so every visitor of it is the same mesh
 * and a crowd of them is drawn together. A whole-number `seed` always
 * gives the same visitor; 0 is the character as drawn.
 */
export function variedStyle(
    style: MannequinStyle,
    seed: number
): MannequinStyle {
    if (!seed) return style;
    const swing = (salt: number) => chance(seed, salt) * 2 - 1;
    const hue = swing(0) * AURA_HUE_SPREAD;
    const vivid = 1 + swing(1) * AURA_VIVID_SPREAD;
    const drift = swing(2) * AURA_DRIFT;
    return {
        ...style,
        aura: {
            ...style.aura,
            stops: style.aura.stops.map((stop, i) => {
                const [out, up, forward] = stop.offset ?? [0, 0, 0];
                return {
                    ...stop,
                    colour: shifted(
                        stop.colour,
                        hue + swing(10 + i) * AURA_HUE_SPREAD * 0.2,
                        vivid
                    ),
                    offset: [out, up + drift, forward],
                };
            }),
        },
    };
}
