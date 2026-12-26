/** @jest-environment jsdom */
import { PerspectiveCamera, Vector3 } from "three";
import { avatarFrame, followGrid } from "./avatarFrame";

test.each([false, true])(
    "the extra canvas fits a stride without changing the portrait (wide %s)",
    (wide) => {
        const camera = new PerspectiveCamera(21, 0.58, 0.1, 30);
        camera.position.set(0, 1.05, 5.35);
        camera.lookAt(0, 0.91, 0);
        camera.updateMatrixWorld();
        const origin = new Vector3().project(camera);
        const canvas = document.createElement("canvas");
        const { width, height } = avatarFrame(camera, canvas, 1000, wide);
        const feet = new Vector3().project(camera);
        expect(feet.y * height).toBeCloseTo(origin.y * 1000);
        expect(parseFloat(canvas.style.width)).toBeCloseTo((100 * width) / 580);
        expect(parseFloat(canvas.style.height)).toBeCloseTo(height / 10);
        const reach = wide ? 0.88 : 0.65;
        const nose = new Vector3(-reach, 1.2, 0).project(camera);
        const toe = new Vector3(reach, 0, 0.6).project(camera);
        expect(nose.x).toBeGreaterThan(-1);
        expect(toe.x).toBeLessThan(1);
        expect(toe.y).toBeGreaterThan(-1);
        const follow = followGrid(camera);
        for (let step = 1; step <= 60; step++) {
            follow(step / 60);
            camera.updateMatrixWorld();
            expect(new Vector3().project(camera).y).toBeCloseTo(feet.y, 6);
        }
    }
);
