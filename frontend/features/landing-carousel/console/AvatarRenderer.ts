import {
    BufferAttribute,
    BufferGeometry,
    Color,
    MeshBasicMaterial,
    PerspectiveCamera,
    Scene,
    SkinnedMesh,
    WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Character } from "./AvatarLooks";
import { makeIdle } from "./idle";

// Each Regular is a single unlit, skinned mesh. The ranges are the shirt
// and collar vertices in the bundled VRMs. Gain accounts for the baked dye.
export const shirtMasks: Record<string, [number, number, number]> = {
    "regulars-orange": [1053, 1522, 1.22],
    "regulars-orbit": [1082, 1537, 10.7],
    "regulars-haze": [1084, 1627, 1.8],
    "regulars-ember": [1083, 1550, 1.22],
    "regulars-tide": [1048, 1517, 1.22],
    "regulars-lemon": [1052, 1595, 3.6],
    "regulars-luna": [928, 1383, 8.1],
    "regulars-lime": [1053, 1522, 9.2],
};

type Body = SkinnedMesh<BufferGeometry, MeshBasicMaterial>;

function shade(
    mesh: Body,
    id: string,
    dye: { value: Color },
    tinted: { value: number }
) {
    mesh.frustumCulled = false;
    const [start, end, gain] = shirtMasks[id] ?? [0, 0, 1];
    const mask = new Uint8Array(mesh.geometry.attributes.position.count);
    mask.fill(1, start, end);
    mesh.geometry.setAttribute("shirt", new BufferAttribute(mask, 1));

    // Preserve the shadows in the baked cloth and catch warm and cool
    // screen light on opposite edges of the silhouette.
    mesh.material.onBeforeCompile = (shader) => {
        shader.uniforms.dye = dye;
        shader.uniforms.tinted = tinted;
        shader.uniforms.gain = { value: gain };
        const varyings = "varying float fabric; varying vec3 edgeNormal;\n";
        shader.vertexShader =
            varyings +
            "attribute float shirt;\n" +
            shader.vertexShader.replace(
                "#include <skinnormal_vertex>",
                `
                #include <skinnormal_vertex>
                fabric = shirt;
                edgeNormal = normalize(normalMatrix * objectNormal);
            `
            );
        shader.fragmentShader =
            varyings +
            "uniform vec3 dye; uniform float tinted; uniform float gain;\n" +
            shader.fragmentShader.replace(
                "#include <opaque_fragment>",
                `
                vec3 n = normalize(edgeNormal);
                float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.5);
                float luma = dot(outgoingLight, vec3(.28, .56, .16));
                vec3 cloth = dye * pow(max(.001, luma), .65) * gain;
                outgoingLight = mix(outgoingLight, cloth, fabric * tinted);
                outgoingLight *= .98 + .21 * n.y - .09 * n.x;
                outgoingLight += rim * max(0.0, n.y * .32 + .58)
                    * (vec3(.62,.71,1.) * max(0.,n.x) + vec3(1.,.71,.41) * max(0.,-n.x));
                #include <opaque_fragment>
            `
            );
    };
}

function release(mesh: Body) {
    mesh.skeleton.dispose();
    mesh.geometry.dispose();
    const texture = mesh.material.map;
    texture?.image?.close?.();
    texture?.dispose();
    mesh.material.dispose();
}

export function createAvatarRenderer(
    canvas: HTMLCanvasElement,
    ready: (value: boolean) => void
) {
    const context = canvas.getContext("webgl2", {
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
    });
    if (!context) return null;
    const renderer = new WebGLRenderer({
        canvas,
        context,
        alpha: true,
        antialias: true,
    });
    const scene = new Scene();
    const camera = new PerspectiveCamera(21, 0.58, 0.1, 30);
    camera.position.set(0, 1.19, 6.15);
    camera.lookAt(0, 1.04, 0);

    const loader = new GLTFLoader();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dye = { value: new Color() };
    const tinted = { value: 0 };
    let avatar: {
        id: string;
        mesh: Body;
        animate: ReturnType<typeof makeIdle>;
    };
    let request: AbortController;
    let frame = 0,
        last = 0,
        yaw = 0,
        angle = 0,
        look = 0,
        focus = false;

    function draw(now: number, snap = false) {
        if (!avatar || document.hidden || context.isContextLost()) return;
        const rate =
            reduced.matches || snap ? 1 : 1 - Math.exp((last - now) / 100);
        look += (Number(focus) - look) * rate;
        yaw += (angle - yaw) * rate;
        const model = scene.children[0];
        model.rotation.y = Math.PI - 0.39 + yaw + look * 0.14;
        avatar.animate(reduced.matches ? 0 : now / 1000, look);
        renderer.render(scene, camera);
        last = now;
    }

    function tick(now: number) {
        if (now - last >= 1000 / 32) draw(now);
        frame = requestAnimationFrame(tick);
    }
    function resume() {
        cancelAnimationFrame(frame);
        if (!avatar || document.hidden || context.isContextLost()) return;
        draw(performance.now(), true);
        ready(true);
        if (!reduced.matches) frame = requestAnimationFrame(tick);
    }
    function resize() {
        // The CSS turntable grows when opened. Keep the backing texture
        // stable for the entire transition and cap its size on large screens.
        const height = Math.round(
            Math.min(1380, innerHeight * (innerWidth < 790 ? 0.92 : 1.18))
        );
        if (canvas.height !== height)
            renderer.setSize(Math.round(height * 0.58), height, false);
        draw(performance.now(), true);
    }
    function lost() {
        cancelAnimationFrame(frame);
        ready(false);
    }
    function clear() {
        if (avatar) release(avatar.mesh);
        avatar = undefined;
        scene.clear();
    }

    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", resume);
    reduced.addEventListener("change", resume);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", resume);

    return {
        async change({ id, url }: Character) {
            request?.abort();
            if (avatar?.id === id) return resume();
            request = new AbortController();
            const { signal } = request;
            try {
                const response = await fetch(url, { signal });
                if (!response.ok) throw new Error("Avatar unavailable");
                const { scene: model } = await loader.parseAsync(
                    await response.arrayBuffer(),
                    ""
                );
                const mesh = model.getObjectByProperty(
                    "isSkinnedMesh",
                    true
                ) as Body;
                if (signal.aborted) return release(mesh);
                shade(mesh, id, dye, tinted);
                const animate = makeIdle(model);
                clear();
                avatar = { id, mesh, animate };
                scene.add(model);
                resume();
            } catch {
                if (signal.aborted) return;
                // A visibility change must not bring back the previous look.
                clear();
                lost();
            }
        },
        paint(color: string) {
            tinted.value = Number(!!color);
            if (color) dye.value.set(color);
            if (reduced.matches) draw(0);
        },
        aim(active: boolean) {
            focus = active;
            if (reduced.matches) draw(0);
        },
        turn(value: number, drag = false) {
            // Take the short way home after multiple full turns.
            if (!value && !drag) yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
            angle = value;
            if (reduced.matches || drag) draw(performance.now(), true);
        },
        dispose() {
            request?.abort();
            cancelAnimationFrame(frame);
            window.removeEventListener("resize", resize);
            document.removeEventListener("visibilitychange", resume);
            reduced.removeEventListener("change", resume);
            canvas.removeEventListener("webglcontextlost", lost);
            canvas.removeEventListener("webglcontextrestored", resume);
            clear();
            renderer.dispose();
            renderer.forceContextLoss();
        },
    };
}
