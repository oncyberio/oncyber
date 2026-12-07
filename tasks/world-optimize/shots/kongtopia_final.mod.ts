/**
 * What the Kongtopia mod does to the room, for the shots tool
 * (`--mod shots/kongtopia_final.mod.ts`): the same functions the site runs,
 * with a stand-in for the engine around them.
 *
 * A view may carry `boat: { keys: ["KeyW", "KeyA"], seconds: 12 }` to take
 * the wheel and hold those keys for that long before the picture, and
 * `follow: { distance, height, side }` to aim the camera at the boat.
 * Add `?sky=image` to keep the sky image instead of the drawn sky.
 */
import {
    Color,
    Mesh,
    MeshBasicMaterial,
    MeshStandardNodeMaterial,
    PlaneGeometry,
    SphereGeometry,
    Vector3,
} from "three/webgpu";
import type { BoatHost } from "../../../frontend/features/worldMods/boat/drivableBoat";
import { applyRoughnessFromColor } from "../../../frontend/features/worldMods/roomMaterials/roughnessFromColor";
import {
    BAY,
    setupHarbour,
} from "../../../frontend/features/worldMods/worlds/kongtopia_final/harbour";
import {
    HAZE,
    drawNeonSky,
} from "../../../frontend/features/worldMods/worlds/kongtopia_final/neonSky";

const query = new URLSearchParams(location.search);
const WATER_LEVEL = -2;

const frames: ((delta: number) => void)[] = [];
const held: Record<string, boolean> = {};
let holding = false;
const player = new Vector3(0, -0.3, 20);
let boat: any = null;
let driving = false;
let viewCamera: any = null;
const helmLog: (number | null)[] = [];

const listen = (callback: (delta: number) => void) => {
    frames.push(callback);
    return () => void frames.splice(frames.indexOf(callback), 1);
};
const frame = (delta: number) => frames.forEach((callback) => callback(delta));

const host: BoatHost = {
    playerPosition: () => player,
    keys: () => held,
    camera: () => viewCamera,
    onFrame: listen,
    onLateFrame: listen,
    onKeyDown: () => () => {},
    hold: (value) => (holding = value),
    isHeld: () => holding,
    place: (position) => player.copy(position),
    standAt: (position) => player.copy(position),
    // the shots aim their own camera
    turnCamera: () => true,
    setContinuous() {},
    avatarHeight: () => 2.85,
    helm: (steer) => void helmLog.push(steer),
};

export default {
    onModel({ scene, world, animations, mixer }: any) {
        const state: Record<string, unknown> = {
            roughnessFromColor: applyRoughnessFromColor(scene),
        };

        if (query.get("sky") !== "image") {
            // what BackgroundFactory makes of a sky image
            const sphere = new Mesh(
                new SphereGeometry(2, 8, 8),
                new MeshBasicMaterial({ name: "BackgroundSharpMaterial" })
            );
            sphere.frustumCulled = false;
            world.add(sphere);
            state.sky = drawNeonSky(sphere);
            world.background = null;
        }

        // what the engine does with the fog settings the mod asks for
        if (world.fog) {
            world.fog.near = BAY.fog.near;
            world.fog.far = BAY.fog.far;
            world.fog.color = new Color(HAZE);
        }

        // a plain stand-in for the engine's mirror water
        const water = new Mesh(
            new PlaneGeometry(1, 1),
            new MeshStandardNodeMaterial({
                color: 0x3a0a55,
                roughness: 0.25,
                metalness: 0.6,
            })
        );
        water.rotation.x = -Math.PI / 2;
        water.position.y = WATER_LEVEL;
        water.scale.set(1000, 1000, 1);
        world.add(water);

        const colliders: any[] = [];
        for (const group of scene.children) {
            if (!/^collision/i.test(group.name)) continue;
            group.traverse(
                (node: any) => node.material && colliders.push(node)
            );
        }
        setupHarbour({
            host,
            space: world,
            model: scene,
            colliders,
            mixer,
            animations,
            water,
            waterLevel: WATER_LEVEL,
        });
        boat = (window as any).__worldBoat ?? null;
        state.boat = !!boat;
        return state;
    },

    onView(view: any, { camera }: { camera: any }) {
        if (!boat) return;
        viewCamera = camera;
        if (view.boat) {
            if (!driving) {
                boat.toggle();
                driving = true;
            }
            for (const key of Object.keys(held)) delete held[key];
            for (const key of view.boat.keys || []) held[key] = true;
            for (let t = 0; t < (view.boat.seconds || 0); t += 1 / 60)
                frame(1 / 60);
        } else if (driving) {
            boat.toggle();
            driving = false;
            frame(1 / 60);
        }
        if (view.follow) {
            const { distance = 14, height = 4, side = 0 } = view.follow;
            const { x, y, z, heading } = boat.state;
            const angle = heading + side;
            camera.position.set(
                x - Math.cos(angle) * distance,
                y + height,
                z + Math.sin(angle) * distance
            );
            camera.lookAt(x, y + (view.follow.lookUp ?? 1.5), z);
        }
        // one more frame so the water is under this view's camera
        frame(0);
    },
};
