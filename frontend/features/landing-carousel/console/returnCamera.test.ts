import { Object3D, PerspectiveCamera, Vector3 } from "three";
import { returnCamera } from "./returnCamera";

const game = {
    cameraOffset: { x: 2.5, y: 1.9, z: -3 },
    cameraTargetOffset: { x: -0.9, y: 0.6, z: 1.3 },
    avatarHeight: 1.8,
    avatarLift: 0,
    avatarRotation: 6 * Math.PI - 0.8,
    fov: 54,
};

function portraitRig() {
    const camera = new PerspectiveCamera(21, 0.58, 0.1, 30);
    camera.position.set(0, 1.19, 6.15);
    camera.lookAt(0, 1.04, 0);
    camera.updateMatrixWorld();
    const model = new Object3D();
    model.rotation.y = Math.PI - 0.39;
    return { model, height: 2.02, camera };
}
const up = new Vector3(0, 1, 0);
test.each([
    [390, 844, 0.79, 0.39, 0.32],
    [1440, 900, 0.83, 0.45, 0.67],
])("the orbit matches both lenses at %ix%i", (w, h, x, y, height) => {
    const aspect = w / h;
    const source = portraitRig();
    const frame = returnCamera(source, game);
    const view = new PerspectiveCamera(game.fov, aspect);
    const eye = game.cameraOffset,
        aim = game.cameraTargetOffset;
    view.position.set(eye.x, eye.y, eye.z);
    view.lookAt(aim.x, aim.y, aim.z);
    view.updateMatrixWorld();
    const portrait = { x, y, height };
    for (const world of [
        new Vector3(),
        new Vector3(0.11, 1.8, 0.2),
        new Vector3(0.42, 0.9, -0.16),
    ]) {
        const p = world
            .clone()
            .applyAxisAngle(up, source.model.rotation.y)
            .multiplyScalar(source.height / game.avatarHeight);
        const before = world
            .clone()
            .applyAxisAngle(up, game.avatarRotation)
            .project(view);
        const first = frame(aspect, portrait, 0, 0);
        first.updateMatrixWorld();
        const start = p.clone().project(first);
        expect(start.x).toBeCloseTo(before.x, 6);
        expect(start.y).toBeCloseTo(before.y, 6);
        const end = frame(aspect, portrait, 1, 1);
        end.updateMatrixWorld();
        const final = p.clone().project(end);
        const after = p.project(source.camera);
        expect((final.x + 1) / 2).toBeCloseTo(
            x + (after.x * 0.58 * height) / (2 * aspect),
            6
        );
        expect((1 - final.y) / 2).toBeCloseTo(y - (after.y * height) / 2, 6);
    }
    const front = frame(aspect, portrait, 1, 0);
    expect(Math.atan2(front.position.x, front.position.z)).toBeCloseTo(
        -0.39,
        5
    );
});
test("a view looking away or straight down uses the short fade", () => {
    expect(
        returnCamera(portraitRig(), {
            ...game,
            cameraTargetOffset: game.cameraOffset,
        })
    ).toBeUndefined();
    expect(
        returnCamera(portraitRig(), {
            ...game,
            cameraTargetOffset: { x: 4, y: 0, z: -6 },
        })
    ).toBeUndefined();
});
