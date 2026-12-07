/** @jest-environment node */
import fs from "fs";
import path from "path";
import type { SummerKitData } from "./kit";
import { makeShades } from "./shades";

const data: SummerKitData = JSON.parse(
    fs.readFileSync(
        path.join(__dirname, "../../../public/models/summer-kit.json"),
        "utf8"
    )
);

test("each shape of shades is whole triangles, painted from its swatch", () => {
    for (const shape of [1, 2, 3, 4])
        for (const marks of [0, 1, 2]) {
            const { lens, marks: made } = makeShades(data, shape, marks);
            expect(lens.position.length).toBeGreaterThan(0);
            for (const piece of [lens, made]) {
                expect(piece.position.length % 9).toBe(0);
                expect(piece.uv.length / 2).toBe(piece.position.length / 3);
                expect(piece.position.every(Number.isFinite)).toBe(true);
            }
            for (let i = 0; i < lens.uv.length; i += 2)
                expect([lens.uv[i], lens.uv[i + 1]]).toEqual(
                    data.swatches.lens
                );
            for (let i = 0; i < made.uv.length; i += 2)
                expect([made.uv[i], made.uv[i + 1]]).toEqual(
                    data.swatches.mark
                );
            // Plain lenses have no marks; the others do.
            expect(made.position.length > 0).toBe(marks !== 2);
            // Few: a draw's worth, against Summer's 2,756.
            expect(
                (lens.position.length + made.position.length) / 9
            ).toBeLessThan(400);
        }
});

test("Summer's own shades get only dots: their crosses are painted", () => {
    expect(makeShades(data, 0, 0).lens.position).toEqual([]);
    expect(makeShades(data, 0, 0).marks.position).toEqual([]);
    expect(makeShades(data, 0, 1).marks.position.length).toBeGreaterThan(0);
});

test("shades sit in front of the face, on the head", () => {
    const { centre, radius } = data.head;
    for (const shape of [1, 2, 3, 4]) {
        const { lens } = makeShades(data, shape, 2);
        for (let i = 0; i < lens.position.length; i += 3) {
            const [x, y, z] = lens.position.slice(i, i + 3);
            expect(Math.abs(x - centre[0])).toBeLessThan(radius * 1.3);
            expect(Math.abs(y - centre[1])).toBeLessThan(radius);
            // The model faces -z: everything ahead of the head's back.
            expect(z).toBeLessThan(centre[2] + radius);
        }
    }
});
