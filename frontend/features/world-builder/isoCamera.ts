import type { Box3, OrthographicCamera } from "three";

// Equal projected lengths on all three axes. Keep at least nine metres
// visible in the shorter dimension when the preview changes shape.
export function fitIsometric(
    camera: OrthographicCamera,
    aspect: number,
    objects?: Box3
) {
    camera.position.set(30, 30.85, 30);
    camera.lookAt(0, 0.85, 0);
    camera.updateMatrixWorld();

    let height = Math.max(9, 9 / aspect);
    let x = 0,
        y = 0;
    if (objects && !objects.isEmpty()) {
        // Keep the visitor in frame and leave space for the title and
        // control labels when added scenery extends past the default view.
        const { min, max } = objects
            .clone()
            .applyMatrix4(camera.matrixWorldInverse);
        const left = Math.min(min.x, -1);
        const right = Math.max(max.x, 1);
        const bottom = Math.min(min.y, -1.15);
        const top = Math.max(max.y, 1.15);
        height = Math.max(
            height,
            (top - bottom) / 0.6,
            (right - left) / aspect / 0.88
        );
        x = (left + right) / 2;
        y = (top + bottom) / 2 + height * 0.07;
    }
    camera.left = x - (height * aspect) / 2;
    camera.right = x + (height * aspect) / 2;
    camera.bottom = y - height / 2;
    camera.top = y + height / 2;
    camera.updateProjectionMatrix();
}
