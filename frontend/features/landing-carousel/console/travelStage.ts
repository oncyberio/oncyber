import { prepareArrivalLight, type Sport } from "./arrivalLight";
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
import { ALIGN_MS } from "./gameCrouch";
import { consoleStage } from "@styles/tokens/consoleStage";
import type { LiveDeparture } from "@utils/nativeWorldTravel";
import { gameFigure, type GameFigure } from "./gameFigure";
import { createTravelWall } from "./travelWall";
import { travelContacts, warmTravelContacts } from "./travelContacts";
import { warmTravelFloor } from "./travelFloor";
import { feetAt } from "./partyStage";
import {
    PAIR_GAP,
    portraitBody,
    partyMark,
    takeParty,
    type pairCamera,
} from "./partyTravel";

// Same wall clock as the wide cast shot. The hands come up while the
// lens is moving. Let the full clip play before settling into its idle.
const windUp = 340;
const pace = 1.45;
const bend = TRAVEL_DEPARTURE_MS - ALIGN_MS;
const bendAt = windUp + bend / pace;
const landed = bendAt + ALIGN_MS;
const swingAt = 3340;
const focusMs = 500;
// Reveal the surface during the end of the camera turn, then let it
// finish before the 700 ms pullback does.
const floorLeadMs = 180;
const floorFadeMs = floorLeadMs + 560;
// After the clap, queue both sides of a party near the end of the
// follower's three-second choice (which began 500 ms before the camera).
const soloRouteAt = 2170;
const partyRouteAt = 2480;
const partyRevealAt = 3840;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
function ease(value: number) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function stageTime(ms: number, focus = 0) {
    const active = Math.max(0, ms - windUp);
    // Start the weight shift as the TV's last light fades. Ease back
    // into the original clip clock at impact, including its velocity.
    const clapAt = windUp + TRAVEL_DISSOLVE_AT_MS / pace;
    const liftAt = 340;
    const reach = clapAt - liftAt;
    const u = clamp((ms - liftAt) / reach);
    const advance = TRAVEL_DISSOLVE_AT_MS - TRAVEL_ISOLATE_MS;
    const time =
        ms < liftAt
            ? (TRAVEL_ISOLATE_MS * ms) / liftAt
            : ms < clapAt
            ? TRAVEL_ISOLATE_MS +
              advance * u +
              (pace * reach - advance) * u * u * (u - 1)
            : Math.min(active * pace, bend) + Math.max(0, ms - bendAt);
    return {
        time,
        alignmentMs: clamp(focus) * ALIGN_MS,
        isolate: ease((ms - 160) / 1200),
        camera: clamp(ms / swingAt),
        dissolve: clamp((time - TRAVEL_DISSOLVE_AT_MS) / WORLD_DISSOLVE_MS),
        halo: ms - windUp - TRAVEL_DISSOLVE_AT_MS / pace,
        settled: ms >= landed,
    };
}

const readyDrop = (height: number) => height * 0.48 * (1 - 92.57321 / 97.297);
// The kit samples IDLE_CC0 at 92.57 cm relative to IDLE's 97.30 cm
// hips, while Home plants the shoes on the visible floor. Shift both
// camera points by that root difference to keep the same projection.
// Measure against the Regular bind ratio (hips at 48% of model height).
export function gameEntryView(aspect?: number, company = 0) {
    const view = entryView(aspect, company);
    const drop = readyDrop(view.avatarHeight);
    view.cameraOffset.y -= drop;
    view.cameraTargetOffset.y -= drop;
    return view;
}

const frontHalf = partyMark(1, 2).across / 2;

export function entryView(aspect = 16 / 9, company = 0) {
    // Leave space for both hands and the complete floor light on portrait
    // screens. Give the game the same three-quarter view as the landing.
    const group = company > 1;
    // In portrait, reserve enough room for the outer hand of each
    // player during the held crouch, before the game starts widening.
    const x = group
        ? -1.8 * frontHalf
        : company
        ? -mix(0.68, 0.74, ease((1.1 - aspect) / 0.36))
        : 0;
    const span = group
        ? Math.max(1.35, (0.7 - x) / aspect)
        : company
        ? Math.max(1.26, Math.min(3.9, 1.47 / aspect))
        : Math.max(1.38, Math.min(2.7, 0.86 / aspect));
    const distance = group
        ? Math.max(3.75, span * 1.18)
        : company
        ? 3.42
        : 3.38;
    return {
        cameraOffset: { x, y: 1.54, z: distance },
        cameraTargetOffset: { x, y: 0.91, z: 0 },
        avatarHeight: 1.8,
        avatarLift: 0,
        avatarRotation: Math.PI + facing,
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
    warmTravelFloor();
    warmTravelContacts();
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
    floor.position.z = -0.002;
    ring.add(floor);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    glow.position.z = 0.001;
    ring.add(glow);
    return {
        ring,
        tick(elapsed: number, strength: number) {
            // The contact shadow is a child of the ring and stays visible.
            // The etched rim is fixed to the same patch of floor as the
            // shoes. Only the light travelling around it waits for the clap.
            ring.visible = strength > 0;
            glow.visible = elapsed > 0 && strength > 0;
            const etched = 0.19 * ease((elapsed + 1600) / 440);
            const k = ease(elapsed / 180);
            floor.material.opacity = strength;
            ring.material.opacity = mix(etched, 0.34, k) * strength;
            glow.material.opacity = k * strength;
            if (glow.visible) glow.rotation.z = sampleTravelGlowAngle(elapsed);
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

const radians = Math.PI / 180;
const facing = 30 * radians;

/** The first pose reproduces the original portrait. The last view is
 * shared verbatim with the game. Fixed marks give the two cameras common
 * parallax even though the live canvases use different render backends. */
export function frameStage(
    camera: PerspectiveCamera,
    source: GameFigure,
    portrait: { x: number; y: number; height: number },
    aspect: number,
    t: number,
    company = 0,
    reveal = 0,
    wait = 0,
    arriving = company,
    pair?: ReturnType<typeof pairCamera>
) {
    const view = entryView(aspect, arriving);
    const from = source.camera;
    const scale = source.height / view.avatarHeight;
    const ms = t * swingAt;
    const handoff = ease(reveal);
    const yaw = view.avatarRotation - source.model.rotation.y;
    const entry = pair?.bearing ?? Math.atan2(Math.sin(yaw), Math.cos(yaw));
    const initial = pair?.distance ?? from.position.z;
    const at =
        pair?.eye ?? from.position.y + initial * Math.tan(from.rotation.x);
    const room = pair
        ? source.height / (2 * portrait.height * portraitBody)
        : (initial * Math.tan((from.fov * radians) / 2)) / portrait.height;
    const pitch = pair ? 0 : Math.atan2(from.position.y - at, initial);

    // One curved push. The pan leads the orbit so the gesture reads
    // against the center of the frame. Finish on the game's lens, with
    // no extra zoom or vertical correction during the loading hold.
    const center = ease(ms / 1520);
    const approach = ease(ms / 2140);
    const arc = ease(t + 0.25 * t * (1 - t));
    const tail = (3.5 * radians) / (1 + (wait / 2250) ** 2);
    const azimuth = mix(entry, tail, arc) * (1 - handoff);
    const end = company === arriving ? view : entryView(aspect, company);
    const endSpan = end.cameraOffset.z * Math.tan((end.fov * radians) / 2);
    const endPitch = Math.atan2(
        end.cameraOffset.y - end.cameraTargetOffset.y,
        end.cameraOffset.z
    );
    const settle = ease((ms - 1420) / 1890);
    const group = company > 1;
    const half = !company ? 0 : company === 1 ? PAIR_GAP / 2 : frontHalf;
    const width = 1.8 * half + (group ? 1.06 : company ? 0.88 : 0.85);
    const space = Math.max(endSpan, group ? 1.58 : 1.37, width / aspect);
    const span = mix(
        mix(room, space * scale, approach),
        endSpan * scale,
        settle
    );
    const aim = mix(-source.height * half, end.cameraOffset.x * scale, settle);
    const x = mix(aim * center, view.cameraTargetOffset.x * scale, handoff);
    const height = mix(
        mix(at, end.cameraTargetOffset.y * scale, center),
        view.cameraTargetOffset.y * scale,
        handoff
    );
    const distance =
        1 / mix(1 / initial, 1 / (end.cameraOffset.z * scale), approach);
    // A shallow lift follows the arms. The game owns the pullback
    // as the players stand, so leave room for it in the wide shot.
    const angleY =
        mix(pitch, endPitch, ease(ms / 1300)) +
        3 * radians * Math.sin(Math.PI * clamp(ms / 2500)) ** 2;
    const flat = mix(distance, view.cameraOffset.z * scale, handoff);
    const up = mix(
        distance * Math.tan(angleY),
        (view.cameraOffset.y - view.cameraTargetOffset.y) * scale,
        handoff
    );
    camera.fov = mix(
        (2 * Math.atan(span / distance)) / radians,
        view.fov,
        handoff
    );
    camera.position.set(
        x + Math.sin(azimuth) * flat,
        height + up,
        Math.cos(azimuth) * flat
    );
    camera.lookAt(x, height, 0);
    camera.setViewOffset(
        aspect,
        1,
        (0.5 - portrait.x) * aspect * (1 - center),
        (0.5 -
            portrait.y +
            (pair
                ? ((at / source.height) * portraitBody - (feetAt - 0.5)) *
                  portrait.height
                : 0)) *
            (1 - center),
        aspect,
        1
    );
}

export function pullBack(
    lens: PerspectiveCamera,
    height: number,
    aspect: number,
    company: number,
    ms: number
) {
    const view = entryView(aspect, company);
    const t = ease(ms / 700);
    const scale = height / view.avatarHeight;
    const rise = view.cameraOffset.y - view.cameraTargetOffset.y;
    const dolly =
        Math.hypot(view.cameraOffset.z, rise) * scale * (1 + 0.32 * t);
    const pitch = Math.atan2(rise, view.cameraOffset.z) + 8 * radians * t;
    const x = view.cameraTargetOffset.x * scale,
        y = view.cameraTargetOffset.y * scale;
    lens.position.set(x, y + dolly * Math.sin(pitch), dolly * Math.cos(pitch));
    lens.lookAt(x, y, 0);
}

export function liveStage(
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    source: GameFigure,
    prepared: ReturnType<GameFigure["prepare"]>,
    startAt?: number,
    sport?: Sport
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
                visible: model.visible,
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
            const wall = createTravelWall(scene, root);
            const release = owner.claim();
            if (!release) {
                wall?.dispose();
                halo.dispose();
                lens.removeFromParent();
                return;
            }
            let party: ReturnType<typeof takeParty>;
            try {
                party = takeParty(
                    root,
                    overlay,
                    rect,
                    source.height,
                    source.camera
                );
            } catch {
                /* The local rig can always travel alone. */
            }
            const relight =
                sport &&
                prepareArrivalLight(sport, [model, ...(party?.roots ?? [])]);
            // Share the light texture, geometry and materials. Each companion
            // needs contact under their own shoes right through the bend.
            const lights =
                party?.feet.map(() => {
                    const ring = halo.ring.clone();
                    scene.add(ring);
                    return ring;
                }) ?? [];
            const contacts = travelContacts(
                scene,
                model,
                party?.roots ?? [],
                source.height / 1.8
            );
            // Mount the route under the live cover once the clap has landed.
            // Separately, the game asks to reveal only after its first draw.
            // Whichever one finishes first waits for the other.
            let openRoute: () => void;
            const route = new Promise<void>((done) => {
                openRoute = done;
            });
            let openGame: () => void;
            const aligned = new Promise<void>((done) => {
                openGame = done;
            });
            let endRise: () => void;
            const risen = new Promise<void>((done) => {
                endRise = done;
            });
            let pose: Awaited<ReturnType<GameFigure["prepare"]>>;
            let frame = 0,
                local = 0,
                elapsed = 0,
                width = 0,
                height = 0;
            let requested = false,
                focused = false,
                closed = false;
            let focusAt: number | undefined, riseAt: number | undefined;
            let keepLocal = false;
            let opening = false;
            let timeout: ReturnType<typeof setTimeout>;
            const motion = window.matchMedia?.(
                "(prefers-reduced-motion: reduce)"
            );
            const started = performance.now();
            let last = started;
            const lag = Math.min(
                400,
                Math.max(0, started - (startAt ?? started))
            );
            const routeAt = startAt === undefined ? soloRouteAt : partyRouteAt;
            const deadline = setTimeout(openRoute, routeAt + 750);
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
            overlay.style.background = wall
                ? consoleStage.dark
                : `radial-gradient(ellipse at 50% 67%, ${consoleStage.pool}, transparent 68%),${consoleStage.dark}`;
            const together = party && sport ? party.count : 0;
            function fit() {
                width = Math.max(1, innerWidth);
                height = Math.max(1, innerHeight);
                Object.assign(view, gameEntryView(width / height, together));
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
            // A cancelled trip returns the same two leased renderers to Home.
            function dispose() {
                if (closed) return;
                closed = true;
                canvas.removeEventListener("webglcontextlost", failed);
                cancelAnimationFrame(frame);
                clearTimeout(deadline);
                clearTimeout(timeout);
                openRoute();
                openGame();
                endRise();
                try {
                    relight?.(0);
                    party?.restore();
                    for (const light of lights) light.removeFromParent();
                    wall?.dispose();
                    contacts.dispose();
                    halo.dispose();
                    lens.removeFromParent();
                    model.rotation.y = original.yaw;
                    model.visible = original.visible;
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
                try {
                    dispose();
                } catch {
                    /* Context loss can also break resize. */
                }
            }
            function draw(now: number) {
                const dt = Math.max(0, now - last);
                const rising = riseAt !== undefined;
                const up = rising ? Math.max(0, now - riseAt) : 0;
                const reduced = motion?.matches;
                if (!rising) {
                    // Catch up without skipping the whole attack after a long
                    // frame. Both clients work from the same party start cue.
                    const tick = Math.min(50, dt);
                    const debt = Math.max(0, now - started - local - tick);
                    local += tick + Math.min(tick * 0.25, debt);
                    elapsed = reduced
                        ? swingAt
                        : local + lag * ease(local / 1000);
                    if (
                        requested &&
                        elapsed >= (together ? partyRevealAt : swingAt) &&
                        focusAt === undefined
                    )
                        focusAt = elapsed;
                }
                const focus =
                    reduced || rising
                        ? 1
                        : focusAt === undefined
                        ? 0
                        : clamp((elapsed - focusAt) / focusMs);
                const wait = Math.max(0, (focusAt ?? elapsed) - swingAt);
                const step = stageTime(elapsed, focus);
                if (width !== innerWidth || height !== innerHeight) fit();
                model.rotation.y = original.yaw;
                frameStage(
                    lens,
                    source,
                    portrait,
                    width / height,
                    step.camera,
                    party?.count,
                    focus,
                    wait,
                    together,
                    party?.framing
                );
                model.rotation.y = view.avatarRotation;
                if (rising && together) {
                    // Match the sports' widening, upward arc while the SDK
                    // raises the player. It ends before the lineup takes input.
                    pullBack(lens, source.height, width / height, together, up);
                }
                // Both renderers plant their shoes. Finish at the actual
                // game lens height as Home settles into the same stance.
                if (rising && keepLocal)
                    lens.position.y -=
                        readyDrop(source.height) * ease(up / 700);
                // When the game accepted the Home rise, it will draw the
                // native party together. Hold every avatar until that frame.
                const fade =
                    rising && !keepLocal
                        ? ease((up - 545) / 180)
                        : together
                        ? 0
                        : ease(focus);
                const spread = ease((elapsed - 80) / 780);
                // The camera can frame the next world without changing the
                // stance. Continue the held sample right up to frame zero
                // of the original stand-up clip on both avatar renderers.
                const alignment = keepLocal
                    ? -Math.min(700, up)
                    : step.alignmentMs;
                // Only an acknowledged game has drawn the world without
                // its own player. Keep the cover intact until then.
                const floorTime = (focus - 1) * focusMs + floorLeadMs + up;
                if (keepLocal && !reduced && floorTime > 0) openBackdrop();
                const floor = keepLocal
                    ? 1 - ease(floorTime / floorFadeMs)
                    : rising
                    ? 0
                    : 1;
                // Keep Home's colours until the game confirms that its
                // native avatars are hidden. Meet the new light as we stand.
                if (keepLocal) relight?.(ease(floorTime / (floorLeadMs + 660)));
                wall?.update(
                    step.dissolve,
                    elapsed,
                    source.height / 1.8,
                    facing,
                    lens,
                    floor
                );
                halo.tick(step.halo + up, floor);
                if (!rising || keepLocal) {
                    if (pose && step.time >= TRAVEL_ISOLATE_MS)
                        pose(step.time, alignment, 1 - focus);
                    else source.idle(now, dt);
                }
                // The lens belongs to the main scene. The other renderer
                // cannot update its parent, so publish the final pitch first.
                lens.updateMatrixWorld(true);
                let guestLens: PerspectiveCamera | undefined;
                if (party) {
                    try {
                        guestLens = party.draw(
                            lens,
                            view.avatarRotation,
                            step.time,
                            keepLocal ? alignment : alignment + up,
                            spread,
                            fade,
                            dt,
                            width,
                            height
                        );
                    } catch {
                        party.restore();
                        party = undefined;
                    }
                }
                if (lights.length) {
                    const size = (source.height / 1.8) * 0.84;
                    halo.ring.scale.setScalar(size);
                    lights.forEach((light, i) => {
                        const feet = party?.feet[i];
                        light.visible = !!feet && fade < 1 && halo.ring.visible;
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
                contacts.update(
                    rising && !keepLocal,
                    party ? fade : 1,
                    lens,
                    guestLens
                );
                source.render(lens);
                last = now;
                if (elapsed >= routeAt) {
                    clearTimeout(deadline);
                    openRoute();
                }
                if (focus === 1 && !focused) {
                    focused = true;
                    clearTimeout(timeout);
                    openGame();
                }
                if (rising && !keepLocal && fade >= 1) {
                    clearTimeout(timeout);
                    endRise();
                }
            }
            function tick(now: number) {
                if (closed) return;
                try {
                    // Keep breathing and arcing at a bounded cost during a cold load.
                    if (
                        requested ||
                        elapsed < swingAt ||
                        now - last >= 1000 / 32
                    )
                        draw(now);
                    if (
                        !closed &&
                        (!focused ||
                            (riseAt !== undefined && now - riseAt < 725))
                    )
                        frame = requestAnimationFrame(tick);
                } catch {
                    failed();
                }
            }
            function reveal() {
                if (closed || document.hidden) return Promise.resolve();
                if (!requested) {
                    requested = true;
                    timeout = setTimeout(
                        failed,
                        Math.max(0, swingAt - elapsed) + focusMs + 2000
                    );
                }
                return aligned;
            }
            function openBackdrop() {
                if (opening) return;
                opening = true;
                // Start with the same dark backing inside the opening
                // too. Otherwise it punches straight through to the court.
                if (keepLocal)
                    overlay.animate?.(
                        [
                            { backgroundColor: consoleStage.dark },
                            { backgroundColor: "transparent" },
                        ],
                        { duration: 300 + floorLeadMs, easing: "ease-in-out" }
                    );
                overlay.style.background = "transparent";
                // Start the opening around the local rig, which is off
                // center in a party. The rim moves past the companions
                // and the horizon before it loses its last light.
                const shade = document.createElement("div");
                const aspect = width / height;
                const span =
                    view.cameraOffset.z * Math.tan((view.fov * radians) / 2);
                const x = 50 - (50 * view.cameraOffset.x) / (aspect * span);
                const origin = `${x}% 54%`;
                const radius = Math.max(14, 36 / span);
                Object.assign(shade.style, {
                    position: "absolute",
                    inset: "0",
                    transformOrigin: origin,
                    background: `radial-gradient(ellipse ${radius}vh ${
                        radius * 1.3
                    }vh at ${origin}, transparent 48%, ${
                        consoleStage.dark
                    } 101%)`,
                });
                overlay.prepend(shade);
                shade.animate?.(
                    [
                        { transform: "scale(1)", opacity: 1 },
                        {
                            transform: "scale(1.45)",
                            opacity: 1,
                            offset: 0.24,
                        },
                        {
                            transform: "scale(3.3)",
                            opacity: 0.86,
                            offset: 0.62,
                        },
                        { transform: "scale(5)", opacity: 0 },
                    ],
                    {
                        duration: 530 + (keepLocal ? floorLeadMs : 0),
                        easing: "cubic-bezier(.34,.1,.47,1)",
                        fill: "forwards",
                    }
                );
            }
            function rise() {
                if (
                    (!keepLocal && (!party || !together)) ||
                    closed ||
                    !focused ||
                    document.hidden ||
                    motion?.matches
                )
                    return Promise.resolve();
                if (riseAt === undefined) {
                    // For an acknowledged Home arrival the game draws
                    // the court and keeps its own rig hidden until standing.
                    riseAt = performance.now();
                    model.visible = keepLocal;
                    openBackdrop();
                    overlay.style.pointerEvents = "none";
                    timeout = setTimeout(endRise, 950);
                    tick(riseAt);
                }
                return risen;
            }
            canvas.addEventListener("webglcontextlost", failed);
            tick(started);
            return {
                align: () => route,
                reveal,
                rise: together ? rise : undefined,
                keepAvatar: sport
                    ? () => {
                          keepLocal = true;
                          return { rise, standing: endRise };
                      }
                    : undefined,
                dispose,
            };
        },
    };
}
