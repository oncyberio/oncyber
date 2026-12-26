import { Box3, PerspectiveCamera, Vector3 } from "three";
import { fitGridCamera, gridView } from "./gridCamera";
import { gridPortrait } from "./gridView";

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

test.each([1.25, 0.75, 2.8])(
    "the approach keeps the hills in frame and lands on the editor camera at aspect %s",
    (aspect) => {
        const camera = new PerspectiveCamera();
        const editor = new PerspectiveCamera();
        fitGridCamera(editor, aspect);
        let previous = Infinity;
        for (let frame = 0; frame <= 60; frame++) {
            fitGridCamera(camera, aspect, undefined, frame / 60);
            const foot = new Vector3().project(camera);
            const head = new Vector3(0, 1.8, 0).project(camera);
            const hill = new Vector3(0, 85, -480).project(camera);
            expect(hill.y).toBeGreaterThan(0);
            expect(hill.y).toBeLessThan(1);
            expect(hill.z).toBeLessThan(1);
            expect(foot.x).toBeCloseTo(0);
            expect(foot.y).toBeGreaterThan(-0.8);
            const height = (head.y - foot.y) / 2;
            const portrait = gridPortrait(aspect, frame / 60, 1.8);
            expect(portrait.height).toBeCloseTo(height, 8);
            expect(portrait.feet).toBeCloseTo((1 - foot.y) / 2, 8);
            expect(height).toBeLessThan(previous);
            if (frame > 0) expect(previous - height).toBeLessThan(0.01);
            previous = height;
        }
        expect(camera.position).toEqual(editor.position);
        expect(camera.quaternion).toEqual(editor.quaternion);
        expect(camera.projectionMatrix).toEqual(editor.projectionMatrix);
    }
);
