/** @jest-environment node */
import {
    SUMMER_COLOURS,
    SUMMER_PAINTS,
    SUMMER_SHAPES,
    readSummerCode,
    summerCode,
    summerDefault,
    summerShapeKey,
} from "./summerKit";

test("Summer as drawn is written as Summer's own choices", () => {
    expect(summerCode(summerDefault())).toBe(
        "1.0.0.0.0.0.0.0.12.8.9.13.8.15.15.12"
    );
    const kit = summerDefault();
    for (const paint of SUMMER_PAINTS)
        expect(SUMMER_COLOURS[kit[paint]]).toBeTruthy();
});

test("an address reads back as the kit it was written from", () => {
    const kit = {
        ...summerDefault(),
        head: 2,
        shades: 4,
        marks: 1,
        sleeves: 1,
        legs: 1,
        print: 1,
        tee: 3,
        shoes: 0,
    };
    expect(readSummerCode(summerCode(kit))).toEqual(kit);
});

test("each choice is held within its range", () => {
    const kit = readSummerCode("1.99.99.99.99.99.99.99.99.0.0.0.0.0.0.0");
    expect(kit.head).toBe(SUMMER_SHAPES.head.length - 1);
    expect(kit.shades).toBe(SUMMER_SHAPES.shades.length - 1);
    expect(kit.print).toBe(SUMMER_SHAPES.print.length - 1);
    expect(kit.skin).toBe(SUMMER_COLOURS.length - 1);
    expect(readSummerCode("1.-3.0.0.0.0.0.0.0.0.0.0.0.0.0.0").head).toBe(0);
});

test("anything else is not a kit", () => {
    for (const code of [
        null,
        undefined,
        "",
        "2.0.0.0.0.0.0.0.12.8.9.13.8.15.15.12",
        "1.0.0.0.0.0.0.0.12.8.9.13.8.15.15",
        "1.0.0.0.0.0.0.0.12.8.9.13.8.15.15.12.0",
        "1.0.0.0.0.0.0.0.12.8.9.13.8.15.15.x",
        "1.0.5.0.0.0.0.0.12.8.9.13.8.15.15.1.5",
    ])
        expect(readSummerCode(code)).toBeNull();
});

test("only head, shades and marks change the shape", () => {
    const kit = summerDefault();
    const key = summerShapeKey(kit);
    for (const field of ["sleeves", "legs", "print", ...SUMMER_PAINTS])
        expect(summerShapeKey({ ...kit, [field]: 1 })).toBe(key);
    for (const field of ["head", "shades", "marks"])
        expect(summerShapeKey({ ...kit, [field]: 1 })).not.toBe(key);
});
