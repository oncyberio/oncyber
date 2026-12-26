import {
    CanvasTexture,
    DynamicDrawUsage,
    Euler,
    LinearFilter,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    Quaternion,
    SRGBColorSpace,
    Vector3,
    type BufferAttribute,
    type PerspectiveCamera,
    type Scene,
} from "three";
import {
    sampleWorldCell,
    WORLD_TILE_MAX_DELAY,
} from "@features/lobby/worldTileMotion";
import { drawScreen } from "./display";
import { paintedCovers } from "./travelCover";

/** The lit board only paints the cover. Its 2D projection leaves a hole
 * there, so paint the complete wall and its reflection from the same image.
 * A flat projection already has both. Never read back the WebGL board. */
function wallImage(root: HTMLElement) {
    const canvas = root.querySelector<HTMLCanvasElement>(
        "[data-console-wall] [data-projection] > canvas:last-child"
    );
    if (!canvas?.width || !canvas.height) return;
    const cover = paintedCovers.get(canvas);
    if (!cover) return;
    const { photo, src, focus, cssHeight } = cover;
    if (!src || src !== (photo.currentSrc || photo.src)) return;
    try {
        // The flat fallback can display a cross-origin cover whose pixels
        // aren't shareable. Never submit it to a graphics context.
        if (
            !photo.crossOrigin &&
            !src.startsWith("data:") &&
            new URL(src, location.href).origin !== location.origin
        )
            return;
        const image = document.createElement("canvas");
        const scale = Math.min(1, 1536 / Math.max(canvas.width, canvas.height));
        image.width = Math.max(1, Math.round(canvas.width * scale));
        image.height = Math.max(1, Math.round(canvas.height * scale));
        if ("open" in canvas.dataset) {
            if (!drawScreen(image, photo, focus, cssHeight)) return;
        } else {
            const ctx = image.getContext("2d");
            if (!ctx) return;
            ctx.drawImage(canvas, 0, 0, image.width, image.height);
        }
        return image;
    } catch {
        // A WebView can deny the extra canvas. The traveller can still leave.
        return;
    }
}

/** A single draw call. Give each cell its own corners so its neighbours
 * can turn independently without ever opening seams in the intact wall. */
function wallTiles(aspect: number) {
    const columns = Math.max(1, Math.round(28 * Math.min(1, aspect)));
    const rows = Math.max(1, Math.round(28 * Math.min(1, 1 / aspect)));
    const plane = new PlaneGeometry(2 * aspect, 2, columns, rows);
    const geometry = plane.toNonIndexed();
    plane.dispose();
    const position = geometry.getAttribute("position") as BufferAttribute;
    position.setUsage(DynamicDrawUsage);
    const flat = position.clone();
    const anchor = new Vector3();
    const surfaceNormal = new Vector3(0, 0, 1);
    const radius = Math.hypot(aspect, 1);
    const cells = Array.from({ length: columns * rows }, (_, i) => {
        const x = (((i % columns) + 0.5) * 2) / columns - 1;
        const y = 1 - ((Math.floor(i / columns) + 0.5) * 2) / rows;
        const center = new Vector3(x * aspect, y, 0);
        const raw = Math.sin(center.x * 127.1 + y * 311.7) * 43758.5453;
        const seed = raw - Math.floor(raw);
        // The clap clears the middle first and then reaches the wings.
        const delay =
            WORLD_TILE_MAX_DELAY *
            ((0.92 * center.length()) / radius + seed * 0.08);
        return {
            center,
            anchor,
            delay,
            seed,
            surfaceNormal,
            cellSize: 2 / rows,
            mode: "dissolve" as const,
        };
    });
    const sample = sampleWorldCell(0, cells[0]);
    const corner = new Vector3();
    const turn = new Quaternion();
    const euler = new Euler();
    let last = 0;
    function dissolve(progress: number) {
        if (last === progress) return;
        last = progress;
        for (let i = 0; i < cells.length; i++) {
            const cell = cells[i];
            const { rotation, scale } = sampleWorldCell(progress, cell, sample);
            turn.setFromEuler(euler.set(rotation.x, rotation.y, rotation.z));
            for (let j = i * 6; j < i * 6 + 6; j++) {
                corner
                    .fromBufferAttribute(flat, j)
                    .sub(cell.center)
                    .applyQuaternion(turn)
                    .multiplyScalar(scale)
                    .add(cell.center);
                position.setXYZ(j, corner.x, corner.y, corner.z);
            }
        }
        position.needsUpdate = true;
    }
    return { geometry, dissolve };
}

export function createTravelWall(
    scene: Scene,
    root: HTMLElement,
    camera: PerspectiveCamera
) {
    const image = wallImage(root);
    if (!image) return;
    const aspect = image.width / image.height;
    const map = new CanvasTexture(image);
    map.colorSpace = SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = LinearFilter;
    map.center.set(0.5, 0.5);
    const material = new MeshBasicMaterial({
        map,
        fog: false,
        toneMapped: false,
    });
    const tiles = wallTiles(aspect);
    const mesh = new Mesh(tiles.geometry, material);
    mesh.name = "home-travel-wall";
    mesh.frustumCulled = false;
    const addCamera = !camera.parent;
    if (addCamera) scene.add(camera);
    camera.add(mesh);
    let disposed = false;
    function update(dissolve: number, isolate: number) {
        if (disposed) return;
        mesh.visible = dissolve < 1;
        if (!mesh.visible) return;
        // Fit the current frustum, including zoom and off-axis framing. The
        // wall stays behind the visitor as the camera turns and moves in.
        const p = camera.projectionMatrix.elements;
        const depth =
            camera.near + Math.min(64, camera.far - camera.near) * 0.7;
        const width = depth / p[0],
            height = depth / p[5];
        mesh.position.set(width * p[8], height * p[9], -depth);
        mesh.scale.set(width / aspect, height, height);
        const t = MathUtils.smoothstep(isolate, 0, 1);
        // Recede slightly into the clamped rim of the image. Keep the
        // surface opaque right up to the moment each tile actually flips.
        map.repeat.setScalar(1 + 0.045 * t);
        const light = 1 - 0.55 * t;
        material.color.setRGB(light, light, light, SRGBColorSpace);
        tiles.dissolve(dissolve);
    }
    update(0, 0);
    return {
        update,
        dispose() {
            if (disposed) return;
            disposed = true;
            camera.remove(mesh);
            if (addCamera) scene.remove(camera);
            tiles.geometry.dispose();
            material.dispose();
            map.dispose();
            image.width = image.height = 0;
        },
    };
}
