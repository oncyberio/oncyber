// Runs the lobby's own avatar code on avatar files, outside the app: the
// visitor's own avatar is drawn live, other visitors through the crowd
// that bakes each file's motion. What draws here is what the lobby draws.
import * as THREE from "three/webgpu";
import { createAvatar } from "../../../frontend/features/lobby/webgpu/avatarAdapter";
import type { LobbyAvatar } from "../../../frontend/features/lobby/webgpu/avatarAdapter";
import { LobbyAvatarCrowd } from "../../../frontend/features/lobby/webgpu/avatarCrowd";

interface Spec {
    /** Files drawn live, as a visitor's own avatar is. */
    live?: string[];
    /** Files drawn through the crowd, as other visitors are. */
    crowd?: string[];
    /** How many of each crowd file. */
    copies?: number;
    motion?: "idle" | "walk";
    /** Seconds of motion before the picture. */
    after?: number;
    /** From behind and above, as the lobby looks at its visitor. */
    view?: "front" | "lobby" | "face";
    gap?: number;
}

declare global {
    interface Window {
        __spec: { lobby: Spec; width: number; height: number };
        __done?: unknown;
        __error?: string;
    }
}

async function main() {
    const { lobby: spec, width, height } = window.__spec;
    const renderer = new THREE.WebGPURenderer({
        antialias: true,
        forceWebGL: true,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(1);
    document.body.style.margin = "0";
    document.body.appendChild(renderer.domElement);
    await renderer.init();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8f9aa6);
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(60, 60),
        new THREE.MeshBasicMaterial({ color: 0x7c8894 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const crowd = new LobbyAvatarCrowd(scene, renderer, true);
    const made: { avatar: LobbyAvatar; path: string; how: string }[] = [];
    for (const url of spec.live ?? [])
        made.push({ avatar: await createAvatar(url), path: url, how: "live" });
    for (const url of spec.crowd ?? [])
        for (let i = 0; i < (spec.copies ?? 1); i++) {
            const avatar = await crowd.create(url);
            made.push({
                avatar,
                path: url,
                // A file the crowd cannot bake comes back as a live avatar.
                how: avatar.root.userData.lobbyNativeAvatar
                    ? "live (crowd refused)"
                    : "crowd",
            });
        }
    const gap = spec.gap ?? 0.95;
    const columns =
        spec.view === "lobby" ? Math.ceil(Math.sqrt(made.length)) : made.length;
    made.forEach(({ avatar }, i) => {
        const column = i % columns;
        const row = Math.floor(i / columns);
        avatar.root.position.set(
            (column - (columns - 1) / 2) * gap + (row % 2) * gap * 0.5,
            0,
            -row * gap * 1.4
        );
        // The lobby's rig faces away from +Z; the front views turn it round.
        avatar.root.rotation.y = spec.view === "lobby" ? 0 : Math.PI;
        scene.add(avatar.root);
    });

    const motion =
        spec.motion === "walk"
            ? { speed: 1.5, grounded: true, warping: true }
            : { speed: 0, grounded: true, warping: true };
    const steps = Math.round((spec.after ?? 1) * 30);
    for (let s = 0; s < steps; s++)
        for (const { avatar } of made)
            avatar.update(1 / 30, undefined, motion as never);

    const camera = new THREE.PerspectiveCamera(58, width / height, 0.05, 200);
    const wide = ((columns - 1) * gap) / 2 + 0.7;
    if (spec.view === "lobby") {
        camera.position.set(0, 2.1, 3.3);
        camera.lookAt(0, 1.2, -2);
    } else if (spec.view === "face") {
        camera.fov = 30;
        const far = Math.max(0.5, wide) / Math.tan((15 * Math.PI) / 180);
        camera.position.set(0, 1.58, (far * height) / width + 0.6);
        camera.lookAt(0, 1.55, 0);
    } else {
        const far =
            Math.max(wide / (width / height), 1.05) /
            Math.tan((29 * Math.PI) / 180);
        camera.position.set(0, 1.0, far + 0.4);
        camera.lookAt(0, 0.92, 0);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // Counted at the GL calls: this build keeps no count on the fallback.
    const gl = (renderer.backend as unknown as { gl: WebGL2RenderingContext })
        .gl;
    let draws = 0;
    let triangles = 0;
    for (const name of ["drawElements", "drawElementsInstanced"] as const) {
        const real = gl[name].bind(gl) as (...a: number[]) => void;
        (gl as unknown as Record<string, unknown>)[name] = (...a: number[]) => {
            draws++;
            triangles += (a[1] / 3) * (name === "drawElements" ? 1 : a[4]);
            real(...a);
        };
    }
    crowd.flush(camera);
    await renderer.renderAsync(scene, camera);
    await new Promise((done) => setTimeout(done, 400));
    draws = 0;
    triangles = 0;
    crowd.flush(camera);
    await renderer.renderAsync(scene, camera);
    window.__done = {
        avatars: made.map(({ path, how, avatar }) => ({
            file: path.split("/").pop(),
            how,
            height: +avatar.height.toFixed(2),
        })),
        draws,
        triangles: Math.round(triangles),
        crowd: crowd.stats,
    };
}

main().catch((error) => {
    window.__error = String(error?.stack ?? error);
});
