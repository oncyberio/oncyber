import { Box3, OrthographicCamera, Vector3 } from "three";
import { fitIsometric } from "./isoCamera";

test.each([
    [640, 420],
    [390, 550],
    [332, 210],
])(
    "fits the standing player and equal grid axes at %d × %d",
    (width, height) => {
        const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
        fitIsometric(camera, width / height);
        const project = (x: number, y: number, z: number) => {
            const point = new Vector3(x, y, z).project(camera);
            expect(Math.abs(point.z)).toBeLessThan(1);
            return point.multiply(new Vector3(width / 2, height / 2, 0));
        };
        const feet = project(0, 0, 0);
        const head = project(0, 1.7, 0);
        expect(feet.x).toBeCloseTo(0);
        expect(head.y).toBeCloseTo(-feet.y);
        const size = head.distanceTo(feet) / Math.min(width, height);
        expect(size).toBeGreaterThan(0.14);
        expect(size).toBeLessThan(0.23);
        const x = project(1, 0, 0).distanceTo(feet);
        expect(project(0, 1, 0).distanceTo(feet)).toBeCloseTo(x);
        expect(project(0, 0, 1).distanceTo(feet)).toBeCloseTo(x);
    }
);

test("a tall edit leaves room for the title and the visitor, undo restores the grid", () => {
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
    const tree = new Box3(new Vector3(-4, 0, -1), new Vector3(-2, 6, 1));
    fitIsometric(camera, 1.2, tree);
    const crown = tree.min.clone().setY(6).project(camera);
    expect(crown.y).toBeLessThan(0.5);
    expect(new Vector3().project(camera).y).toBeGreaterThan(-0.75);
    fitIsometric(camera, 1.2);
    expect(camera.top).toBe(4.5);
    expect(camera.left).toBe(-camera.right);
});
