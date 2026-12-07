import {
    Color,
    Group,
    type AnimationClip,
    type AnimationMixer,
    type Mesh,
    type Object3D,
} from "three/webgpu";
import { setupDrivableBoat, type BoatHost } from "../../boat/drivableBoat";
import { createSpeedboat } from "../../boat/speedboat";
import { openWater } from "../../boat/waveNodes";
import { HARBOUR_SWELL } from "../../boat/waves";
import { createNeonCity } from "./neonCity";
import { HAZE } from "./neonSky";

/**
 * Kongtopia's bay: the island in the middle, open water around it and the
 * city on a ring of coast. These numbers are the world's map.
 */
export const BAY = {
    centre: { x: 0, z: 0 },
    /** Where the quay stands; the room itself ends well inside it. */
    coast: 900,
    /**
     * Fog: clear on the island, the city a hazy skyline from there and
     * clearing as a boat nears it. The far distance is also how far the
     * camera draws; the engine allows no more than 1400.
     */
    fog: { near: 560, far: 1400 },
    /** The pier built out from the dock, and the boat moored along it. */
    pier: { minX: -1.6, maxX: 1.6, maxZ: 28, y: -0.3 },
    berth: { x: 4.0, z: 22.8, heading: -Math.PI / 2 },
};

/**
 * The fog's colour for the engine, which shows a fog colour's stored
 * numbers as they are (see three/tsl/fog.js): the haze as displayed.
 */
export function hazeFogColor() {
    return new Color().setRGB(
        ((HAZE >> 16) & 255) / 255,
        ((HAZE >> 8) & 255) / 255,
        (HAZE & 255) / 255
    );
}

export type HarbourContext = {
    host: BoatHost;
    space: Object3D;
    model: Object3D;
    colliders: Object3D[];
    mixer?: AnimationMixer;
    animations?: AnimationClip[];
    /** The engine's water plane, if the world has one. */
    water?: Mesh | null;
    waterLevel: number;
    mobile?: boolean;
};

/**
 * Builds the bay: water out to the horizon with a swell, the city on the
 * far shore, and a speedboat at a pier to cross it with. Returns a
 * function that undoes all of it.
 */
export function setupHarbour(context: HarbourContext): () => void {
    const { host, space, waterLevel, mobile } = context;
    const sea = context.water?.isMesh
        ? openWater(
              context.water,
              HARBOUR_SWELL,
              mobile
                  ? { size: 3600, cell: 8, fineCells: 64, coarseCells: 12 }
                  : { size: 3600, cell: 6, fineCells: 110, coarseCells: 18 }
          )
        : null;

    // world-space things, whatever the space's own transform
    space.updateMatrixWorld(true);
    const world = new Group();
    world.name = "kongtopiaBay";
    world.matrixAutoUpdate = false;
    world.matrix.copy(space.matrixWorld).invert();
    space.add(world);
    const city = createNeonCity({
        centre: BAY.centre,
        radius: BAY.coast,
        waterLevel,
        channelFrom: [0, BAY.pier.maxZ + 30],
        mobile,
    });
    world.add(city.mesh);
    world.updateMatrixWorld(true);

    const undoBoat = setupDrivableBoat({
        host,
        space,
        model: context.model,
        colliders: context.colliders,
        mixer: context.mixer,
        animations: context.animations,
        boat: createSpeedboat(),
        // the author's launch, far too big for a visitor to helm
        replaces: ["Entry_Boat_pbr"],
        // named by the room's recipe (tasks/world-optimize)
        gateName: "Boat_Gate_Col",
        berth: BAY.berth,
        pier: BAY.pier,
        waterLevel,
        waves: HARBOUR_SWELL,
        waterClock: sea?.time,
        // hulls stop a little short of the quay's wall
        shore: { ...BAY.centre, radius: BAY.coast - 3 },
        chase: { distance: 13, height: 3.8 },
        mobile,
    });

    // the water follows whoever is looking
    const stopFollowing = sea
        ? host.onLateFrame(() => {
              const eye = host.camera()?.position ?? host.playerPosition();
              if (eye) sea.follow(eye.x, eye.z);
          })
        : null;

    return () => {
        stopFollowing?.();
        undoBoat?.();
        city.dispose();
        world.removeFromParent();
        sea?.undo();
    };
}
