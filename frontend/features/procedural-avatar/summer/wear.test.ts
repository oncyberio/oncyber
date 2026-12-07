/** @jest-environment node */
import * as THREE from "three/webgpu";
import { SUMMER_COLOURS, summerDefault, type SummerKit } from "../summerKit";
import { SLOT, type SummerKitData } from "./kit";
import { rgbOf, shapeSummer, slotColours } from "./wear";

const rgb = rgbOf;

test("palette colours are painted as their hex says, not made linear", () => {
    expect(rgbOf(0)).toEqual([0xd3, 0x2a, 0x63]);
    expect(rgbOf(SUMMER_COLOURS.length - 1)).toEqual([0x05, 0x04, 0x05]);
});

test("Summer as drawn keeps Summer's picture, but for what is made here", () => {
    const colours = slotColours(summerDefault());
    const kept = [
        SLOT.SKIN,
        SLOT.ARM,
        SLOT.LEG,
        SLOT.TEE,
        SLOT.LINES,
        SLOT.BOTTOMS,
        SLOT.SOCKS,
        SLOT.STRIPES,
        SLOT.PAINTED_MARK,
    ];
    for (const slot of kept) expect(colours[slot]).toBeNull();
    for (const slot of [SLOT.SHOES, SLOT.LENS, SLOT.MARK])
        expect(colours[slot]).not.toBeNull();
});

test("sleeves and legs take the tee's and the bottoms' colour", () => {
    const kit: SummerKit = {
        ...summerDefault(),
        sleeves: 1,
        legs: 1,
        tee: 1,
        bottoms: 2,
    };
    const colours = slotColours(kit);
    expect(colours[SLOT.ARM]).toEqual(rgb(1));
    expect(colours[SLOT.TEE]).toEqual(rgb(1));
    expect(colours[SLOT.LEG]).toEqual(rgb(2));
    expect(colours[SLOT.BOTTOMS]).toEqual(rgb(2));
});

test("without the print or Summer's shades, the tee and head are painted whole", () => {
    const colours = slotColours({
        ...summerDefault(),
        print: 1,
        shades: 2,
        marks: 1,
    });
    expect(colours[SLOT.TEE]).toEqual(rgb(summerDefault().tee));
    expect(colours[SLOT.SKIN]).toEqual(rgb(summerDefault().skin));
    // Other marks than crosses: Summer's painted ones go under the lens.
    expect(colours[SLOT.PAINTED_MARK]).toEqual(rgb(summerDefault().lens));
});

/** A stand-in for Summer's mesh: one triangle of each piece. */
function standIn(): [THREE.BufferGeometry, SummerKitData] {
    const pieces = "tsrrf";
    const geometry = new THREE.BufferGeometry();
    const centre = [0, 2.86, 0];
    const corners = [
        // torso
        [0, 1, 0, 0.1, 1, 0, 0, 1.1, 0],
        // shades
        [0, 2.86, -0.32, 0.1, 2.86, -0.32, 0, 2.9, -0.32],
        // a ray above the head, and one beside it
        [0, 3.2, 0, 0.05, 3.3, 0, -0.05, 3.3, 0],
        [0.4, 2.86, 0, 0.45, 2.9, 0, 0.45, 2.82, 0],
        // a shoe
        [0, 0, 0, 0.1, 0, 0, 0, 0.1, 0],
    ].flat();
    const count = corners.length / 3;
    geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(corners), 3)
    );
    geometry.setAttribute(
        "normal",
        new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    );
    geometry.setAttribute(
        "uv",
        new THREE.BufferAttribute(new Float32Array(count * 2), 2)
    );
    geometry.setAttribute(
        "skinIndex",
        new THREE.BufferAttribute(new Uint16Array(count * 4), 4)
    );
    geometry.setAttribute(
        "skinWeight",
        new THREE.BufferAttribute(new Float32Array(count * 4), 4)
    );
    geometry.setIndex([...Array(count).keys()]);
    const data: SummerKitData = {
        version: 1,
        size: 4,
        pieces,
        shoeUvs: [0.5, 0.5, 0.6, 0.5, 0.5, 0.6],
        swatches: { lens: [0.1, 0.01], mark: [0.2, 0.01] },
        head: { centre: centre as [number, number, number], radius: 0.3 },
        shades: {
            front: -0.32,
            lenses: [
                [-0.15, 2.86, -0.32],
                [0.15, 2.86, -0.32],
            ],
            top: 2.96,
            bottom: 2.7,
            width: 0.57,
        },
    } as SummerKitData;
    return [geometry, data];
}

const piecesLeft = (geometry: THREE.BufferGeometry, count: number) =>
    geometry.getIndex().array.length / 3 - count;

test("the head's choices leave, move or make its parts", () => {
    const [source, data] = standIn();
    const kept = (kit: Partial<SummerKit>) =>
        shapeSummer(source, data, { ...summerDefault(), ...kit }, 7);
    // Summer: all of it, nothing made but its painted crosses.
    expect(kept({}).getIndex().count).toBe(15);
    // Round: no rays.
    expect(kept({ head: 1 }).getIndex().count).toBe(9);
    // Crown: only the ray above.
    expect(kept({ head: 3 }).getIndex().count).toBe(12);
    // No shades at all: Summer's left out, none made.
    expect(kept({ shades: 5 }).getIndex().count).toBe(12);
    // Other shades: Summer's left out, these made and on the head bone.
    const round = kept({ shades: 1, marks: 2 });
    const made = piecesLeft(round, 4);
    expect(made).toBeGreaterThan(0);
    const last = round.getAttribute("position").count - 1;
    expect(round.getAttribute("skinIndex").getX(last)).toBe(7);
    expect(round.getAttribute("skinWeight").getX(last)).toBe(1);
    // The source is left as it was.
    expect(source.getIndex().count).toBe(15);
});

test("a blaze reaches further, and shoes are painted from the strip", () => {
    const [source, data] = standIn();
    const blaze = shapeSummer(source, data, { ...summerDefault(), head: 2 }, 0);
    const at = blaze.getAttribute("position");
    // The ray beside the head reaches 1.9 times as far past it.
    const out = Math.hypot(0.45, 0.04);
    expect(at.getX(10)).toBeCloseTo(
        ((0.3 + (out - 0.3) * 1.9) * 0.45) / out,
        4
    );
    expect(source.getAttribute("position").getX(10)).toBeCloseTo(0.45);
    const uv = blaze.getAttribute("uv");
    [uv.getX(12), uv.getY(12), uv.getX(14), uv.getY(14)].forEach((v, i) =>
        expect(v).toBeCloseTo([0.5, 0.5, 0.5, 0.6][i], 5)
    );
});

test("a kit made for another model is refused", () => {
    const [source, data] = standIn();
    expect(() =>
        shapeSummer(source, { ...data, pieces: "tsr" }, summerDefault(), 0)
    ).toThrow();
});
