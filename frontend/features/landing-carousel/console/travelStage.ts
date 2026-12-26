import {
    DataTexture,
    LinearFilter,
    Mesh,
    MeshBasicMaterial,
    PerspectiveCamera,
    PlaneGeometry,
    RGBAFormat,
    RingGeometry,
} from "three";
import {
    createTravelGlowTexture,
    sampleTravelGlowAngle,
} from "@features/lobby/travelGlowTexture";
import {
    TRAVEL_ISOLATE_MS,
    TRAVEL_DEPARTURE_MS,
    TRAVEL_DISSOLVE_AT_MS,
    WORLD_DISSOLVE_MS,
} from "@features/lobby/worldTravelTiming";
import { TRAVEL_ANIMATION_PLAY_MS } from "@features/lobby/travelAnimationPack";
import { ALIGN_MS, GAME_CROUCH_MS } from "./gameCrouch";
import { consoleStage } from "@styles/tokens/consoleStage";
import type { LiveDeparture } from "@utils/nativeWorldTravel";
import { gameFigure, type GameFigure } from "./gameFigure";
import { createTravelWall } from "./travelWall";

// Keep the brisk clap, then let the knees bend and settle at lobby speed.
// The game may load at any point. Preserve the wide crouch until it's ready.
const pace = 1.45;
const bend = TRAVEL_DEPARTURE_MS - TRAVEL_ANIMATION_PLAY_MS.TRAVEL_CROUCH_DOWN;
const readyAt = bend / pace + GAME_CROUCH_MS - bend;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
function ease(value: number) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
}
export function stageTime(ms: number) {
    const time = Math.min(ms * pace, bend) + Math.max(0, ms - bend / pace);
    return {
        time,
        isolate: ease(ms / 620),
        dissolve: clamp((time - TRAVEL_DISSOLVE_AT_MS) / WORLD_DISSOLVE_MS),
        halo: ms - TRAVEL_DISSOLVE_AT_MS / pace,
        settled: ms >= readyAt,
    };
}

export function entryView() {
    return {
        cameraOffset: { x: 0, y: 1.86, z: 3.94 },
        cameraTargetOffset: { x: 0, y: 1.01, z: 0 },
        avatarHeight: 1.8,
        avatarLift: 0,
        avatarRotation: Math.PI,
        cameraMode: "third-person" as const,
        fov: 50,
    };
}

/** A small contact shadow stays at the feet while the TV and its
 * reflection fall away. The cool edge catches the light of the halo. */
function floorLight() {
    const size = 64;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const radius =
                Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
            const edge = ease((radius - 0.16) / 0.45);
            const at = 4 * (y * size + x);
            pixels[at] = pixels[at + 1] = edge * 48;
            pixels[at + 2] = edge * 65;
            pixels[at + 3] = 170 * (1 - ease(radius)) * (1 - 0.45 * edge);
        }
    const map = new DataTexture(pixels, size, size, RGBAFormat);
    map.minFilter = map.magFilter = LinearFilter;
    map.needsUpdate = true;
    return map;
}
function floorHalo() {
    const texture = createTravelGlowTexture({
        DataTexture,
        LinearFilter,
        RGBAFormat,
    });
    const material = {
        transparent: true,
        depthWrite: false,
        toneMapped: false,
    };
    const ring = new Mesh(
        new RingGeometry(0.788, 0.797, 128),
        new MeshBasicMaterial(material)
    );
    const glow = new Mesh(
        new PlaneGeometry(2, 2),
        new MeshBasicMaterial({ ...material, map: texture })
    );
    const light = floorLight();
    const floor = new Mesh(
        new PlaneGeometry(2.5, 2.1),
        new MeshBasicMaterial({ ...material, map: light })
    );
    floor.position.z = -0.023;
    ring.add(floor);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.026;
    glow.position.z = 0.001;
    ring.add(glow);
    return {
        ring,
        tick(elapsed: number) {
            const k = ease(elapsed / 180);
            ring.material.opacity = k * 0.34;
            glow.material.opacity = k;
            glow.rotation.z = sampleTravelGlowAngle(elapsed);
        },
        dispose() {
            ring.removeFromParent();
            texture.dispose();
            light.dispose();
            for (const part of [ring, glow, floor]) {
                part.geometry.dispose();
                part.material.dispose();
            }
        },
    };
}

/** Expand the off-centre portrait into a full camera without changing the
 * silhouette at frame zero. The final lens is sent to the game's renderer. */
export function frameStage(
    camera: PerspectiveCamera,
    source: GameFigure,
    portrait: { x: number; y: number; height: number },
    aspect: number,
    t: number
) {
    const view = entryView();
    const from = source.camera;
    const scale = source.height / view.avatarHeight;
    const mix = (a: number, b: number) => a + (b - a) * t;
    const fov =
        (Math.atan(Math.tan((from.fov * Math.PI) / 360) / portrait.height) *
            360) /
        Math.PI;
    camera.fov = mix(fov, view.fov);
    // Move around the planted feet. Fold the portrait yaw into the camera
    // orbit, leaving the model at its real in-game heading throughout.
    const azimuth = (Math.PI - source.model.rotation.y) * (1 - t);
    const distance = mix(from.position.z, view.cameraOffset.z * scale);
    camera.position.set(
        Math.sin(azimuth) * distance,
        mix(from.position.y, view.cameraOffset.y * scale),
        Math.cos(azimuth) * distance
    );
    const focus = from.position.y + from.position.z * Math.tan(from.rotation.x);
    camera.lookAt(0, mix(focus, view.cameraTargetOffset.y * scale), 0);
    camera.setViewOffset(
        aspect,
        1,
        (0.5 - portrait.x) * aspect * (1 - t),
        (0.5 - portrait.y) * (1 - t),
        aspect,
        1
    );
}

export function liveStage(
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    source: GameFigure,
    prepared: ReturnType<GameFigure["prepare"]>
): LiveDeparture {
    return {
        view: entryView(),
        mount(overlay) {
            const figure = canvas.closest<HTMLElement>("[data-console-figure]");
            const rect = figure?.getBoundingClientRect();
            if (!rect?.width || !rect.height || !source.height) return;
            const { scene, model } = source;
            const owner = gameFigure(canvas);
            if (owner?.read()?.model !== model) return;
            const anchor = canvas.nextSibling;
            const style = canvas.style.cssText;
            const original = {
                yaw: model.rotation.y,
                width: canvas.width,
                height: canvas.height,
            };
            const portrait = {
                x: (rect.x + rect.width / 2) / innerWidth,
                y: (rect.y + rect.height / 2) / innerHeight,
                height: rect.height / innerHeight,
            };
            const lens = new PerspectiveCamera(50, 1, 0.04, 80);
            scene.add(lens);
            const halo = floorHalo();
            halo.ring.scale.setScalar(source.height / 1.8);
            scene.add(halo.ring);
            const wall = createTravelWall(scene, root, lens);
            const release = owner.claim();
            if (!release) {
                wall?.dispose();
                halo.dispose();
                lens.removeFromParent();
                return;
            }
            let resolve: () => void;
            const posed = new Promise<void>((done) => {
                resolve = done;
            });
            let pose: Awaited<ReturnType<GameFigure["prepare"]>>;
            let alignAt = Infinity;
            let deadline: ReturnType<typeof setTimeout>;
            let frame = 0,
                last = 0,
                width = 0,
                height = 0,
                closed = false;
            const motion = window.matchMedia?.(
                "(prefers-reduced-motion: reduce)"
            );
            const started = performance.now();
            void prepared
                .then((draw) => {
                    pose = draw;
                })
                .catch(() => {});
            Object.assign(canvas.style, {
                display: "block",
                position: "absolute",
                inset: "0",
                width: "100%",
                height: "100%",
                opacity: "1",
                pointerEvents: "none",
            });
            overlay.append(canvas);
            if (!wall)
                overlay.style.background = `radial-gradient(ellipse at 50% 67%, ${consoleStage.pool}, transparent 68%),${consoleStage.dark}`;
            // The route can fail or be cancelled before React retires Home.
            // In that case return the *same* canvas and keep its renderer.
            function dispose() {
                if (closed) return;
                closed = true;
                cancelAnimationFrame(frame);
                clearTimeout(deadline);
                resolve();
                try {
                    wall?.dispose();
                    halo.dispose();
                    lens.removeFromParent();
                    model.rotation.y = original.yaw;
                    if (figure.isConnected) {
                        canvas.style.cssText = style;
                        figure.insertBefore(
                            canvas,
                            anchor?.parentNode === figure ? anchor : null
                        );
                        source.resize(original.width, original.height);
                    }
                } finally {
                    release();
                }
            }
            function align() {
                if (closed || motion?.matches) return Promise.resolve();
                const now = performance.now();
                if (!Number.isFinite(alignAt)) {
                    alignAt = Math.max(started + readyAt, now);
                    // Background tabs and lost contexts may stop painting.
                    deadline = setTimeout(
                        resolve,
                        alignAt - now + ALIGN_MS + 220
                    );
                }
                return posed;
            }
            function draw(now: number) {
                if (closed) return;
                const step = stageTime(
                    motion?.matches ? readyAt : Math.max(0, now - started)
                );
                // Keep animation moving on a slow network while leaving
                // most GPU time to the game's first scene.
                if (step.settled && now < alignAt && now - last < 1000 / 24)
                    return;
                const alignmentMs = Math.max(0, now - alignAt);
                if (innerWidth !== width || innerHeight !== height) {
                    width = Math.max(1, innerWidth);
                    height = Math.max(1, innerHeight);
                    const ratio = Math.min(
                        devicePixelRatio || 1,
                        1.5,
                        1600 / Math.max(width, height)
                    );
                    source.resize(
                        Math.round(width * ratio),
                        Math.round(height * ratio)
                    );
                }
                model.rotation.y = original.yaw;
                frameStage(
                    lens,
                    source,
                    portrait,
                    width / height,
                    step.isolate
                );
                model.rotation.y = Math.PI;
                wall?.update(step.dissolve, step.isolate);
                halo.tick(step.halo);
                if (pose && step.time >= TRAVEL_ISOLATE_MS)
                    pose(step.time, alignmentMs);
                else source.idle(now, now - last);
                source.render(lens);
                last = now;
                if (alignmentMs >= ALIGN_MS || motion?.matches) resolve();
            }
            function tick(now: number) {
                try {
                    draw(now);
                    if (!closed && !motion?.matches)
                        frame = requestAnimationFrame(tick);
                } catch {
                    // Never gate a ready game on a dropped graphics context.
                    resolve();
                }
            }
            tick(started);
            return { align, dispose };
        },
    };
}
