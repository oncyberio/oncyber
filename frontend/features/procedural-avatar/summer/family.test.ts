/** @jest-environment node */
import * as THREE from "three/webgpu";
import fs from "fs";
import path from "path";
import { SUMMER_SHAPES, summerDefault, type SummerKit } from "../summerKit";
import {
    LOOK_META,
    LOOK_TEXELS,
    PIECE,
    PIECES,
    SUMMER_PIECE_ATTRIBUTE,
    summerFamilyGeometry,
    summerShows,
    writeSummerLook,
} from "./family";
import { SLOT, SLOTS, SUMMER_SLOT_COLOURS, type SummerKitData } from "./kit";
import { makeShades } from "./shades";
import { rgbOf, shapeSummer, slotColours } from "./wear";

const data: SummerKitData = JSON.parse(
    fs.readFileSync(
        path.join(__dirname, "../../../public/models/summer-kit.json"),
        "utf8"
    )
);
const every = (): SummerKit[] => {
    const kits: SummerKit[] = [];
    for (let head = 0; head < SUMMER_SHAPES.head.length; head++)
        for (let shades = 0; shades < SUMMER_SHAPES.shades.length; shades++)
            for (let marks = 0; marks < SUMMER_SHAPES.marks.length; marks++)
                kits.push({ ...summerDefault(), head, shades, marks });
    return kits;
};
const shows = (kit: SummerKit, piece: number) =>
    Math.floor(summerShows(kit) / 2 ** piece) % 2 === 1;

test("Summer as drawn shows its own body, rays and shades, and nothing made", () => {
    const kit = summerDefault();
    for (const piece of [PIECE.BODY, PIECE.RAY, PIECE.RAY_TOP, PIECE.SHADES])
        expect(shows(kit, piece)).toBe(true);
    expect(shows(kit, PIECE.BLAZE)).toBe(false);
    for (let piece = PIECE.LENS; piece < PIECES; piece++)
        expect(shows(kit, piece)).toBe(false);
});

test("each kit shows the pieces a single avatar of it is made of", () => {
    for (const kit of every()) {
        expect(summerShows(kit)).toBeLessThan(2 ** PIECES);
        expect(shows(kit, PIECE.RAY)).toBe(kit.head === 0);
        expect(shows(kit, PIECE.RAY_TOP)).toBe(
            kit.head === 0 || kit.head === 3
        );
        expect(shows(kit, PIECE.BLAZE)).toBe(kit.head === 2);
        expect(shows(kit, PIECE.SHADES)).toBe(kit.shades === 0);
        // Made pieces: as many as wear.ts makes for it.
        const made = makeShades(data, kit.shades, kit.marks);
        let lens = 0;
        let marks = 0;
        for (let shape = 1; shape <= 4; shape++) {
            if (shows(kit, PIECE.LENS + shape - 1)) lens++;
            if (shows(kit, PIECE.CROSSES + shape - 1)) marks++;
        }
        for (let shape = 0; shape <= 4; shape++)
            if (shows(kit, PIECE.DOTS + shape)) marks++;
        expect(lens).toBe(kit.shades >= 1 && kit.shades <= 4 ? 1 : 0);
        expect(marks).toBe(
            kit.shades <= 4 && made.marks.position.length ? 1 : 0
        );
    }
});

test("a row of looks holds each slot's colour, and which are painted", () => {
    const kit: SummerKit = { ...summerDefault(), tee: 1, print: 1, head: 2 };
    const table = new Float32Array(3 * LOOK_TEXELS * 4);
    writeSummerLook(kit, table, 2);
    const at = (slot: number) =>
        Array.from(
            table.slice(
                (2 * LOOK_TEXELS + slot) * 4,
                (2 * LOOK_TEXELS + slot + 1) * 4
            )
        );
    const colours = slotColours(kit);
    for (let slot = 0; slot < SLOTS; slot++)
        expect(at(slot)).toEqual(
            colours[slot]
                ? [...colours[slot], 1]
                : [...SUMMER_SLOT_COLOURS[slot], 0]
        );
    expect(at(SLOT.TEE)).toEqual([...rgbOf(1), 1]);
    expect(at(LOOK_META)).toEqual([summerShows(kit), 0, 0, 0]);
    // Rows before it untouched.
    expect(table.slice(0, 2 * LOOK_TEXELS * 4).every((v) => v === 0)).toBe(
        true
    );
});

test("the family's mesh is every kit's mesh, its pieces told apart", () => {
    const [source] = standIn();
    const family = summerFamilyGeometry(source, standInData, 5);
    const piece = family.getAttribute(SUMMER_PIECE_ATTRIBUTE);
    const index = family.getIndex();
    // Each triangle is one piece, corner to corner.
    for (let t = 0; t < index.count / 3; t++) {
        const of = [0, 1, 2].map((k) => piece.getX(index.getX(t * 3 + k)));
        expect(new Set(of).size).toBe(1);
    }
    // Counted for each kit, what it shows is what a single avatar has.
    for (const kit of every()) {
        let shown = 0;
        for (let t = 0; t < index.count / 3; t++)
            if (shows(kit, piece.getX(index.getX(t * 3)))) shown++;
        const single = shapeSummer(source, standInData, kit, 5);
        expect(shown).toBe(single.getIndex().count / 3);
    }
    // A blaze's rays are where a single avatar's are.
    const blaze = shapeSummer(
        source,
        standInData,
        { ...summerDefault(), head: 2 },
        5
    );
    const where = (
        geometry: THREE.BufferGeometry,
        keep: (t: number) => boolean
    ) => {
        const at = geometry.getAttribute("position");
        const list = geometry.getIndex();
        const out: string[] = [];
        for (let t = 0; t < list.count / 3; t++)
            if (keep(t))
                for (let k = 0; k < 3; k++) {
                    const v = list.getX(t * 3 + k);
                    out.push(
                        [at.getX(v), at.getY(v), at.getZ(v)]
                            .map((n) => n.toFixed(4))
                            .join()
                    );
                }
        return out.sort();
    };
    expect(
        where(family, (t) => piece.getX(index.getX(t * 3)) === PIECE.BLAZE)
    ).toEqual(where(blaze, (t) => t === 2 || t === 3));
    // Made pieces ride the head.
    const last = family.getAttribute("position").count - 1;
    expect(family.getAttribute("skinIndex").getX(last)).toBe(5);
    expect(family.getAttribute("skinWeight").getX(last)).toBe(1);
    // A shoe is painted from the strip, as a single avatar's is.
    const uv = family.getAttribute("uv");
    expect([uv.getX(index.getX(12)), uv.getY(index.getX(12))]).toEqual([
        expect.any(Number),
        expect.any(Number),
    ]);
    expect(uv.getX(index.getX(12))).toBeCloseTo(0.5);
});

/** A stand-in for Summer's mesh: one triangle of each piece, rays sharing a vertex with the body. */
const standInData = {
    ...data,
    pieces: "tsrrf",
    shoeUvs: [0.5, 0.5, 0.6, 0.5, 0.5, 0.6],
} as SummerKitData;
function standIn(): [THREE.BufferGeometry] {
    const geometry = new THREE.BufferGeometry();
    const corners = [
        [0, 1, 0, 0.1, 1, 0, 0, 1.1, 0],
        [0, 2.86, -0.32, 0.1, 2.86, -0.32, 0, 2.9, -0.32],
        [0, 3.2, 0, 0.05, 3.3, 0, -0.05, 3.3, 0],
        [0.4, 2.86, 0, 0.45, 2.9, 0, 0.45, 2.82, 0],
        [0, 0, 0, 0.1, 0, 0, 0, 0.1, 0],
    ].flat();
    const count = corners.length / 3;
    const attribute = (array: THREE.TypedArray, size: number) =>
        new THREE.BufferAttribute(array, size);
    geometry.setAttribute("position", attribute(new Float32Array(corners), 3));
    geometry.setAttribute("normal", attribute(new Float32Array(count * 3), 3));
    geometry.setAttribute("uv", attribute(new Float32Array(count * 2), 2));
    geometry.setAttribute(
        "skinIndex",
        attribute(new Uint16Array(count * 4), 4)
    );
    geometry.setAttribute(
        "skinWeight",
        attribute(new Float32Array(count * 4), 4)
    );
    // The second ray shares a corner with the first, and the body with it.
    geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8, 6, 10, 11, 12, 13, 14]);
    return [geometry];
}
