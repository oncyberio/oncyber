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
import { ALIGN_MS, GAME_CROUCH_MS } from "./gameCrouch";
import { consoleStage } from "@styles/tokens/consoleStage";
import type { LiveDeparture } from "@utils/nativeWorldTravel";
import { gameFigure, type GameFigure } from "./gameFigure";
import { createTravelWall } from "./travelWall";
import { holdHalo } from "./holdHalo";
import { takeParty } from "./partyTravel";

// Start the arm sweep during the zoom. The final leg bend lands directly
// in the game's pose, independent of when its first frame becomes ready.
const pace = 1.62;
const bendPace = 1.1;
const bend = TRAVEL_DEPARTURE_MS - ALIGN_MS;
const bendAt = bend / pace;
const readyAt = bendAt + ALIGN_MS / bendPace;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
function ease(value: number) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
}
export function stageTime(ms: number) {
    const settled = ms >= readyAt;
    const time = settled
        ? GAME_CROUCH_MS
        : Math.min(ms * pace, bend) + Math.max(0, ms - bendAt) * bendPace;
    return {
        time,
        alignmentMs: settled ? ALIGN_MS : Math.max(0, time - bend),
        isolate: ease(ms / 980),
        camera: clamp(ms / readyAt),
        dissolve: clamp((time - TRAVEL_DISSOLVE_AT_MS) / WORLD_DISSOLVE_MS),
        halo: ms - TRAVEL_DISSOLVE_AT_MS / pace,
        settled,
    };
}

// The kit samples IDLE_CC0 at 92.57 cm relative to IDLE's 97.30 cm
// hips, while Home plants the shoes on the visible floor. Shift both
// camera points by that root difference to keep the same projection.
// Measure against the Regular bind ratio (hips at 48% of model height).
export function gameEntryView(aspect?: number) {
    const view = entryView(aspect);
    const drop = view.avatarHeight * 0.48 * (1 - 92.57321 / 97.297);
    view.cameraOffset.y -= drop;
    view.cameraTargetOffset.y -= drop;
    return view;
}

export function entryView(aspect = 16 / 9) {
    // Leave space for both hands and the complete floor light on portrait
    // screens. Give the game the same three-quarter view as the landing.
    const distance = 3.38;
    const span = Math.max(1.38, Math.min(2.7, 0.86 / aspect));
    return {
        cameraOffset: { x: 0, y: 1.54, z: distance },
        cameraTargetOffset: { x: 0, y: 0.91, z: 0 },
        avatarHeight: 1.8,
        avatarLift: 0,
        avatarRotation: Math.PI + 0.7,
        cameraMode: "third-person" as const,
        fov: (Math.atan(span / distance) * 360) / Math.PI,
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
        tick(elapsed: number, movingLight = true) {
            // The contact shadow is a child of the ring and stays visible.
            ring.material.visible = elapsed > 0;
            glow.visible = movingLight && elapsed > 0;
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
    t: number,
    company = 0,
    groupWeight = 0
) {
    const view = entryView(aspect);
    const from = source.camera;
    const scale = source.height / view.avatarHeight;
    const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
    // Reframe from the shelf first. The camera keeps pushing in during
    // the arm sweep, passes the front on impact and arcs around the knees
    // through the landing. The model and its contact shadow stay together.
    const pan = ease(t / 0.42);
    const orbit = ease(t);
    const push = ease(t / 0.63);
    const release = ease((t - 0.56) / 0.44);
    const angle = view.avatarRotation - source.model.rotation.y;
    const azimuth = Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - orbit);
    const home = from.position.z;
    const near = 3.1 * scale;
    const end = view.cameraOffset.z * scale;
    const distance = lerp(lerp(home, near, push), end, release);
    // Interpolate the visible height, not the field of view alone. This
    // avoids a momentary shrink when a narrow portrait becomes fullscreen.
    const start =
        (home * Math.tan((from.fov * Math.PI) / 360)) / portrait.height;
    const peak = Math.max(1.16, Math.min(2.5, 0.78 / aspect)) * scale;
    const finish = Math.tan((view.fov * Math.PI) / 360) * end;
    // Keep room for the nearest teammates' full arm span on phones, then
    // finish on the exact single-player field of view sent to the game.
    const halfLine =
        source.height * (0.35 + Math.max(0, Math.min(2, company - 1)) * 0.315);
    const solo = lerp(lerp(start, peak, push), finish, release);
    const span = lerp(
        solo,
        Math.max(solo, (halfLine + 0.39 * source.height) / aspect, peak * 1.09),
        groupWeight
    );
    camera.fov = (Math.atan(span / distance) * 360) / Math.PI;
    camera.position.set(
        Math.sin(azimuth) * distance,
        lerp(from.position.y, view.cameraOffset.y * scale, orbit),
        Math.cos(azimuth) * distance
    );
    const focus = from.position.y + home * Math.tan(from.rotation.x);
    camera.lookAt(0, lerp(focus, view.cameraTargetOffset.y * scale, orbit), 0);
    camera.setViewOffset(
        aspect,
        1,
        (0.5 - portrait.x) * aspect * (1 - pan) -
            (groupWeight * halfLine) / (2 * span),
        (0.5 - portrait.y) * (1 - pan),
        aspect,
        1
    );
}

export function liveStage(
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    source: GameFigure,
    prepared: ReturnType<GameFigure["prepare"]>,
    startAt?: number
): LiveDeparture {
    const view = gameEntryView(innerWidth / Math.max(1, innerHeight));
    return {
        view,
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
            let party: ReturnType<typeof takeParty>;
            try {
                party = takeParty(root, overlay, rect, source.height);
            } catch {
                /* The local rig can always travel alone. */
            }
            // Share the light texture, geometry and materials. Each companion
            // needs contact under their own shoes right through the bend.
            const lights =
                party?.feet.map(() => {
                    const ring = halo.ring.clone();
                    scene.add(ring);
                    return ring;
                }) ?? [];
            const duration = readyAt;
            let revealAt: number | undefined;
            let endReveal: (() => void) | undefined;
            let revealPromise: Promise<void> | undefined;
            let resolve: () => void;
            const posed = new Promise<void>((done) => {
                resolve = done;
            });
            let pose: Awaited<ReturnType<GameFigure["prepare"]>>;
            let stopHalo: (() => void) | undefined;
            // Never hold navigation hostage to a suspended tab or renderer.
            const deadline = setTimeout(resolve, duration + 750);
            let frame = 0,
                local = 0,
                elapsed = 0,
                settled = false,
                width = 0,
                height = 0,
                isolated = false,
                closed = false;
            const motion = window.matchMedia?.(
                "(prefers-reduced-motion: reduce)"
            );
            const started = performance.now();
            // A slower party member can recover a late mount through the
            // first second of motion without jumping into an arm sweep.
            const lag = Math.min(
                400,
                Math.max(0, started - (startAt ?? started))
            );
            let last = started,
                firstHold = 0;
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
                zIndex: "1",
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
                window.removeEventListener("resize", resize);
                cancelAnimationFrame(frame);
                clearTimeout(deadline);
                stopHalo?.();
                endReveal?.();
                party?.restore();
                for (const light of lights) light.removeFromParent();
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
                return posed;
            }
            function draw(now: number) {
                // A sporadic slow frame must not skip the entire knee bend.
                // Bound catch-up without slowing a 24 or 30 Hz display.
                if (motion?.matches || now - started >= duration + 700)
                    elapsed = duration;
                else if (!settled) {
                    // A slow frame must not leave one screen behind for
                    // the whole trip. On a shared clock catch up over
                    // subsequent frames, capped at a quarter faster.
                    const dt = Math.min(50, Math.max(0, now - last));
                    const debt =
                        startAt === undefined
                            ? 0
                            : Math.max(0, now - started - local - dt);
                    local += dt + Math.min(dt * 0.25, debt);
                    elapsed = local + lag * ease(local / 1000);
                }
                const step = stageTime(elapsed);
                const spread = ease(elapsed / 900);
                const fade =
                    revealAt === undefined ? 0 : ease((now - revealAt) / 380);
                const group = party ? spread * (1 - fade) : 0;
                const complete = elapsed >= duration;
                if (innerWidth !== width || innerHeight !== height) {
                    isolated = false;
                    width = Math.max(1, innerWidth);
                    height = Math.max(1, innerHeight);
                    view.fov = entryView(width / height).fov;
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
                if (!isolated || revealAt !== undefined) {
                    model.rotation.y = original.yaw;
                    frameStage(
                        lens,
                        source,
                        portrait,
                        width / height,
                        step.camera,
                        party?.count,
                        group
                    );
                    model.rotation.y = view.avatarRotation;
                    isolated = complete;
                }
                if (wall && step.dissolve === 1) {
                    // Free the cover and its backing canvas before the
                    // game needs its own textures.
                    wall.dispose();
                    wall = undefined;
                } else wall?.update(step.dissolve, step.isolate);
                if (complete && !party && !motion?.matches) {
                    if (!settled) firstHold = now;
                    stopHalo?.();
                    stopHalo = holdHalo(
                        overlay,
                        step.halo + Math.max(0, now - firstHold),
                        source.height,
                        entryView(width / height)
                    );
                }
                halo.tick(step.halo, !stopHalo);
                if (pose && step.time >= TRAVEL_ISOLATE_MS) {
                    if (party) pose(step.time, step.alignmentMs, group);
                    else pose(step.time, step.alignmentMs);
                } else source.idle(now, now - last);
                if (party) {
                    try {
                        party.draw(
                            lens,
                            view.avatarRotation,
                            step.time,
                            step.alignmentMs,
                            spread,
                            fade,
                            now - last,
                            width,
                            height
                        );
                    } catch {
                        party.restore();
                        party = undefined;
                    }
                }
                if (lights.length) {
                    const size = (source.height / 1.8) * (1 - 0.34 * group);
                    halo.ring.scale.setScalar(size);
                    lights.forEach((light, i) => {
                        const feet = party?.feet[i];
                        light.visible = !!feet && fade < 1;
                        if (!light.visible) return;
                        light.position.set(
                            feet.x,
                            feet.y + halo.ring.position.y,
                            feet.z
                        );
                        light.children[1].visible =
                            halo.ring.children[1].visible;
                        light.children[1].rotation.copy(
                            halo.ring.children[1].rotation
                        );
                        light.scale.setScalar(size * (1 - fade));
                    });
                }
                source.render(lens);
                last = now;
                settled = complete;
            }
            // Both renderers are parked during loading. Only after the
            // game's first pose is ready do we move the lens back onto the
            // local player. Reuse that exact pose, with no second descent.
            function reveal() {
                if (revealPromise) return revealPromise;
                if (
                    closed ||
                    !party ||
                    !settled ||
                    document.hidden ||
                    motion?.matches
                )
                    return Promise.resolve();
                revealAt = performance.now();
                revealPromise = new Promise<void>((done) => {
                    const timeout = setTimeout(() => endReveal?.(), 620);
                    endReveal = () => {
                        clearTimeout(timeout);
                        cancelAnimationFrame(frame);
                        endReveal = undefined;
                        done();
                    };
                    function focus(now: number) {
                        if (closed) return;
                        try {
                            draw(now);
                        } catch {
                            return failed();
                        }
                        if (now - revealAt >= 380) endReveal?.();
                        else frame = requestAnimationFrame(focus);
                    }
                    frame = requestAnimationFrame(focus);
                });
                return revealPromise;
            }
            function resize() {
                if (!closed && settled) {
                    try {
                        draw(performance.now());
                    } catch {
                        failed();
                    }
                }
            }
            function tick(now: number) {
                if (closed) return;
                if (settled) {
                    // Give the compositor a paint before routing. Leave
                    // the final 3D canvas presented without any more rig
                    // updates, even if game readiness takes several seconds.
                    clearTimeout(deadline);
                    resolve();
                    return;
                }
                try {
                    draw(now);
                    if (!closed) frame = requestAnimationFrame(tick);
                } catch {
                    failed();
                }
            }
            window.addEventListener("resize", resize);
            canvas.addEventListener("webglcontextlost", failed);
            tick(started);
            return { align, reveal, dispose };
        },
    };
}
