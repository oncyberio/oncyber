/**
 * Clothes painted onto the body: where each garment covers the skin,
 * worked out on the resting body from its joints. A stopgap until real
 * garments are draped: the cloth follows the skin exactly.
 */
import type { PersonData } from "./person";

export type Colour = [number, number, number];

export interface Garment {
    /** Linear colour. */
    colour: Colour;
    /** 0 a smooth knit, 1 a coarse weave such as denim. */
    weave?: number;
}

export interface Outfit {
    top?: Garment & {
        /** How far down the arm the sleeve goes: 0 none, 1 the wrist. */
        sleeve: number;
        /** The neck opening's size (cm): about 9 a crew neck, 12 a scoop. */
        neck: number;
        /** How far below the hips the hem hangs (cm); below zero is cropped. */
        hem: number;
    };
    bottom?: Garment & {
        /** How far down the leg: 0 briefs, 0.4 shorts, 1 the ankle. */
        leg: number;
    };
    shoes?: Garment & { sole: Colour };
}

export const OUTFITS: Record<string, Outfit> = {
    tee: {
        top: { colour: [0.72, 0.72, 0.7], sleeve: 0.27, neck: 9, hem: 5 },
        bottom: { colour: [0.035, 0.06, 0.13], weave: 1, leg: 1 },
        shoes: { colour: [0.8, 0.8, 0.78], sole: [0.85, 0.85, 0.82] },
    },
    sweater: {
        top: {
            colour: [0.16, 0.05, 0.04],
            weave: 0.5,
            sleeve: 1,
            neck: 9.5,
            hem: 6,
        },
        bottom: { colour: [0.02, 0.02, 0.024], weave: 0.6, leg: 1 },
        shoes: { colour: [0.02, 0.018, 0.016], sole: [0.03, 0.03, 0.03] },
    },
    summer: {
        top: { colour: [0.75, 0.52, 0.12], sleeve: 0, neck: 11.5, hem: 2 },
        bottom: { colour: [0.42, 0.36, 0.26], weave: 0.4, leg: 0.42 },
        shoes: { colour: [0.5, 0.5, 0.5], sole: [0.8, 0.8, 0.78] },
    },
    sport: {
        top: { colour: [0.02, 0.02, 0.022], sleeve: 1, neck: 8.5, hem: 3 },
        bottom: { colour: [0.05, 0.05, 0.055], weave: 0.2, leg: 1 },
        shoes: { colour: [0.6, 0.08, 0.05], sole: [0.85, 0.85, 0.82] },
    },
};

export type Piece = "top" | "bottom" | "shoes" | "sole";

export interface Worn {
    piece: Piece;
    /** How far inside the garment's edge (cm). */
    inside: number;
}

/** Tells, for a place on the resting body, what covers it. */
export function wearer(data: PersonData, outfit: Outfit) {
    const at = (name: string) =>
        data.joints.find((j) => j.humanoid === name)?.at ?? [0, 0, 0];
    const hips = at("hips");
    const neck = at("neck");
    const shoulder = Math.abs(at("leftUpperArm")[0]);
    const wrist = Math.abs(at("leftHand")[0]);
    const armsFrom = shoulder + 1.5;
    const chest = at("upperChest")[1];
    const thigh = at("leftUpperLeg")[1];
    const ankle = at("leftFoot")[1];
    const collar = [0, neck[1] + 1.8, neck[2] + 1.3];
    return (x: number, y: number, z: number): Worn | null => {
        const side = Math.abs(x);
        const top = outfit.top;
        if (top) {
            const sleeveEnd =
                top.sleeve > 0
                    ? shoulder + top.sleeve * (wrist + 1 - shoulder)
                    : shoulder + 1;
            // Arms are held out level: beyond the shoulder and above
            // the chest is arm, anything else trunk.
            const arm = side > armsFrom && y > chest;
            let inside = arm ? sleeveEnd - side : y - (hips[1] - top.hem);
            if (!arm && top.sleeve <= 0)
                inside = Math.min(inside, sleeveEnd - side);
            inside = Math.min(
                inside,
                Math.hypot(x - collar[0], y - collar[1], z - collar[2]) -
                    top.neck
            );
            if (inside > 0) return { piece: "top", inside };
        }
        const bottom = outfit.bottom;
        if (bottom && y < hips[1] + 20) {
            const waist = hips[1] + 7;
            const end = thigh - 12 + bottom.leg * (ankle + 1.5 - (thigh - 12));
            const inside = Math.min(waist - y, y - end);
            if (inside > 0) return { piece: "bottom", inside };
        }
        const shoes = outfit.shoes;
        if (shoes && y < ankle + 2.2) {
            if (y < 1.9) return { piece: "sole", inside: 1.9 - y };
            return {
                piece: "shoes",
                inside: Math.min(ankle + 2.2 - y, y - 1.9),
            };
        }
        return null;
    };
}

/**
 * How far each body vertex stands off the skin under its clothes (cm),
 * one a source vertex: cloth has thickness, and shoes more.
 */
export function clothGap(data: PersonData, outfit: Outfit): Float32Array {
    const worn = wearer(data, outfit);
    const gap = new Float32Array(data.meta.nSrc);
    const thick = { top: 0.45, bottom: 0.55, shoes: 0.7, sole: 0.9 };
    for (let v = data.nHead; v < data.meta.nSrc; v++) {
        const w = worn(
            data.neutral[v * 3],
            data.neutral[v * 3 + 1],
            data.neutral[v * 3 + 2]
        );
        if (w) gap[v] = thick[w.piece] * Math.min(1, w.inside / 0.8);
    }
    return gap;
}
