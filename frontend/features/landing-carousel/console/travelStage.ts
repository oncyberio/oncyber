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
    warmTravelGlowTexture,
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
const holdFrame = 1000 / 30;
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

const lightSize = 64;
let floorPixels: Uint8Array;

/** A small contact shadow stays at the feet while the TV and its
 * reflection fall away. The cool edge catches the light of the halo. */
function lightPixels() {
    if (floorPixels) return floorPixels;
    const size = lightSize;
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
    floorPixels = pixels;
    return pixels;
}

/** Prepare the two fixed images during idle time without touching WebGL. */
export function warmTravelStage() {
    warmTravelGlowTexture();
    lightPixels();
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
    // One solid texel lets the ring use the very same mapped shader as
    // the shadow. No new program is needed when the halo first lights up.
    const white = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.needsUpdate = true;
    const ring = new Mesh(
        new RingGeometry(0.788, 0.797, 128),
        new MeshBasicMaterial({ ...material, map: white })
    );
    const glow = new Mesh(
        new PlaneGeometry(2, 2),
        new MeshBasicMaterial({ ...material, map: texture })
    );
    const light = new DataTexture(
        lightPixels(),
        lightSize,
        lightSize,
        RGBAFormat
    );
    light.minFilter = light.magFilter = LinearFilter;
    light.needsUpdate = true;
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
            // The contact shadow is a child of the ring and stays visible.
            ring.material.visible = glow.visible = elapsed > 0;
            if (elapsed <= 0) return;
            const k = ease(elapsed / 180);
            ring.material.opacity = k * 0.34;
            glow.material.opacity = k;
            glow.rotation.z = sampleTravelGlowAngle(elapsed);
        },
        dispose() {
            ring.removeFromParent();
            white.dispose();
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
            let wall = createTravelWall(scene, root, lens);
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
                nextHold = 0,
                width = 0,
                height = 0,
                isolated = false,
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
                canvas.removeEventListener("webglcontextlost", failed);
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
            function failed() {
                // A lost WebGL context can leave render() silently doing
                // nothing. Release the lease even if Home is already gone.
                try {
                    dispose();
                } catch {
                    // The renderer may also refuse to resize on return.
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
                // Only pace the waiting loop. Track a clock so a 60Hz
                // display gets a frame every other refresh without drift.
                if (step.settled && now < alignAt) {
                    if (now + 0.5 < nextHold) return;
                    if (now - nextHold > holdFrame) nextHold = now;
                    nextHold += holdFrame;
                }
                const alignmentMs = Math.max(0, now - alignAt);
                if (innerWidth !== width || innerHeight !== height) {
                    isolated = false;
                    width = Math.max(1, innerWidth);
                    height = Math.max(1, innerHeight);
                    // Share GPU memory with the game. Keep one stable size
                    // throughout the move, even on square high-DPI screens.
                    const ratio = Math.min(
                        devicePixelRatio || 1,
                        1.5,
                        1536 / Math.max(width, height),
                        Math.sqrt((1440 * 900) / (width * height))
                    );
                    source.resize(
                        Math.max(1, Math.round(width * ratio)),
                        Math.max(1, Math.round(height * ratio))
                    );
                }
                if (!isolated) {
                    model.rotation.y = original.yaw;
                    frameStage(
                        lens,
                        source,
                        portrait,
                        width / height,
                        step.isolate
                    );
                    model.rotation.y = Math.PI;
                    isolated = step.isolate === 1;
                }
                if (wall && step.dissolve === 1) {
                    // Free the cover and its backing canvas before the
                    // game needs its own textures.
                    wall.dispose();
                    wall = undefined;
                } else wall?.update(step.dissolve, step.isolate);
                halo.tick(step.halo);
                if (pose && step.time >= TRAVEL_ISOLATE_MS)
                    pose(step.time, alignmentMs);
                else source.idle(now, now - last);
                source.render(lens);
                last = now;
            }
            function tick(now: number) {
                try {
                    draw(now);
                    if (closed) return;
                    if (now >= alignAt + ALIGN_MS || motion?.matches) {
                        clearTimeout(deadline);
                        resolve();
                    } else frame = requestAnimationFrame(tick);
                } catch {
                    failed();
                }
            }
            canvas.addEventListener("webglcontextlost", failed);
            tick(started);
            return { align, dispose };
        },
    };
}
