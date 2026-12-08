import * as THREE from "three/webgpu";
import type { MannequinBase, MannequinPlace } from "./base";

/**
 * A character on the mannequin: the colours of its skin and its eyes.
 * Its skin is an aura, a field of colours each purest at a place on the
 * body and blurring into the next with no edge between them, as if
 * airbrushed. Its eyes are holes of light drawn on the featureless face.
 *
 * Lengths are in head lengths (crown to chin), so the same numbers suit
 * any mannequin.
 */
export interface MannequinStyle {
    id: string;
    name: string;
    aura: MannequinAura;
    eyes: MannequinEyes;
}

/** One colour of an aura, and where it is purest. */
export interface AuraStop {
    colour: string;
    /**
     * A place on the mannequin, and how far from it: [outwards, up,
     * forwards]. Outwards is the same on both sides.
     */
    at: MannequinPlace;
    offset?: [number, number, number];
    /**
     * How far it reaches before the colours round it take over: across
     * and round the body, and up and down it. One number is both.
     */
    reach: number | [number, number];
}

export interface MannequinAura {
    /** At most `AURA_STOPS`, in any order. */
    stops: AuraStop[];
    /**
     * How little the light shapes it, 0 to 1: at 0 it is shaded as a
     * lit, matte surface; at 1 it is its colours exactly, with no form.
     */
    flat: number;
    /**
     * The colour its outline fades to where the body turns from view, as
     * a soft glow rather than a dark edge, and how much, 0 to 1.
     */
    edge: string;
    edgeGlow: number;
}

/** Eyes that are holes of light: no iris, no pupil. */
export interface MannequinEyes {
    colour: string;
    /**
     * Each eye's middle: how far out from the middle of the face,
     * measured round it, and how far above the `eyes` place.
     */
    at: [number, number];
    /** Corner to corner, and how tall at the middle. */
    length: number;
    height: number;
    /** How far the outer corner is turned up, in degrees. */
    tilt: number;
    /** How far the glow round each eye reaches, and how bright it is. */
    glow: number;
    glowStrength: number;
}

/** Most stops an aura can have. */
export const AURA_STOPS = 8;

/**
 * A look as a row of a table the shader reads: cells of four numbers.
 * The first four are its outline and eyes; then two a stop, its colour
 * with how far it reaches across, then where it is purest (in metres on
 * the mannequin at rest, outwards counted on both sides) with how far it
 * reaches up and down.
 */
export const LOOK = {
    /** The colour the outline fades to, and how much. */
    edge: 0,
    /** The eyes' colour, and how bright their glow. */
    eyeColour: 1,
    /** Each eye's middle (out, up, on the head's wrapped face), half its length, half its height. */
    eye: 2,
    /** The eyes' tilt (radians), their glow's reach, the aura's flatness, how many stops. */
    misc: 3,
    stops: 4,
} as const;

/** Cells a row. */
export const LOOK_CELLS = LOOK.stops + AURA_STOPS * 2;
export const LOOK_SIZE = LOOK_CELLS * 4;

const linear = (hex: string) => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
};

/** A style's look on a mannequin, as a row of the table. */
export function lookRow(style: MannequinStyle, base: MannequinBase) {
    const row = new Float32Array(LOOK_SIZE);
    const unit = base.head.length;
    const put = (cell: number, values: number[]) => row.set(values, cell * 4);
    const { aura, eyes } = style;
    const within = (n: number) => Math.min(1, Math.max(0, n));
    put(LOOK.edge, [...linear(aura.edge), within(aura.edgeGlow)]);
    put(LOOK.eyeColour, [
        ...linear(eyes.colour),
        Math.max(0, eyes.glowStrength),
    ]);
    put(LOOK.eye, [
        eyes.at[0] * unit,
        base.places.eyes[1] + eyes.at[1] * unit,
        (eyes.length / 2) * unit,
        (eyes.height / 2) * unit,
    ]);
    const stops = aura.stops.slice(0, AURA_STOPS);
    put(LOOK.misc, [
        (eyes.tilt * Math.PI) / 180,
        Math.max(eyes.glow * unit, 1e-4),
        within(aura.flat),
        stops.length,
    ]);
    stops.forEach((stop, i) => {
        const place = base.places[stop.at];
        const [out, up, forward] = stop.offset ?? [0, 0, 0];
        const [wide, tall] =
            typeof stop.reach === "number"
                ? [stop.reach, stop.reach]
                : stop.reach;
        put(LOOK.stops + i * 2, [
            ...linear(stop.colour),
            Math.max(wide * unit, 1e-4),
        ]);
        put(LOOK.stops + i * 2 + 1, [
            Math.abs(place[0]) + out * unit,
            place[1] + up * unit,
            place[2] + forward * unit,
            Math.max(tall * unit, 1e-4),
        ]);
    });
    return row;
}

/**
 * The aura's colour at a point of the mannequin at rest, worked out as
 * the shader does (for tests and tools): each stop's hold on the point
 * falls off as a bell with how far it is from the stop in its reaches,
 * and the colours are mixed by those holds. Only the nearest stops count
 * far from every stop, so the colour never fades to nothing.
 */
export function auraAt(row: Float32Array, point: readonly number[]) {
    const count = row[LOOK.misc * 4 + 3];
    const q = [Math.abs(point[0]), point[1], point[2]];
    const far: number[] = [];
    for (let i = 0; i < count; i++) {
        const c = (LOOK.stops + i * 2) * 4;
        const wide = row[c + 3];
        const at = row.subarray(c + 4, c + 8);
        const d = [q[0] - at[0], q[1] - at[1], q[2] - at[2]];
        far.push(
            (d[0] * d[0] + d[2] * d[2]) / (wide * wide) +
                (d[1] * d[1]) / (at[3] * at[3])
        );
    }
    const nearest = Math.min(...far);
    const colour = [0, 0, 0];
    let total = 0;
    far.forEach((f, i) => {
        const hold = Math.exp(nearest - f);
        const c = (LOOK.stops + i * 2) * 4;
        for (let k = 0; k < 3; k++) colour[k] += row[c + k] * hold;
        total += hold;
    });
    return colour.map((c) => c / total);
}

/** A table of looks: one row a look, for a mesh's figures to pick from. */
export interface MannequinLooks {
    texture: THREE.DataTexture;
    capacity: number;
    set(row: number, style: MannequinStyle): void;
    dispose(): void;
}

export function createMannequinLooks(
    base: MannequinBase,
    capacity = 1
): MannequinLooks {
    const data = new Float32Array(LOOK_SIZE * capacity);
    const texture = new THREE.DataTexture(
        data,
        LOOK_CELLS,
        capacity,
        THREE.RGBAFormat,
        THREE.FloatType
    );
    texture.name = "mannequin-looks";
    texture.minFilter = texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return {
        texture,
        capacity,
        set(row, style) {
            if (!Number.isInteger(row) || row < 0 || row >= capacity)
                throw new RangeError(`The table has no row ${row}`);
            data.set(lookRow(style, base), row * LOOK_SIZE);
            texture.needsUpdate = true;
        },
        dispose() {
            texture.dispose();
        },
    };
}
