import {
    AdditiveBlending,
    Box3,
    BoxGeometry,
    DoubleSide,
    Euler,
    Group,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    NodeMaterial,
    PlaneGeometry,
    PropertyBinding,
    Quaternion,
    Vector3,
    type AnimationClip,
    type AnimationMixer,
    type Camera,
    type InstancedMesh,
    type Material,
    type Object3D,
} from "three/webgpu";
import {
    abs,
    color,
    mix,
    modelWorldMatrix,
    mx_noise_float,
    positionLocal,
    smoothstep,
    uniform,
    uv,
    vec3,
    vec4,
} from "three/tsl";
import {
    RUNABOUT,
    forwardSpeed,
    restingBoat,
    stepBoat,
    type BoatSpec,
    type BoatState,
    type BoatTuning,
    type BoatWorld,
} from "./boatPhysics";
import {
    addMesh,
    createObstacleMap,
    isBlocked,
    obstacleNormal,
    type ObstacleMap,
} from "./obstacleMap";
import { createBoatPrompt, type BoatPromptState } from "./boatPrompt";
import { Painted, paintedMaterial } from "../lowPoly/painted";
import type { BoatModel } from "./speedboat";
import { waveHeightNode } from "./waveNodes";
import { maxWaveHeight, waveHeight, type Wave } from "./waves";

/**
 * What the boat needs from whatever runs the world. The engine's version is
 * engineBoatHost.ts; a test page can pass its own.
 */
export type BoatHost = {
    /** Where the visitor's avatar stands, once there is one. */
    playerPosition(): Vector3 | null;
    /** The keys held down, by KeyboardEvent.code. */
    keys(): Record<string, boolean | undefined>;
    camera(): Camera | null;
    /** Every frame before it is drawn, with the seconds since the last. */
    onFrame(callback: (delta: number) => void): () => void;
    /** Every frame, after onFrame and the engine's camera, before the draw. */
    onLateFrame(callback: (delta: number) => void): () => void;
    onKeyDown(callback: (event: KeyboardEvent) => void): () => void;
    /** Takes walking away from the visitor (true) or gives it back. */
    hold(held: boolean): void;
    isHeld(): boolean;
    /**
     * Puts the held avatar somewhere, facing along the ground direction.
     * With `up` (a unit direction) the avatar then leans, about its feet,
     * until its head points that way; without it the avatar stands upright.
     */
    place(
        position: Vector3,
        facingX: number,
        facingZ: number,
        up?: Vector3
    ): void;
    /** Stands the visitor at a point, free to walk. */
    standAt(position: Vector3): void;
    /**
     * Swings the visitor's view around the vertical axis. Answers false
     * while there is no view to turn (the walking camera isn't up yet).
     */
    turnCamera(radians: number): boolean | void;
    /** Keeps frames coming while the boat moves. */
    setContinuous(active: boolean): void;
    /** How tall the visitor's avatar stands, once it is known. */
    avatarHeight?(): number | null;
    /**
     * Puts the avatar's hands on the wheel, turned by `steer` (1 hard to
     * port, -1 hard to starboard), or with null lets go of it.
     */
    helm?(steer: number | null): void;
};

export type DrivableBoatOptions = {
    host: BoatHost;
    /** The space the boat and its pier are added to, and the room's scene. */
    space: Object3D;
    model: Object3D;
    /** The walking colliders; edited in place. */
    colliders: Object3D[];
    mixer?: AnimationMixer;
    animations?: AnimationClip[];
    /** The boat to drive (speedboat.ts makes one). */
    boat: BoatModel;
    tuning?: BoatTuning;
    /** Objects of the room this boat stands in for: hidden, clips stopped. */
    replaces?: string[];
    /** The wall that kept visitors on the dock. */
    gateName: string;
    /** Where the boat is moored; a heading of 0 points its bow along +x. */
    berth: { x: number; z: number; heading: number };
    /**
     * The pier laid from the dock's edge out over the water (world space),
     * level with the dock; the boat is boarded from it.
     */
    pier: { minX: number; maxX: number; maxZ: number; y: number };
    waterLevel: number;
    waves: readonly Wave[];
    /** The clock the drawn water reads; the boat advances it (seconds). */
    waterClock?: { value: number };
    /** The edge of the water: nothing sails out of this circle. */
    shore?: { x: number; z: number; radius: number };
    /** Chase camera: how far behind and above the hull it sits. */
    chase: { distance: number; height: number };
    /** Lit edges of the pier and the lamps at its end. */
    pierColors?: { edge: number; lamp: number };
    mobile?: boolean;
};

const UP = new Vector3(0, 1, 0);

/** The hull's heights above the water that count as hitting something. */
const HULL_BAND: [number, number] = [0.25, 1.8];
const WALL = 0.4;
/** Driver height assumed until the avatar's is known. */
const DEFAULT_DRIVER = 2.85;

/** Clips that only move one object. */
function clipsOf(animations: AnimationClip[], object: Object3D) {
    return animations.filter(
        (clip) =>
            clip.tracks.length > 0 &&
            clip.tracks.every((track) => {
                const node = PropertyBinding.parseTrackName(
                    track.name
                ).nodeName;
                return node === object.name || node === object.uuid;
            })
    );
}

function box(
    min: [number, number, number],
    max: [number, number, number],
    material: MeshBasicMaterial
) {
    const mesh = new Mesh(
        new BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]),
        material
    );
    mesh.position.set(
        (min[0] + max[0]) / 2,
        (min[1] + max[1]) / 2,
        (min[2] + max[2]) / 2
    );
    return mesh;
}

/** The V of foam a moving hull leaves behind, riding the swell. */
function createWake(
    waves: readonly Wave[],
    clock: { value: number },
    stern: number,
    beam: number
) {
    const length = Math.max(24, stern * 8);
    const width = beam * 3.4;
    const geometry = new PlaneGeometry(length, width, 32, 6);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(-length / 2 - stern * 0.8, 0, 0);
    const strength = uniform(0);
    const time = uniform(0).onRenderUpdate(() => clock.value);
    const material = new NodeMaterial();
    material.name = "BoatWakeMaterial";
    material.transparent = true;
    material.depthWrite = false;
    material.side = DoubleSide;
    material.fog = true;
    const world = modelWorldMatrix.mul(vec4(positionLocal, 1));
    material.positionNode = positionLocal.add(
        vec3(0, waveHeightNode(waves, world.xz, time), 0)
    );
    // uv.x runs from far astern (0) to the stern (1)
    const behind = uv().x.oneMinus();
    const across = abs(uv().y.sub(0.5)).mul(2);
    // two thin arms opening behind the stern, and the churn between them
    const arms = smoothstep(
        0.06,
        0.0,
        abs(across.sub(behind.mul(0.72).add(0.16)))
    );
    const wash = smoothstep(0.3, 0.0, across).mul(
        smoothstep(0.55, 0.0, behind)
    );
    // streaks of foam, stretched along the hull's path and sliding astern
    const foam = smoothstep(
        -0.05,
        0.5,
        mx_noise_float(
            vec3(
                positionLocal.x.mul(2 / beam).add(time.mul(2.4)),
                positionLocal.z.mul(15 / beam),
                time.mul(0.5)
            )
        )
    );
    const fade = behind.oneMinus();
    material.colorNode = mix(color(0xc98cff), color(0xffe6fb), foam);
    material.opacityNode = arms
        .mul(foam.mul(0.5).add(0.5))
        .add(wash.mul(foam).mul(0.7))
        .mul(fade.mul(fade))
        .mul(strength)
        .mul(smoothstep(0.0, 0.03, behind))
        .mul(0.5)
        .clamp(0, 1);
    const mesh = new Mesh(geometry, material);
    mesh.name = "boatWake";
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.visible = false;
    return { mesh, strength };
}

/** Every object a clip of the room moves. */
function animatedObjects(model: Object3D, animations: AnimationClip[]) {
    const moved = new Set<Object3D>();
    for (const clip of animations)
        for (const track of clip.tracks) {
            const name = PropertyBinding.parseTrackName(track.name).nodeName;
            const node =
                model.getObjectByName(name) ??
                model.getObjectByProperty("uuid", name);
            if (node) moved.add(node);
        }
    return moved;
}

/** Light shafts, glows and the like: drawn, but nothing to bump into. */
function seeThrough(material: Material | Material[] | undefined) {
    const one = Array.isArray(material) ? material[0] : material;
    if (!one) return true;
    return (
        one.blending === AdditiveBlending ||
        (one.transparent && one.opacity < 0.5)
    );
}

/** The pier visitors see: a dark deck on piles, lit along its edges. */
function createPier(
    pier: DrivableBoatOptions["pier"],
    dockZ: number,
    waterLevel: number,
    colors: { edge: number; lamp: number }
) {
    const { minX, maxX, maxZ, y } = pier;
    const paint = new Painted();
    const startZ = dockZ - 0.5;
    paint.box([minX, y - 0.35, startZ], [maxX, y, maxZ], 0x0c0616, 0, {
        color: 0x1d1236,
    });
    const strip = 0.12;
    paint.box(
        [minX, y, startZ],
        [minX + strip, y + 0.06, maxZ],
        colors.edge,
        1
    );
    paint.box(
        [maxX - strip, y, startZ],
        [maxX, y + 0.06, maxZ],
        colors.edge,
        1
    );
    paint.box([minX, y, maxZ - strip], [maxX, y + 0.06, maxZ], colors.edge, 1);
    const piles = Math.max(2, Math.round((maxZ - dockZ) / 3.5) + 1);
    for (let i = 0; i < piles; i++) {
        const z = dockZ + 0.4 + ((maxZ - dockZ - 0.8) * i) / (piles - 1);
        for (const x of [minX + 0.1, maxX - 0.45])
            paint.box(
                [x, waterLevel - 1.6, z - 0.17],
                [x + 0.35, y - 0.35, z + 0.17],
                0x0a0512
            );
    }
    // a lamp post at each corner of the pier's end
    for (const x of [minX + 0.08, maxX - 0.36]) {
        paint.box(
            [x, y, maxZ - 0.36],
            [x + 0.28, y + 1.25, maxZ - 0.08],
            0x140b26
        );
        paint.box(
            [x - 0.04, y + 1.25, maxZ - 0.4],
            [x + 0.32, y + 1.5, maxZ - 0.04],
            colors.lamp,
            1
        );
    }
    const mesh = new Mesh(paint.build(), paintedMaterial("BoatPierMaterial"));
    mesh.name = "boatPier";
    return mesh;
}

/**
 * Puts a boat visitors can drive at a pier built out from the room's dock.
 * On foot, visitors walk out along the pier; at the wheel (G, or the
 * prompt), W and S are the throttle, A and D turn the wheel (the avatar's
 * hands turn it), Shift is a boost, and the hull rides the swell, leans
 * into turns, leaves a wake and bounces off whatever stands in the water.
 * Leaving the wheel puts the visitor back on the pier and the boat back at
 * its berth.
 *
 * Returns a function that undoes all of it, or null when the room has no
 * such wall (then nothing was changed).
 */
export function setupDrivableBoat(
    options: DrivableBoatOptions
): (() => void) | null {
    const { host, space, model, colliders, waves, waterLevel, pier } = options;
    const { boat, berth } = options;
    const animations = options.animations ?? [];
    const gateAt = colliders.findIndex(
        (collider) => collider.name === options.gateName
    );
    if (gateAt < 0) return null;
    const gate = colliders[gateAt];
    space.updateMatrixWorld(true);
    const gateBox = new Box3().setFromObject(gate);
    if (gateBox.isEmpty()) return null;

    const spec: BoatSpec = { ...(options.tuning ?? RUNABOUT), ...boat.hull };
    const state: BoatState = restingBoat(
        spec,
        berth.x,
        berth.z,
        berth.heading,
        waterLevel
    );

    // what this boat stands in for leaves the room, with its animation
    const replaced: { object: Object3D; visible: boolean }[] = [];
    for (const name of options.replaces ?? []) {
        const object = model.getObjectByName(name);
        if (!object) continue;
        replaced.push({ object, visible: object.visible });
        object.visible = false;
        for (const clip of clipsOf(animations, object))
            options.mixer?.clipAction(clip).stop();
    }

    // world-space things live in one group that undoes the space's transform
    const helpers = new Group();
    helpers.name = "boatHelpers";
    helpers.matrixAutoUpdate = false;
    helpers.matrix.copy(space.matrixWorld).invert();
    space.add(helpers);

    const hullObject = boat.object;
    hullObject.matrixAutoUpdate = false;
    helpers.add(hullObject);
    const pose = new Matrix4();
    const rotation = new Quaternion();
    const euler = new Euler(0, 0, 0, "YZX");
    const position = new Vector3();
    const unit = new Vector3(1, 1, 1);
    function applyPose() {
        euler.set(state.roll, state.heading, state.pitch);
        pose.compose(
            position.set(state.x, state.y, state.z),
            rotation.setFromEuler(euler),
            unit
        );
        hullObject.matrix.copy(pose);
        hullObject.matrixWorldNeedsUpdate = true;
    }
    applyPose();

    // On foot: the pier's deck, and rails so nobody steps into the water.
    const unseen = new MeshBasicMaterial();
    const dockZ = gateBox.min.z;
    const lowY = gateBox.min.y;
    const highY = gateBox.max.y;
    const wall = (minX: number, maxX: number, minZ: number, maxZ: number) =>
        box([minX, lowY, minZ], [maxX, highY, maxZ], unseen);
    const solid: Mesh[] = [
        box(
            [pier.minX, pier.y - 0.6, dockZ - 0.5],
            [pier.maxX, pier.y, pier.maxZ],
            unseen
        ),
        // the dock's wall, either side of the pier
        wall(gateBox.min.x, pier.minX, dockZ - WALL, dockZ),
        wall(pier.maxX, gateBox.max.x, dockZ - WALL, dockZ),
        // along the pier and across its end
        wall(pier.minX - WALL, pier.minX, dockZ, pier.maxZ),
        wall(pier.maxX, pier.maxX + WALL, dockZ, pier.maxZ),
        wall(pier.minX - WALL, pier.maxX + WALL, pier.maxZ, pier.maxZ + WALL),
    ];
    for (const mesh of solid) {
        mesh.visible = false;
        helpers.add(mesh);
    }
    const pierMesh = createPier(
        pier,
        dockZ,
        waterLevel,
        options.pierColors ?? { edge: 0x4fb4ff, lamp: 0xff4fd8 }
    );
    helpers.add(pierMesh);
    helpers.updateMatrixWorld(true);

    colliders.splice(gateAt, 1);
    colliders.push(...solid);

    // the boat keeps the time; the drawn water reads the same clock
    const clock = options.waterClock ?? { value: 0 };
    const wake = createWake(waves, clock, spec.stern, spec.halfBeam * 2);
    wake.mesh.matrixAutoUpdate = false;
    helpers.add(wake.mesh);

    // What the hull cannot pass, found the first time someone takes the
    // wheel: what stands still in the room and can be seen. Things a clip
    // moves are somewhere else a moment later, and unseen walls were made
    // for visitors on foot.
    let obstacles: ObstacleMap | null = null;
    function findObstacles() {
        model.updateMatrixWorld(true);
        const reach = new Box3().setFromObject(model);
        const { shore } = options;
        if (shore) {
            reach.min.x = Math.max(reach.min.x, shore.x - shore.radius);
            reach.max.x = Math.min(reach.max.x, shore.x + shore.radius);
            reach.min.z = Math.max(reach.min.z, shore.z - shore.radius);
            reach.max.z = Math.min(reach.max.z, shore.z + shore.radius);
        }
        const map = createObstacleMap(
            {
                minX: reach.min.x - 2,
                maxX: reach.max.x + 2,
                minZ: reach.min.z - 2,
                maxZ: reach.max.z + 2,
            },
            1.5
        );
        const yMin = waterLevel + HULL_BAND[0];
        const yMax = waterLevel + HULL_BAND[1];
        const bounds = new Box3();
        const matrix = new Matrix4();
        const moving = animatedObjects(model, animations);
        const visit = (node: Object3D) => {
            if (!node.visible || moving.has(node) || node === helpers) return;
            for (const child of node.children) visit(child);
            const mesh = node as Mesh;
            if (!mesh.isMesh || seeThrough(mesh.material)) return;
            const geometry = mesh.geometry;
            const points = geometry?.getAttribute("position");
            if (!points) return;
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            const index = geometry.getIndex()?.array ?? null;
            const add = (world: Matrix4) => {
                bounds.copy(geometry.boundingBox!).applyMatrix4(world);
                if (bounds.max.y < yMin || bounds.min.y > yMax) return;
                addMesh(map, points, index, world.elements, yMin, yMax);
            };
            const instanced = mesh as unknown as InstancedMesh;
            if (instanced.isInstancedMesh) {
                for (let i = 0; i < instanced.count; i++) {
                    instanced.getMatrixAt(i, matrix);
                    add(matrix.premultiply(mesh.matrixWorld));
                }
            } else add(mesh.matrixWorld);
        };
        visit(model);
        return map;
    }

    let driving = false;
    /** The view still has to come round behind the boat. */
    let swing = false;
    let lastHeading = state.heading;
    /** Where the wheel is: it follows the keys, a little behind. */
    let wheel = 0;
    let promptState: BoatPromptState = "hidden";
    const { shore } = options;
    const beyond = (x: number, z: number) =>
        !!shore && Math.hypot(x - shore.x, z - shore.z) > shore.radius;
    const sea: BoatWorld = {
        waterHeight: (x, z) =>
            waterLevel + waveHeight(waves, x, z, clock.value),
    };
    const open: BoatWorld = {
        waterHeight: sea.waterHeight,
        blocked: (x, z) =>
            beyond(x, z) || (!!obstacles && isBlocked(obstacles, x, z)),
        wayOut(x, z) {
            if (shore && beyond(x, z)) {
                const dx = shore.x - x;
                const dz = shore.z - z;
                const distance = Math.hypot(dx, dz) || 1;
                return [dx / distance, dz / distance];
            }
            return obstacles ? obstacleNormal(obstacles, x, z) : null;
        },
    };

    function board() {
        if (driving || !host.playerPosition()) return;
        try {
            obstacles ??= findObstacles();
        } catch (error) {
            console.warn("Boat: could not map the shore", error);
        }
        driving = true;
        lastHeading = state.heading;
        swing = true;
        wheel = 0;
        boat.fitDriver(host.avatarHeight?.() || DEFAULT_DRIVER);
        host.hold(true);
        host.setContinuous(true);
        wake.mesh.visible = true;
    }

    const quay = new Vector3();
    function leave() {
        if (!driving) return;
        driving = false;
        wheel = 0;
        boat.setWheel(0);
        host.helm?.(null);
        host.hold(false);
        host.standAt(
            quay.set(
                (pier.minX + pier.maxX) / 2,
                pier.y,
                Math.min(Math.max(berth.z, dockZ + 1), pier.maxZ - 1)
            )
        );
        host.setContinuous(false);
        wake.mesh.visible = false;
        wake.strength.value = 0;
        Object.assign(
            state,
            restingBoat(spec, berth.x, berth.z, berth.heading, waterLevel)
        );
    }
    const toggle = () => (driving ? leave() : board());
    const prompt =
        typeof document === "undefined" ? null : createBoatPrompt(toggle);

    // Development only: lets a test page read the boat and work its wheel.
    const debug =
        process.env.NODE_ENV === "development" && typeof window !== "undefined"
            ? ((window as any).__worldBoat = {
                  state,
                  toggle,
                  player: () => host.playerPosition(),
                  camera: () => host.camera(),
                  blocked: (x: number, z: number) => !!open.blocked?.(x, z),
                  chase: options.chase,
              })
            : null;

    const helm = new Vector3();
    const deckUp = new Vector3();
    const facing = new Vector3();
    const level = new Quaternion();
    const forward = new Vector3();
    const stops = [
        host.onFrame((delta) => {
            clock.value += delta;
            if (driving && !host.isHeld()) leave(); // the engine let go
            if (driving) {
                const keys = host.keys();
                const ahead = keys.KeyW || keys.ArrowUp ? 1 : 0;
                const astern = keys.KeyS || keys.ArrowDown ? 1 : 0;
                const port = keys.KeyA || keys.ArrowLeft ? 1 : 0;
                const starboard = keys.KeyD || keys.ArrowRight ? 1 : 0;
                const steer = port - starboard;
                stepBoat(
                    state,
                    {
                        throttle: ahead - astern,
                        steer,
                        boost: !!(keys.ShiftLeft || keys.ShiftRight),
                    },
                    open,
                    spec,
                    delta
                );
                wheel += (steer - wheel) * (1 - Math.exp(-7 * delta));
            } else {
                // moored: only the swell moves it
                state.x = berth.x;
                state.z = berth.z;
                state.heading = berth.heading;
                state.vx = state.vz = state.yawRate = 0;
                stepBoat(state, { throttle: 0, steer: 0 }, sea, spec, delta);
            }
            applyPose();

            if (driving) {
                // The avatar rides the hull rigidly: its feet at the helm,
                // its head along the boat's up. A host turns it on the
                // ground first and leans it after, so the facing it is given
                // is the bow's direction with that lean taken out.
                helm.set(...boat.helm).applyMatrix4(pose);
                deckUp.set(0, 1, 0).applyQuaternion(rotation);
                facing
                    .set(1, 0, 0)
                    .applyQuaternion(rotation)
                    .applyQuaternion(level.setFromUnitVectors(deckUp, UP));
                host.place(helm, facing.x, facing.z, deckUp);
                boat.setWheel(wheel);
                host.helm?.(wheel);
                const camera = swing ? host.camera() : null;
                if (camera) {
                    // look over the bow, then turn with the boat
                    camera.getWorldDirection(forward);
                    const turn =
                        state.heading - Math.atan2(-forward.z, forward.x);
                    swing =
                        host.turnCamera(
                            Math.atan2(Math.sin(turn), Math.cos(turn))
                        ) === false;
                } else if (!swing) host.turnCamera(state.heading - lastHeading);
                lastHeading = state.heading;
                const speed = forwardSpeed(state);
                wake.strength.value = Math.min(1, Math.abs(speed) / 12);
                wake.mesh.matrix.makeRotationY(state.heading);
                wake.mesh.matrix.setPosition(
                    state.x,
                    waterLevel + 0.08,
                    state.z
                );
                wake.mesh.matrixWorldNeedsUpdate = true;
            }

            let next: BoatPromptState = "hidden";
            if (driving) next = "driving";
            else {
                const at = host.playerPosition();
                if (
                    at &&
                    at.x > pier.minX - 0.5 &&
                    at.x < pier.maxX + 0.5 &&
                    at.z > dockZ + 0.5 &&
                    at.z < pier.maxZ + 0.5
                )
                    next = "board";
            }
            if (next !== promptState) {
                promptState = next;
                prompt?.set(next);
            }
        }),
        host.onLateFrame(() => {
            if (!driving) return;
            const camera = host.camera();
            if (!camera) return;
            // keep the visitor's own view direction, from further back
            camera.getWorldDirection(forward);
            camera.position
                .set(state.x, state.y + options.chase.height, state.z)
                .addScaledVector(forward, -options.chase.distance);
            camera.position.y = Math.max(
                camera.position.y,
                waterLevel + maxWaveHeight(waves) + 1
            );
            camera.updateMatrixWorld(true);
        }),
        host.onKeyDown((event) => {
            if (
                event.code !== "KeyG" ||
                event.repeat ||
                event.defaultPrevented ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                (event.target as Element | null)?.closest?.(
                    "input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=dialog], [role=textbox]"
                )
            )
                return;
            if (driving || promptState === "board") toggle();
        }),
    ];
    return () => {
        for (const stop of stops) stop();
        if (driving) {
            driving = false;
            host.helm?.(null);
            host.hold(false);
            host.setContinuous(false);
        }
        prompt?.dispose();
        if (debug && (window as any).__worldBoat === debug)
            delete (window as any).__worldBoat;
        for (const { object, visible } of replaced) object.visible = visible;
        helpers.removeFromParent();
        boat.dispose();
        for (const mesh of solid) mesh.geometry.dispose();
        pierMesh.geometry.dispose();
        (pierMesh.material as NodeMaterial).dispose();
        wake.mesh.geometry.dispose();
        (wake.mesh.material as NodeMaterial).dispose();
        unseen.dispose();
    };
}
