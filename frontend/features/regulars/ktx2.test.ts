/** @jest-environment node */
import { readSheet } from "./avatarFiles.jest";
import { REGULAR_SHADE_ONE } from "./dyes";
import { readRegularsSheet } from "./ktx2";

test("the kit's three sheets read as plain texels of the sizes the kit names", async () => {
    const fabric = await readSheet("fabric.ktx2");
    expect(fabric).toMatchObject({
        width: 2048,
        height: 1792,
        channels: 1,
        srgb: false,
    });
    expect(fabric.data).toHaveLength(2048 * 1792);
    // Shades, not a blank sheet: some darker and some lighter than "as is".
    const values = new Set(fabric.data);
    expect(values.size).toBeGreaterThan(100);
    expect(Math.min(...values)).toBeLessThan(REGULAR_SHADE_ONE);
    expect(Math.max(...values)).toBeGreaterThan(REGULAR_SHADE_ONE);

    const prints = await readSheet("prints.ktx2");
    expect(prints).toMatchObject({ width: 1024, channels: 1, srgb: false });
    expect(prints.height).toBe(400 * 3);
    // A print names dyes: nothing in it is past the sixteenth.
    expect(Math.max(...new Set(prints.data))).toBeLessThan(16);

    const paint = await readSheet("paint.ktx2");
    expect(paint).toMatchObject({
        width: 512,
        height: 512,
        channels: 4,
        srgb: true,
    });
    expect(paint.data).toHaveLength(512 * 512 * 4);
});

test("anything that is not one of the kit's sheets is refused", async () => {
    await expect(readRegularsSheet(new ArrayBuffer(64))).rejects.toThrow();
    await expect(
        readRegularsSheet(new TextEncoder().encode("not a sheet"))
    ).rejects.toThrow();
});
