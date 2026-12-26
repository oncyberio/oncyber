import { Box3, Vector3, type PerspectiveCamera } from "three";

// Half the rotation from a level view to an isometric one, with perspective
// so the horizon and Studio's wireframe terrain are visible.
export const gridView = {
    pitch: Math.atan(1 / Math.SQRT2) / 2,
    yaw: Math.PI / 8,
    height: 7.5,
    target: 1.45,
    fov: 68,
    far: 900,
};

export function gridDistance(aspect: number, height = gridView.height) {
    return (
        height /
        (2 * Math.tan((gridView.fov * Math.PI) / 360) * Math.min(1, aspect))
    );
}

export function fitGridCamera(
    camera: PerspectiveCamera,
    aspect: number,
    objects?: Box3
) {
    camera.aspect = aspect;
    camera.fov = gridView.fov;
    camera.far = gridView.far;
    camera.rotation.set(-gridView.pitch, gridView.yaw, 0, "YXZ");
    camera.position.set(0, 0, 0);
    camera.updateMatrixWorld();

    if (objects && !objects.isEmpty()) {
        // Fit the camera-facing bounds of the visitor and placed objects.
        // Use the nearest depth to leave room for labels on the glass.
        const bounds = new Box3(
            new Vector3(-0.6, -0.2, -0.6),
            new Vector3(0.6, 2.1, 0.6)
        )
            .union(objects)
            .applyMatrix4(camera.matrixWorldInverse);
        const size = bounds.getSize(new Vector3());
        const height = Math.max(
            gridView.height / Math.min(1, aspect),
            size.y / 0.6,
            size.x / (aspect * 0.88)
        );
        bounds.getCenter(camera.position);
        camera.position.y += height * 0.07;
        camera.position.z = bounds.max.z + gridDistance(1, height);
        camera.position.applyQuaternion(camera.quaternion);
    } else {
        camera.translateZ(gridDistance(aspect));
        camera.position.y += gridView.target;
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
}
