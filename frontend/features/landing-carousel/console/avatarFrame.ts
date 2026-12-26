import type { PerspectiveCamera } from "three";
import { gridView } from "@features/world-builder/gridView";

// Expand the drawing buffer and the CSS box by the same amount. The original
// portrait stays at exactly the same scale and its shoes stay on the floor.
export function avatarFrame(
    camera: PerspectiveCamera,
    canvas: HTMLCanvasElement,
    height: number,
    wide: boolean
) {
    const width = Math.round(height * 0.58);
    const x = Math.round(width * (wide ? 0.45 : 0.15));
    const y = Math.round(height * (wide ? 0.1 : 0.035));
    const w = width + 2 * x;
    const h = height + 2 * y;
    camera.setViewOffset(width, height, -x, -y, w, h);
    canvas.style.width = `${(100 * w) / width}%`;
    canvas.style.height = `${(100 * h) / height}%`;
    canvas.style.left = `${(-100 * x) / width}%`;
    canvas.style.top = `${(-100 * y) / height}%`;
    canvas.style.setProperty(
        "--reflection",
        `${(-100 * (height * 0.09 + 2 * y)) / h}%`
    );
    return { width: w, height: h };
}

// Match the tilt of the grid without moving the point under the shoes.
// The grid projection already sets the apparent height of the whole canvas.
export function followGrid(camera: PerspectiveCamera) {
    const start = -camera.rotation.x;
    const radius = camera.position.z / Math.cos(start);
    const target = camera.position.y - radius * Math.sin(start);
    let last = 0;
    return (zoom = 0) => {
        if (zoom === last) return;
        last = zoom;
        const pitch = start + (gridView.pitch - start) * zoom;
        const lift = radius * Math.sin(pitch);
        const aim =
            target /
            (1 + (target / radius) * (Math.sin(start) - Math.sin(pitch)));
        camera.rotation.x = -pitch;
        camera.position.set(0, aim + lift, radius * Math.cos(pitch));
        camera.zoom = Math.cos(start) / Math.cos(pitch);
        camera.updateProjectionMatrix();
    };
}
