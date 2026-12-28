/** @jest-environment node */
import { packRegularLook } from "./kit";
import { RegularLooks } from "./looks";
import { REGULAR_FILES, regularRecipe } from "./recipes";

const kit = { figures: { Pip: 1 } };

test("equal looks share a row, and a row is free again when its last wearer leaves", () => {
    const looks = new RegularLooks(kit, 2);
    const summer = looks.acquire(regularRecipe("Summer"));
    expect(looks.acquire({ ...regularRecipe("Summer"), name: "Twin" })).toBe(
        summer
    );
    const haze = looks.acquire(regularRecipe("Haze"));
    expect(haze).not.toBe(summer);
    expect(looks.size).toBe(2);
    looks.release(regularRecipe("Summer"));
    expect(looks.size).toBe(2);
    looks.release(regularRecipe("Summer"));
    expect(looks.size).toBe(1);
    // Releasing a look nobody wears changes nothing.
    looks.release(regularRecipe("Summer"));
    expect(looks.size).toBe(1);
    expect(looks.acquire(regularRecipe("Orbit"))).toBe(summer);
    looks.dispose();
});

test("the table grows past its first size and the shader's binding follows it", () => {
    const looks = new RegularLooks(kit, 2);
    const first = looks.node.value;
    const all = Object.values(REGULAR_FILES);
    const rows = all.map((look) => looks.acquire(look));
    expect(new Set(rows).size).toBe(all.length);
    expect(looks.capacity).toBeGreaterThanOrEqual(all.length);
    expect(looks.node.value).not.toBe(first);
    // Every look kept its row's texels through the growth.
    const data = looks.node.value.image.data as Uint8Array;
    all.forEach((look, index) => {
        const packed = packRegularLook(look, kit);
        const start = rows[index] * packed.length;
        expect([...data.subarray(start, start + packed.length)]).toEqual([
            ...packed,
        ]);
    });
    looks.dispose();
});

test("a figure the kit does not hold gets no row", () => {
    const looks = new RegularLooks({ figures: {} });
    expect(looks.acquire({ figure: "Pip" })).toBe(-1);
    expect(looks.size).toBe(0);
    looks.dispose();
});
