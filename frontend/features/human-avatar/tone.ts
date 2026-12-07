/**
 * Skin's colour from what it holds. Light that goes into skin and comes
 * back loses some of each colour to melanin (which browns, most in blue)
 * and to blood (which reddens, most in green). The numbers were fitted
 * by eye to fair and dark skin. Shared by the shader and the baker.
 */
export interface SkinLook {
    /** Brow and scalp hair's colour, linear. */
    hair: [number, number, number];
    /** How full the brows are, 0 to 1. */
    brows: number;
    /** 0 the fairest skin, 1 the darkest. */
    melanin: number;
    /** Blood under the skin: 0 pale, 1 flushed. */
    blood: number;
    /** How strong the fine relief is. */
    relief: number;
    /** Oil: 0 matte, 1 shiny. */
    oil: number;
}

export const SKIN_DEFAULT: SkinLook = {
    hair: [0.035, 0.022, 0.014],
    brows: 0.8,
    melanin: 0.22,
    blood: 0.45,
    relief: 1,
    oil: 0.45,
};

export const ABSORB = {
    base: [0.1, 0.2, 0.42] as [number, number, number],
    melanin: [2.2, 2.75, 3.1] as [number, number, number],
    blood: [0.1, 0.85, 0.75] as [number, number, number],
};

/** Linear colour of skin holding this much melanin and blood. */
export function skinTone(
    melanin: number,
    blood: number
): [number, number, number] {
    return [0, 1, 2].map((c) =>
        Math.exp(
            -(
                ABSORB.base[c] +
                ABSORB.melanin[c] * melanin +
                ABSORB.blood[c] * blood
            )
        )
    ) as [number, number, number];
}

/** A linear value as the 0 to 255 step an sRGB picture stores. */
export function toSrgb8(v: number): number {
    const c = Math.min(1, Math.max(0, v));
    const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(s * 255);
}
