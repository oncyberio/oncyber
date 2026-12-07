/** @jest-environment node */
import { Mesh, NodeMaterial, PlaneGeometry } from "three/webgpu";
import { openWater, openWaterLines } from "./waveNodes";
import { HARBOUR_SWELL } from "./waves";

const OPTIONS = { size: 3600, cell: 6, fineCells: 110, coarseCells: 18 };

test("the open water's grid is fine in the middle and reaches its edges", () => {
    const lines = openWaterLines(OPTIONS);
    expect(lines).toHaveLength(110 + 1 + 2 * 18);
    expect(lines[0]).toBeCloseTo(-1800, 3);
    expect(lines.at(-1)).toBeCloseTo(1800, 3);
    const middle = (lines.length - 1) / 2;
    expect(lines[middle]).toBeCloseTo(0, 9);
    for (let i = 1; i < lines.length; i++) {
        const width = lines[i] - lines[i - 1];
        expect(width).toBeGreaterThan(0);
        // the same either side of the middle
        expect(lines[i]).toBeCloseTo(-lines[lines.length - 1 - i], 6);
        if (Math.abs(lines[i]) <= 330 && Math.abs(lines[i - 1]) <= 330)
            expect(width).toBeCloseTo(6, 9);
        // outside the fine patch every cell is wider than the last
        if (lines[i - 1] >= 330 && i + 1 < lines.length)
            expect(lines[i + 1] - lines[i]).toBeGreaterThan(width);
    }
});

test("open water follows the viewer a cell at a time and can be undone", () => {
    const flat = new PlaneGeometry(1, 1);
    const water = new Mesh(flat, new NodeMaterial());
    water.scale.set(1000, 1000, 1);
    water.position.set(0, -2, 0);
    const sea = openWater(water, HARBOUR_SWELL, OPTIONS);
    expect(water.geometry).not.toBe(flat);
    expect(water.scale.x).toBe(3600);
    // every vertex inside the sheet, the corners on its edges
    const points = water.geometry.getAttribute("position");
    expect(points.count).toBe(147 * 147);
    expect(points.getX(0)).toBeCloseTo(-0.5, 6);
    expect(points.getX(points.count - 1)).toBeCloseTo(0.5, 6);

    sea.follow(100.4, -57.2);
    expect(water.position.x).toBe(102);
    expect(water.position.z).toBe(-60);
    expect(water.position.y).toBe(-2);
    sea.follow(101, -57.2);
    expect(water.position.x).toBe(102);

    sea.undo();
    expect(water.geometry).toBe(flat);
    expect(water.scale.x).toBe(1000);
    expect(water.position.toArray()).toEqual([0, -2, 0]);
    expect((water.material as NodeMaterial).positionNode).toBeNull();
});
