/** @jest-environment node */
import {
    SLOT,
    SLOTS,
    SUMMER_SLOT_COLOURS,
    paintSummer,
    shade,
    shadeByte,
    shadeOf,
    type SlotColours,
} from "./kit";

/** A map of one texel per entry: [slot a, slot b, t, by, mapped]. */
function mapOf(texels: [number, number, number, number, boolean][]) {
    const map = new Uint8Array(texels.length * 4);
    texels.forEach(([a, b, t, by, mapped], i) => {
        map.set([a | (b << 4), t, shadeByte(by), mapped ? 255 : 0], i * 4);
    });
    return map;
}

const none = (): SlotColours => new Array(SLOTS).fill(null);

test("a shade of 1 is the colour, below darkens, above lightens", () => {
    expect(shade(100, 1)).toBe(100);
    expect(shade(100, 0.5)).toBe(50);
    expect(shade(100, 0)).toBe(0);
    expect(shade(100, 2)).toBe(255);
    expect(shade(100, 1.5)).toBeCloseTo(177.5);
    expect(shadeOf(shadeByte(1))).toBeCloseTo(1, 1);
    expect(shadeByte(5)).toBe(255);
    expect(shadeByte(-1)).toBe(0);
});

test("Summer's own picture is kept where nothing is painted", () => {
    const map = mapOf([
        [SLOT.TEE, SLOT.TEE, 0, 1, true],
        [SLOT.TEE, SLOT.TEE, 0, 1, false],
    ]);
    const original = new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]);
    expect([...paintSummer(map, original, none(), true)]).toEqual([
        1, 2, 3, 255, 4, 5, 6, 255,
    ]);
    // An unmapped texel stays Summer's whatever is painted.
    const colours = none();
    colours[SLOT.TEE] = [255, 0, 0];
    expect([...paintSummer(map, original, colours, true).slice(4)]).toEqual([
        4, 5, 6, 255,
    ]);
});

test("a painted texel is its slots' colours mixed and shaded", () => {
    const map = mapOf([
        [SLOT.TEE, SLOT.LINES, 0, 0.5, true],
        [SLOT.TEE, SLOT.LINES, 255, 1, true],
    ]);
    const colours = none();
    colours[SLOT.TEE] = [200, 100, 50];
    const out = paintSummer(map, new Uint8Array(8), colours, true);
    // Half as bright (to within the shade's byte).
    expect(out[0]).toBeGreaterThanOrEqual(99);
    expect(out[0]).toBeLessThanOrEqual(101);
    expect(out[2]).toBeGreaterThanOrEqual(24);
    expect(out[2]).toBeLessThanOrEqual(26);
    // All the way to the second slot, which is Summer's own colour.
    const lines = SUMMER_SLOT_COLOURS[SLOT.LINES];
    for (let c = 0; c < 3; c++)
        expect(Math.abs(out[4 + c] - lines[c])).toBeLessThanOrEqual(1);
});

test("the print is Summer's while it is on, and the tee when it is off", () => {
    const map = mapOf([[SLOT.PRINT, SLOT.PRINT, 0, 1, true]]);
    const original = new Uint8Array([9, 8, 7, 255]);
    const colours = none();
    colours[SLOT.TEE] = [10, 200, 30];
    expect([...paintSummer(map, original, colours, true)]).toEqual([
        9, 8, 7, 255,
    ]);
    const off = paintSummer(map, original, colours, false);
    for (let c = 0; c < 3; c++)
        expect(Math.abs(off[c] - colours[SLOT.TEE][c])).toBeLessThanOrEqual(1);
    // Off, with the tee left Summer's: still Summer's tee, not the print.
    const plain = paintSummer(map, original, none(), false);
    const tee = SUMMER_SLOT_COLOURS[SLOT.TEE];
    for (let c = 0; c < 3; c++)
        expect(Math.abs(plain[c] - tee[c])).toBeLessThanOrEqual(1);
});
