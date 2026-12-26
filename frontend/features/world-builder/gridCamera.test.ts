import { Box3, PerspectiveCamera, Vector3 } from "three";
import { fitGridCamera, gridView } from "./gridCamera";

test.each([
    [640, 420],
    [390, 550],
    [332, 210],
])(
    "frames the avatar between eye level and isometric at %d × %d",
    (width, height) => {
        const camera = new PerspectiveCamera();
        fitGridCamera(camera, width / height);
        const direction = camera.getWorldDirection(new Vector3());
        expect((Math.asin(-direction.y) * 180) / Math.PI).toBeCloseTo(17.63, 1);
        expect(
            (Math.atan2(-direction.x, -direction.z) * 180) / Math.PI
        ).toBeCloseTo(22.5);
        const feet = new Vector3().project(camera);
        const head = new Vector3(0, 1.8, 0).project(camera);
        expect(feet.x).toBeCloseTo(0);
        expect(feet.y).toBeLessThan(0);
        expect(head.y).toBeGreaterThan(0);
        const size = ((head.y - feet.y) * height) / 2 / Math.min(width, height);
        expect(size).toBeGreaterThan(0.2);
        expect(size).toBeLessThan(0.3);
        const horizon = new Vector3(0, 0, -480).project(camera);
        expect(horizon.y).toBeGreaterThan(0.35);
        expect(horizon.y).toBeLessThan(0.8);
        expect(horizon.z).toBeLessThan(1);
    }
);

test("an edit leaves room for labels and the visitor, undo restores the camera", () => {
    const camera = new PerspectiveCamera();
    fitGridCamera(camera, 1.2);
    const initial = camera.position.clone();
    const tree = new Box3(new Vector3(-4, 0, -1), new Vector3(-2, 6, 1));
    fitGridCamera(camera, 1.2, tree);
    const crown = tree.min.clone().setY(6).project(camera);
    expect(crown.y).toBeLessThan(0.5);
    expect(new Vector3().project(camera).y).toBeGreaterThan(-0.75);
    fitGridCamera(camera, 1.2);
    expect(camera.position).toEqual(initial);
    expect(camera.far).toBe(gridView.far);
});
