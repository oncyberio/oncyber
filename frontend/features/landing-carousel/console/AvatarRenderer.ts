import { arrivalLight } from "./arrivalLight";
import { shareGameFigure } from "./gameFigure";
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
import { cubicBezier } from "framer-motion";
import { orbitMs } from "./useJump";
import { avatarTurnCurve, type Character } from "./AvatarLooks";
import { makeIdle } from "./idle";
import { avatarFrame, followGrid } from "./avatarFrame";
import { crossing, type BriefCamera } from "./briefCamera";
import { readyAt } from "./briefMachine";
import { createLeap } from "./gamePose";
import type { Cap } from "./BuilderCap";
import { phoneHome } from "./display";

import { shirtMasks } from "@features/avatar-picker/regularShirts";
export { shirtMasks } from "@features/avatar-picker/regularShirts";

export type Body = SkinnedMesh<BufferGeometry, MeshBasicMaterial>;

export function shade(
    mesh: Body,
    id: string,
    dye: { value: Color },
    tinted: { value: number },
    light = arrivalLight(mesh)
) {
    mesh.frustumCulled = false;
    const [start, end, gain] = shirtMasks[id] ?? [0, 0, 1];
    const mask = new Uint8Array(mesh.geometry.attributes.position.count);
    mask.fill(1, start, end);
    mesh.geometry.setAttribute("shirt", new BufferAttribute(mask, 1));

    // Preserve the shadows in the baked cloth and catch warm and cool
    // screen light on opposite edges of the silhouette.
    mesh.material.onBeforeCompile = (shader) => {
        shader.uniforms.arrivalBeam = { value: light.beam };
        shader.uniforms.arrivalFill = { value: light.fill };
        shader.uniforms.arrivalSun = { value: light.sun };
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
            "uniform vec4 arrivalBeam; uniform vec3 arrivalFill, arrivalSun;\n" +
            "uniform vec3 dye; uniform float tinted; uniform float gain;\n" +
            shader.fragmentShader.replace(
                "#include <opaque_fragment>",
                `
                vec3 n = normalize(edgeNormal);
                float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.5);
                float luma = dot(outgoingLight, vec3(.28, .56, .16));
                vec3 cloth = dye * pow(max(.001, luma), .65) * gain;
                outgoingLight = mix(outgoingLight, cloth, fabric * tinted);
                vec3 fabricColor = outgoingLight;
                outgoingLight *= .98 + .21 * n.y - .09 * n.x;
                outgoingLight += rim * max(0.0, n.y * .32 + .58)
                    * (vec3(.62,.71,1.) * max(0.,n.x) + vec3(1.,.71,.41) * max(0.,-n.x));
                vec3 sunDir = mat3(viewMatrix) * arrivalBeam.xyz;
                vec3 daylight = arrivalFill + arrivalSun * max(0., dot(n, sunDir));
                outgoingLight = mix(outgoingLight, fabricColor * daylight, arrivalBeam.w);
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

// The canvas is cut to the Regulars of the picker. Whoever is taller than the
// tallest of them stands as tall as that one, as avatars do in the lobby.
const tallest = 2.034;

const front = Math.PI - 0.39;
const back = 2 * Math.PI;
const turnEase = cubicBezier(...avatarTurnCurve);

// Use elapsed time rather than frame counts. On a slow connection a model
// can arrive part way through the move, or after the lobby is already open.
function turnProgress(elapsed: number) {
    const t = Math.min(1, Math.max(0, elapsed / orbitMs));
    return turnEase(t);
}

export function createAvatarRenderer(
    canvas: HTMLCanvasElement,
    visible: (id: string | null) => void
) {
    let context: WebGL2RenderingContext;
    try {
        context =
            canvas.getContext("webgl2", {
                alpha: true,
                antialias: true,
                powerPreference: "low-power",
            }) ??
            canvas.getContext("webgl2", { alpha: true, antialias: false });
    } catch {
        // Some browsers block WebGL entirely but still support 2D canvas.
    }
    const software = context ? null : canvas.getContext("2d");
    if (!context && !software) return null;
    const renderer = context
        ? new WebGLRenderer({
              canvas,
              context,
              alpha: true,
              antialias: true,
          })
        : null;
    canvas.dataset.avatarRenderer = renderer ? "webgl2" : "software";
    const scene = new Scene();
    const camera = new PerspectiveCamera(21, 0.58, 0.1, 30);
    camera.position.set(0, 1.19, 6.15);
    camera.lookAt(0, 1.04, 0);

    const loader = new GLTFLoader();
    const follow = followGrid(camera);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const phone = window.matchMedia(phoneHome);
    const dye = { value: new Color() };
    const tinted = { value: 0 };
    let avatar: {
        id: string;
        mesh: Body;
        animate: ReturnType<typeof makeIdle>;
        raster?: (dye: Color | null, cap?: Cap) => void;
        cap?: Cap;
        gesture?: (phase: number) => void;
        loading?: Promise<void>;
    };
    let request: AbortController;
    const accessory = new AbortController();
    let failed: Character;
    let retry: number;
    let game = false;
    let brief: BriefCamera;
    const leap = createLeap();
    let building = false,
        phase = 0;
    let started = 0,
        from = 0,
        target = 0,
        progress = 0;
    let shaderFailed = false,
        covered = false;
    if (renderer)
        renderer.debug.onShaderError = () => {
            shaderFailed = true;
        };
    let frame = 0,
        last = 0,
        yaw = 0,
        angle = 0,
        dragging = false,
        look = 0,
        focus = false;

    function draw(now: number, snap = false) {
        if (
            trip.held ||
            !avatar ||
            document.hidden ||
            context?.isContextLost() ||
            software?.isContextLost?.()
        )
            return false;
        const still = reduced.matches || covered;
        const rate = still || snap ? 1 : 1 - Math.exp((last - now) / 100);
        look += (Number(focus) - look) * rate;
        yaw = dragging ? angle : yaw + (angle - yaw) * rate;
        dragging = false;
        const model = scene.children[0];
        const blend = still ? 1 : turnProgress(now - started);
        progress = from + (target - from) * blend;
        const pose = leap.step(now - last, game && !target, still, model);
        const motion = crossing(brief, now, still);
        follow(motion?.zoom ?? (brief ? 1 : 0));
        model.rotation.y =
            (front +
                (Math.PI / 2 - front) * (motion?.turn || 0) +
                yaw +
                look * 0.14 -
                pose * 0.3) *
                (1 - progress) +
            back * progress;
        avatar.animate(
            still ? 0 : now / 1000,
            look * (1 - progress),
            pose,
            motion?.walk,
            motion?.seconds,
            brief?.stride
        );
        if (avatar.gesture) {
            const step = Math.max(0, now - last);
            phase =
                still || target
                    ? Number(building && !target)
                    : building
                    ? Math.min(1, phase + step / 1350)
                    : Math.max(0, phase - step / 880);
            avatar.gesture(phase);
        }
        try {
            if (renderer) renderer.render(scene, camera);
            else {
                scene.updateMatrixWorld(true);
                camera.updateMatrixWorld();
                avatar.raster(tinted.value ? dye.value : null, avatar.cap);
            }
        } catch {
            lost();
            return false;
        }
        if (shaderFailed) {
            lost();
            return false;
        }
        last = now;
        return true;
    }

    function tick(now: number) {
        const turning = progress !== target;
        // Limit CPU work while idle and coalesce pointer moves into frames.
        const gesturing =
            leap.weight !== Number(game && !target) ||
            (!!avatar?.gesture && phase !== Number(building && !target));
        const walking = brief && now - brief.started < readyAt;
        const moving =
            turning ||
            dragging ||
            gesturing ||
            walking ||
            Math.abs(angle - yaw) > 0.001;
        const interval = software
            ? 1000 / (moving ? 24 : 12)
            : turning || dragging || gesturing || walking
            ? 0
            : 1000 / (phone.matches && !moving && !focus ? 24 : 32);
        const settled = turning && now - started >= orbitMs;
        if ((settled || now - last >= interval) && !draw(now)) return;
        frame = requestAnimationFrame(tick);
    }
    function resume() {
        cancelAnimationFrame(frame);
        if (!draw(performance.now(), true)) return;
        visible(avatar.id);
        if (!reduced.matches && !covered) frame = requestAnimationFrame(tick);
    }
    function wake() {
        if (trip.held) return;
        if (failed && !document.hidden) void change(failed, true);
        else resume();
    }
    function restored() {
        shaderFailed = false;
        wake();
    }
    function resize() {
        if (trip.held) return;
        // The CSS turntable grows when opened. Keep the backing texture
        // stable for the entire transition and cap its size on large screens.
        const height = Math.round(
            Math.min(
                software ? 540 : phone.matches ? 768 : 1380,
                innerHeight * (innerWidth < 790 ? 0.92 : 1.18),
                phone.matches ? innerWidth * 1.5 : Infinity
            )
        );
        if (height <= 0) return;
        const frame = renderer
            ? avatarFrame(camera, canvas, height, false)
            : { width: Math.round(height * 0.58), height };
        if (canvas.height === frame.height && canvas.width === frame.width)
            return;
        if (renderer) renderer.setSize(frame.width, frame.height, false);
        else {
            canvas.width = frame.width;
            canvas.height = frame.height;
        }
        resume();
    }
    function lost(event?: Event) {
        event?.preventDefault();
        cancelAnimationFrame(frame);
        visible(null);
    }
    function clear() {
        if (avatar?.cap) {
            avatar.cap.removeFromParent();
            disposeCap(avatar.cap);
        }
        phase = 0;
        if (avatar) release(avatar.mesh);
        avatar = undefined;
        scene.clear();
    }

    function disposeCap(cap: Cap) {
        cap.geometry.dispose();
        cap.material.map?.image?.close?.();
        cap.material.map?.dispose();
        cap.material.dispose();
    }

    async function equip(current: typeof avatar) {
        const response = await fetch("/console-home/builder.glb", {
            signal: accessory.signal,
        });
        if (!response.ok) throw new Error("Cap unavailable");
        if (current !== avatar) return;
        const [{ fitBuilderCap }, asset] = await Promise.all([
            import("./BuilderCap"),
            loader.parseAsync(await response.arrayBuffer(), ""),
        ]);
        const cap = asset.scene.children[0] as Cap;
        if (current !== avatar) return disposeCap(cap);
        current.cap = cap;
        current.gesture = fitBuilderCap(
            scene.children[0],
            current.mesh,
            current.id,
            cap
        );
        resume();
    }

    function builder(value: boolean) {
        building = value;
        const current = avatar;
        if (value && current && !current.cap) {
            return (current.loading ??= equip(current).catch(() => {
                // The accessory is optional. Retry it on the next visit to Create.
                current.loading = undefined;
            }));
        }
        if (reduced.matches || covered) draw(performance.now());
    }

    async function change(character: Character, retried = false) {
        if (trip.held) return;
        const { id, url } = character;
        const source = retried ? url : character.urlCompressed || url;
        clearTimeout(retry);
        failed = undefined;
        request?.abort();
        if (avatar?.id === id) return resume();
        cancelAnimationFrame(frame);
        request = new AbortController();
        const { signal } = request;
        try {
            const [response, cpu] = await Promise.all([
                fetch(source, {
                    signal,
                    cache:
                        retried && character.urlCompressed === url
                            ? "reload"
                            : "default",
                }),
                software ? import("./AvatarSoftware") : null,
            ]);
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
            if (!mesh.material.map) {
                release(mesh);
                throw new Error("Avatar texture unavailable");
            }
            mesh.geometry.computeBoundingBox();
            const height = mesh.geometry.boundingBox.max.y;
            model.scale.setScalar(Math.min(1, tallest / height));
            try {
                const animate = makeIdle(model);
                if (renderer) shade(mesh, id, dye, tinted, arrivalLight(model));
                const raster = cpu?.createSoftwareAvatar(
                    software,
                    camera,
                    mesh,
                    shirtMasks[id]
                );
                clear();
                avatar = { id, mesh, animate, raster };
            } catch (error) {
                release(mesh);
                throw error;
            }
            scene.add(model);
            resume();
            if (building) void builder(true);
        } catch {
            if (signal.aborted) return;
            // A missing WebP texture or stale deployment can use the full VRM.
            if (
                source !== url &&
                navigator.onLine !== false &&
                !document.hidden
            )
                return change(character, true);
            // A visibility change must not bring back the previous look.
            clear();
            lost();
            failed = character;
            if (!retried && !document.hidden && navigator.onLine !== false)
                retry = window.setTimeout(
                    () => void change(character, true),
                    1500
                );
        }
    }
    const trip = shareGameFigure(
        canvas,
        () => {
            if (!renderer || !avatar || covered || context.isContextLost())
                return;
            const current = avatar;
            const model = scene.children[0];
            return {
                model,
                camera,
                scene,
                height: current.mesh.geometry.boundingBox.max.y * model.scale.y,
                render: (lens) => renderer.render(scene, lens),
                resize: (w, h) => renderer.setSize(w, h, false),
                idle: (time) => current.animate(time / 1000, 0),
                async prepare() {
                    const { prepareRegularTravel } = await import(
                        "./regularTravel"
                    );
                    const sample = await prepareRegularTravel(model, {
                        waitForPack: false,
                    });
                    return (elapsed, alignmentMs, group) => {
                        current.animate(elapsed / 1000, 0);
                        sample(elapsed, alignmentMs, group);
                    };
                },
            };
        },
        () => cancelAnimationFrame(frame),
        () => {
            resize();
            resume();
        },
        () => {
            accessory.abort();
            request?.abort();
            clearTimeout(retry);
            cancelAnimationFrame(frame);
            window.removeEventListener("resize", resize);
            window.removeEventListener("online", wake);
            window.removeEventListener("pageshow", wake);
            document.removeEventListener("visibilitychange", wake);
            reduced.removeEventListener("change", resume);
            canvas.removeEventListener("console-travel-frame", present);
            canvas.removeEventListener(lostEvent, lost);
            canvas.removeEventListener(restoredEvent, restored);
            clear();
            renderer?.dispose();
            renderer?.forceContextLoss();
        }
    );
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    document.addEventListener("visibilitychange", wake);
    reduced.addEventListener("change", resume);
    const lostEvent = software ? "contextlost" : "webglcontextlost";
    const restoredEvent = software ? "contextrestored" : "webglcontextrestored";
    const present = () => draw(performance.now());
    canvas.addEventListener("console-travel-frame", present);
    canvas.addEventListener(lostEvent, lost);
    canvas.addEventListener(restoredEvent, restored);

    return {
        change,
        builder,
        gameFocus(value: boolean) {
            game = value;
        },
        setBrief(value?: BriefCamera) {
            brief = value;
            if (value) focus = false;
            if (reduced.matches || covered) draw(performance.now());
        },
        software: !!software,
        setCovered(value: boolean) {
            if (covered === value) return;
            covered = value;
            // Keep the one pose drawn on load, and spend nothing on frames
            // nobody sees.
            if (covered) cancelAnimationFrame(frame);
            else resume();
        },
        turnToLobby(turning: boolean, when = performance.now()) {
            if (target === Number(turning)) return;
            focus = false;
            from = progress;
            target = Number(turning);
            started = when;
            if (reduced.matches || covered) draw(performance.now());
        },
        paint(color: string) {
            tinted.value = Number(!!color);
            if (color) dye.value.set(color);
            if (reduced.matches || covered || software) draw(performance.now());
        },
        aim(active: boolean) {
            focus = active;
            if (reduced.matches) draw(0);
        },
        turn(value: number, drag = false) {
            // Take the short way home after multiple full turns.
            if (!value && !drag) yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
            angle = value;
            dragging = drag;
            if (reduced.matches || covered) draw(performance.now(), true);
        },
        dispose: trip.dispose,
    };
}
