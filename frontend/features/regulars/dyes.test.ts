/** @jest-environment node */
import { REGULAR_DYES, regularDyes, regularTone } from "./dyes";
import { regularRecipe, regularUniform } from "./recipes";

const dye = (recipe: ReturnType<typeof regularRecipe>, name: string) =>
    regularDyes(recipe)[REGULAR_DYES.indexOf(name as never)];

test("a recipe's four colours become sixteen dyes, one per kind of surface", () => {
    const summer = regularRecipe("Summer");
    const dyes = regularDyes(summer);
    expect(dyes).toHaveLength(REGULAR_DYES.length);
    for (const each of dyes) {
        expect(each).toHaveLength(4);
        for (const value of each) {
            expect(Number.isInteger(value)).toBe(true);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(255);
        }
    }
    expect(dye(summer, "skin")).toEqual([0xf4, 0x2a, 0x76, 255]);
    expect(dye(summer, "shirt")).toEqual([0xff, 0xfa, 0xf2, 255]);
    expect(dye(summer, "pants")).toEqual([0x20, 0x2e, 0x56, 255]);
    expect(dye(summer, "kicks")).toEqual([0x23, 0x22, 0x29, 255]);
    expect(() => regularDyes({ ...summer, skin: "pink" })).toThrow();
});

test("a uniform brings its own trims; the two lamp heads flatten their shade", () => {
    const luna = regularRecipe("Luna");
    const lemonade = regularUniform("Lemonade");
    expect(dye(lemonade, "skin")).toEqual(dye(luna, "skin"));
    expect(dye(lemonade, "trim")).not.toEqual(dye(luna, "trim"));
    expect(dye(lemonade, "metal")).not.toEqual(dye(luna, "metal"));
    // Ember's flame glows through a gradient of its own (strength 0).
    const ember = regularRecipe("Ember");
    expect(dye(ember, "leaf")[3]).toBe(0);
    expect(dye(ember, "skin")[3]).toBe(196);
    expect(dye(ember, "shirt")[3]).toBe(211);
    const lumen = regularRecipe("Lumen");
    expect(dye(lumen, "skin")[3]).toBe(143);
    expect(dye(lumen, "pants")[3]).toBe(156);
    expect(dye(lumen, "kicks")[3]).toBe(194);
});

test("shade 1 leaves a dye as it is, less deepens it, more lifts it", () => {
    const red = [200, 40, 20, 255];
    expect(regularTone(red, 1)).toEqual([200, 40, 20]);
    expect(regularTone(red, 0)).toEqual([7, 7, 13]);
    expect(regularTone(red, 0.5)).toEqual([103.5, 23.5, 16.5]);
    const lifted = regularTone([100, 40, 20, 255], 1.32);
    expect(lifted[0]).toBeCloseTo(100 + 0.32 * (100 * 0.79 + 50), 9);
    expect(lifted[1]).toBeCloseTo(40 + 0.32 * (40 * 0.79 + 50), 9);
    expect(lifted[2]).toBeCloseTo(20 + 0.32 * (20 * 0.79 + 50), 9);
    // Never past white.
    expect(regularTone([250, 250, 250, 255], 1.32)).toEqual([255, 255, 255]);
});

test("a weaker dye moves less under the same shade", () => {
    const full = regularTone([200, 40, 20, 255], 0.5);
    const half = regularTone([200, 40, 20, 128], 0.5);
    expect(half[0]).toBeGreaterThan(full[0]);
    expect(half[0]).toBeLessThan(200);
    // Strength 0 is the flame: its own gradient, whatever the colour.
    expect(regularTone([1, 2, 3, 0], 0.27)).toEqual([237, 48, 27]);
    expect(regularTone([9, 9, 9, 0], 1.27)).toEqual([255, 202, 84]);
});
