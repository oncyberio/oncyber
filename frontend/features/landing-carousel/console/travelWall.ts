import {
    CanvasTexture,
    DataTexture,
    LinearFilter,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    SRGBColorSpace,
    type PerspectiveCamera,
    type Scene,
} from "three";
import { displayGeometry, drawScreen, portraitStage } from "./display";
import { travelFloor } from "./travelFloor";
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
        return { image, cssHeight };
    } catch {
        // A WebView can deny the extra canvas. The traveller can still leave.
        return;
    }
}

/** A fine line of residual light with soft shoulders. Keep it separate from
 * the cover: the image never needs to stretch or squash into a strip. */
function afterglow() {
    const size = 64;
    const data = new Uint8Array(4 * size * size);
    for (let i = 0; i < size * size; i++) {
        const x = Math.abs(((i % size) + 0.5) / size - 0.5) * 2;
        const y = Math.abs((Math.floor(i / size) + 0.5) / size - 0.5) * 2;
        const core = Math.max(0, 1 - y * 20);
        const halo = Math.exp(-y * 5) * 0.27;
        data[i * 4] = 216;
        data[i * 4 + 1] = 225;
        data[i * 4 + 2] = 255;
        data[i * 4 + 3] =
            Math.min(1, core + halo) *
            (1 - MathUtils.smoothstep(x, 0.55, 1)) *
            255;
    }
    const texture = new DataTexture(data, size, size);
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

export function createTravelWall(scene: Scene, root: HTMLElement) {
    const wall = wallImage(root);
    const floor = travelFloor();
    scene.add(floor.ground);
    const { ground } = floor;
    ground.visible = false;
    let disposed = false,
        placed = false;
    let screen = wall && powerDown(wall);
    return {
        update(
            dissolve: number,
            elapsed: number,
            scale: number,
            azimuth: number,
            camera: PerspectiveCamera,
            visibility = 1
        ) {
            if (disposed) return;
            if (!placed) {
                placed = true;
                ground.scale.setScalar(scale);
                ground.rotation.y = azimuth;
                // Project the complete, uncropped TV and its reflection onto
                // the first frame once. No camera parenting or animated UVs.
                screen?.place(camera, scale);
                if (screen) scene.add(screen.mesh);
            }
            // Bring up the pool of light as the reflection fades, then
            // let the full floor settle over the rest of the camera rise.
            const light =
                0.32 * MathUtils.smoothstep(elapsed, 0, 270) +
                0.54 * MathUtils.smoothstep(elapsed, 100, 760);
            ground.material.opacity = (light + 0.14 * dissolve) * visibility;
            ground.visible = ground.material.opacity > 0;
            if (screen) {
                screen.tick(elapsed);
                if (elapsed >= 430) {
                    screen.dispose();
                    screen = undefined;
                }
            }
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            floor.dispose();
            screen?.dispose();
        },
    };
}

function powerDown({
    image,
    cssHeight,
}: NonNullable<ReturnType<typeof wallImage>>) {
    const texture = new CanvasTexture(image);
    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    const plane = new PlaneGeometry(2, 2);
    const material = (map: CanvasTexture | DataTexture) =>
        new MeshBasicMaterial({
            map,
            fog: false,
            toneMapped: false,
            transparent: true,
            depthWrite: false,
        });
    const mesh = new Mesh(plane, material(texture));
    mesh.name = "home-travel-wall";
    mesh.renderOrder = -110;
    const light = afterglow();
    const line = new Mesh(plane, material(light));
    mesh.add(line);
    line.renderOrder = -109;
    const { mid } = displayGeometry(
        image.width,
        image.height,
        1,
        1,
        window.matchMedia?.(portraitStage).matches ??
            image.width < image.height,
        undefined,
        cssHeight
    );
    line.position.y = 1 - 2 * mid;
    return {
        mesh,
        place(eye: PerspectiveCamera, scale: number) {
            const p = eye.projectionMatrix.elements;
            const depth = Math.min(
                eye.far * 0.8,
                eye.position.length() + 11 * scale
            );
            const w = depth / p[0],
                h = depth / p[5];
            mesh.scale.set(w, h, 1);
            mesh.quaternion.copy(eye.quaternion);
            mesh.position
                .set(w * p[8], h * p[9], -depth)
                .applyQuaternion(eye.quaternion)
                .add(eye.position);
        },
        tick(ms: number) {
            mesh.material.opacity = 1 - MathUtils.smoothstep(ms, 0, 270);
            const end = MathUtils.smoothstep(ms, 175, 430);
            line.scale.set(1 - end, 0.054 - end * 0.025, 1);
            line.material.opacity =
                MathUtils.smoothstep(ms, 60, 214) * (1 - end) * 0.88;
        },
        dispose() {
            mesh.removeFromParent();
            plane.dispose();
            mesh.material.dispose();
            line.material.dispose();
            light.dispose();
            texture.dispose();
            image.width = image.height = 0;
        },
    };
}
