import * as THREE from "three";
import {
    WORLD_TRAVEL_CAMERA_MS,
    WORLD_TRAVEL_DEPARTURE_MS,
    sampleWorldTravelCamera,
    travelLineup,
    worldTravelCameraMix,
    worldTravelFraming,
} from "@features/lobby/worldToWorldTravel";
import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";

type Point = { x: number; y: number; z: number };

/** The temporary lobby rig that can play the trip (nativeTravelAnimation.ts). */
export interface WorldTravelRig {
    readonly active: boolean;
    prepare(reducedMotion: boolean): Promise<void>;
    depart(
        pose: {
            position: Point;
            rotation: number;
            height: number;
            visible: boolean;
        },
        elapsedMs: number
    ): void;
    dispose(): void;
}

/** A trip never waits longer than this for its rig: it leaves without the clap. */
export const WORLD_TRAVEL_RIG_WAIT_MS = 2500;

/**
 * Hide everything under `root` except the visitor's own body: one flag on
 * the highest object that holds none of it. Returns what puts it back.
 */
export function darkenWorld(root: any, own: readonly any[]) {
    const keep = new Set<any>();
    const whole = new Set<any>(own.filter(Boolean));
    // Every avatar is drawn from shared containers; people are hidden one by
    // one (their own flags), never by hiding the container.
    root?.traverse?.((object: any) => {
        if (object.name === "avatarContainer") whole.add(object);
    });
    for (const object of whole)
        for (let node = object; node; node = node.parent) keep.add(node);
    const hidden: any[] = [];
    const visit = (object: any) => {
        if (!object || object.visible === false || whole.has(object)) return;
        if (!keep.has(object)) {
            hidden.push(object);
            object.visible = false;
            return;
        }
        for (const child of [...(object.children || [])]) visit(child);
    };
    // Never the root itself: the visitor's body may be drawn beside it.
    for (const child of [...(root?.children || [])]) visit(child);
    return () => {
        for (const object of hidden) object.visible = true;
        hidden.length = 0;
    };
}

/**
 * Leaving a native world for another world: dark at once, the lobby's
 * departure on a temporary rig where the visitor stands, the camera coming
 * round to the lobby's travel framing and stopping on the clap
 * (features/lobby/worldToWorldTravel.ts).
 *
 * The caller keeps the visitor's pose locked and calls `update` after each
 * lock. Nothing here touches the network, the physics body or the route.
 */
export function createWorldTravelDeparture(options: {
    /** The renderer's root scene. */
    scene: any;
    player: any;
    avatar?: any;
    camera: any;
    others(): readonly any[];
    /** The view on screen as the trip starts, as offsets from the feet. */
    start: { cameraOffset: Point; cameraTargetOffset: Point };
    /** In the lobby's convention: turned by it, the avatar faces (sin, cos). */
    avatarRotation: number;
    avatarHeight?: number;
    createRig(): Promise<WorldTravelRig>;
    now(): number;
}) {
    const { scene, player, avatar, camera } = options;
    const startedAt = options.now();
    const height =
        Number.isFinite(options.avatarHeight) && options.avatarHeight >= 0.2
            ? options.avatarHeight
            : 1.8;
    const framing = worldTravelFraming(
        travelLineup(1),
        { fov: camera.fov, aspect: camera.aspect },
        height
    );
    const savedBackground = scene.background,
        savedFog = scene.fog;
    const black = new THREE.Color(0, 0, 0);
    const lighten = darkenWorld(scene, [player]);
    scene.background = black;
    scene.fog = null;

    let rig: WorldTravelRig | undefined;
    /** The trip's own clock starts when the rig can play it. */
    let rigAt: number | undefined;
    let withoutRig = false;
    let disposed = false;
    let mix = 0;
    let last = sampleWorldTravelCamera(
        options.start,
        options.avatarRotation,
        framing,
        0
    );
    const heldOthers = new Map<
        any,
        { visible: boolean; avatar?: boolean; name?: boolean }
    >();
    void options
        .createRig()
        .then(async (created) => {
            if (disposed || withoutRig) {
                created.dispose();
                return;
            }
            rig = created;
            await created.prepare(false);
            if (disposed || withoutRig) return;
            rigAt = options.now();
        })
        .catch(() => {
            withoutRig = true;
        });

    return {
        /** After each pose lock. True once the visitor has crouched. */
        update(now: number) {
            if (disposed) return false;
            if (
                rigAt === undefined &&
                !withoutRig &&
                now - startedAt > WORLD_TRAVEL_RIG_WAIT_MS
            )
                withoutRig = true;
            if (scene.background !== black) scene.background = black;
            if (scene.fog) scene.fog = null;
            for (const other of options.others()) {
                if (!other || other === player) continue;
                if (!heldOthers.has(other))
                    heldOthers.set(other, {
                        visible: other.visible,
                        avatar: other.avatar3D?.visible,
                        name: other.username?.wrapper?.visible,
                    });
                other.visible = false;
                if (other.avatar3D) other.avatar3D.visible = false;
                if (other.username?.wrapper)
                    other.username.wrapper.visible = false;
            }
            // Stop on the clap, whenever the rig became ready; never go back.
            const clapAt =
                (withoutRig ? startedAt : rigAt ?? now) +
                WORLD_TRAVEL_CAMERA_MS;
            mix = Math.max(
                mix,
                worldTravelCameraMix(
                    ((now - startedAt) / Math.max(1, clapAt - startedAt)) *
                        WORLD_TRAVEL_CAMERA_MS
                )
            );
            last = sampleWorldTravelCamera(
                options.start,
                options.avatarRotation,
                framing,
                mix
            );
            const feet = player.position;
            camera.position.set(
                feet.x + last.cameraOffset.x,
                feet.y + last.cameraOffset.y,
                feet.z + last.cameraOffset.z
            );
            camera.lookAt(
                feet.x + last.cameraTargetOffset.x,
                feet.y + last.cameraTargetOffset.y,
                feet.z + last.cameraTargetOffset.z
            );
            camera.updateMatrixWorld(true);
            const playing = rig?.active && rigAt !== undefined && !withoutRig;
            if (playing) {
                rig.depart(
                    {
                        position: feet,
                        rotation: options.avatarRotation,
                        height,
                        visible: true,
                    },
                    now - rigAt
                );
                if (avatar) avatar.visible = false;
            } else if (
                avatar &&
                Math.hypot(last.cameraOffset.x, last.cameraOffset.z) > 1
            )
                // A first-person visitor is seen as soon as the camera has
                // stepped back from their eyes.
                avatar.visible = true;
            return playing
                ? now - rigAt >= WORLD_TRAVEL_DEPARTURE_MS
                : withoutRig && mix >= 1;
        },
        /** The view the next world arrives in: crouched after the trip, or
         * the idle the visitor held when no rig could play it. */
        view(): LobbyTravelView {
            return {
                cameraOffset: { ...last.cameraOffset },
                cameraTargetOffset: { ...last.cameraTargetOffset },
                avatarRotation: options.avatarRotation,
                avatarLift: 0,
                avatarHeight: height,
                ...(rigAt === undefined || withoutRig
                    ? { avatarTravelPose: "idle" as const }
                    : {}),
                cameraMode: "third-person",
                fov: camera.fov,
            };
        },
        /** Put the world back, unless another space already owns the scene. */
        undo(replaced: boolean) {
            if (disposed) return;
            disposed = true;
            rig?.dispose();
            rig = undefined;
            // People first: one the darkening itself hid is put back by it.
            for (const [other, saved] of heldOthers) {
                other.visible = saved.visible;
                if (other.avatar3D && saved.avatar !== undefined)
                    other.avatar3D.visible = saved.avatar;
                if (other.username?.wrapper && saved.name !== undefined)
                    other.username.wrapper.visible = saved.name;
            }
            heldOthers.clear();
            lighten();
            if (!replaced && scene.background === black) {
                scene.background = savedBackground;
                scene.fog = savedFog;
            }
        },
    };
}
