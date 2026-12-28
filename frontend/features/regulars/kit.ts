/**
 * The Regulars kit: every part of every choice, in one mesh.
 *
 * `/models/regulars/kit.glb` holds the union of all parts on the Regulars'
 * one skeleton. Each vertex says which part it belongs to: a slot (head,
 * top, ...) and a choice of that slot. A look is one choice per slot, and
 * a vertex is drawn when its look's choice for the vertex's slot is the
 * vertex's own. So one mesh, drawn once with many instances, shows any
 * mix of Regulars: each instance wears its own choices and colours.
 *
 * This file is the kit's table and the arithmetic of a look. It does not
 * load or draw anything. The format is described in
 * `tasks/regulars/README.md`, with the tool that builds the kit.
 */
import { regularDyes, REGULAR_DYES } from "./dyes";
import { isRegularFigure, REGULAR_ROLES, type RegularLook } from "./recipes";

export const REGULARS_KIT_URL = "/models/regulars/kit.glb";

/** What a look chooses, in the order of a part's slot number. */
export const REGULAR_SLOTS = [
    "body",
    "head",
    "top",
    "bottom",
    "shoe",
    "role",
    "figure",
] as const;
/** The choice that no part has: a slot the look leaves empty. */
export const REGULAR_NOTHING = 255;

export interface RegularsKitPart {
    label: string;
    slot: number;
    variant: number;
    /** First vertex and count, as the kit file stores them. */
    vertices: [number, number];
    indices: [number, number];
    min: [number, number, number];
    max: [number, number, number];
    panels: { key: string; at: number[]; dye: number; cell: number }[];
    paint?: number[];
}

/** `extras.regulars` of the kit's mesh. */
export interface RegularsKit {
    kit: number;
    slots: string[];
    dyes: string[];
    sheet: {
        width: number;
        height: number;
        columns: number;
        rows: number;
        fabric: string;
        prints: string;
        printHeight: number;
        paint: string;
    };
    /** The dye value of a vertex that reads the painted sheet instead. */
    painted: number;
    figures: Record<string, number>;
    parts: RegularsKitPart[];
}

/** Whether this is a kit this code can draw. */
export function isRegularsKit(value: unknown): value is RegularsKit {
    const kit = value as RegularsKit;
    return (
        !!kit &&
        kit.kit === 1 &&
        Array.isArray(kit.parts) &&
        Array.isArray(kit.slots) &&
        REGULAR_SLOTS.every((slot, index) => kit.slots[index] === slot) &&
        Array.isArray(kit.dyes) &&
        REGULAR_DYES.every((dye, index) => kit.dyes[index] === dye) &&
        !!kit.sheet &&
        kit.sheet.columns === 2 &&
        kit.sheet.rows === 2 &&
        kit.painted === 255 &&
        !!kit.figures
    );
}

/**
 * A look's choice in each slot (see REGULAR_SLOTS), or null when the kit
 * cannot draw it: a figure it does not hold.
 */
export function regularChoices(
    look: RegularLook,
    kit: Pick<RegularsKit, "figures">
): number[] | null {
    if (isRegularFigure(look)) {
        const figure = kit.figures[look.figure];
        if (!figure) return null;
        const none = REGULAR_NOTHING;
        return [none, none, none, none, none, 0, figure];
    }
    return [
        0,
        look.head,
        look.top,
        look.bottom,
        look.shoe,
        look.role ? REGULAR_ROLES.indexOf(look.role) + 1 : 0,
        0,
    ];
}

/** The parts a look wears, by its choices. */
export function regularParts(
    choices: readonly number[],
    kit: Pick<RegularsKit, "parts">
) {
    return kit.parts.filter((part) => choices[part.slot] === part.variant);
}

/**
 * How tall a look stands at rest, in the kit's own units, from the lowest
 * to the highest point of what it wears. Each look is sized by its own
 * height, exactly as its avatar file is: a tall sprout does not make
 * everyone else smaller.
 */
export function regularHeight(
    choices: readonly number[],
    kit: Pick<RegularsKit, "parts">
) {
    let low = Infinity;
    let high = -Infinity;
    for (const part of regularParts(choices, kit)) {
        low = Math.min(low, part.min[1]);
        high = Math.max(high, part.max[1]);
    }
    return { low, high, height: high - low };
}

/**
 * The shade ramp of flat surfaces (a head, a sole, bare skin): in the last
 * 64 rows of a sheet, 96 texels wide, the shade rises evenly from 0 to
 * 1.32. A flat surface's vertices point into it at the shade they were
 * given; which dye they take is on the vertex. Part of kit format 1.
 */
export const REGULAR_RAMP = { rows: 64, width: 96, top: 1.32 } as const;

/**
 * The shade at a place on the ramp: `x` in texels from the sheet's left
 * edge, measured to texel centres (so u times the width, less a half).
 */
export function regularRampShade(x: number) {
    const last = REGULAR_RAMP.width - 1;
    return (Math.max(0, Math.min(last, x)) * REGULAR_RAMP.top) / last;
}

/** Texels in a look's row: sixteen dyes, then one choice per slot. */
export const REGULAR_LOOK_TEXELS = 32;
/** Where the choices start in a row. */
export const REGULAR_LOOK_CHOICES = 16;

/**
 * One look as a row of RGBA texels: its sixteen dyes, then its choice in
 * each slot (in red). This is all an instance needs to be drawn as that
 * look; a figure's dyes are unused and left empty.
 */
export function packRegularLook(
    look: RegularLook,
    kit: Pick<RegularsKit, "figures">
): Uint8Array | null {
    const choices = regularChoices(look, kit);
    if (!choices) return null;
    const row = new Uint8Array(REGULAR_LOOK_TEXELS * 4);
    if (!isRegularFigure(look))
        regularDyes(look).forEach((dye, index) => row.set(dye, index * 4));
    choices.forEach((choice, slot) => {
        row[(REGULAR_LOOK_CHOICES + slot) * 4] = choice;
        row[(REGULAR_LOOK_CHOICES + slot) * 4 + 3] = 255;
    });
    return row;
}
