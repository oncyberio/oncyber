import * as THREE from "three";
import {
    WORLD_TRAVEL_RIG_WAIT_MS,
    createWorldTravelDeparture,
    darkenWorld,
    type WorldTravelRig,
} from "./worldTravelDeparture";
import {
    WORLD_TRAVEL_CAMERA_MS,
    WORLD_TRAVEL_DEPARTURE_MS,
} from "@features/lobby/worldToWorldTravel";
import { readLobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";

const flush = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
};

function world() {
    const scene: any = new THREE.Scene();
    scene.background = new THREE.Color(0.4, 0.5, 0.6);
    scene.fog = new THREE.Fog(0xffffff, 1, 50);
    const room = new THREE.Group();
    const wall = new THREE.Mesh();
    const lamp = new THREE.PointLight();
    room.add(wall, lamp);
    const artworks = new THREE.Group();
    const alreadyHidden = new THREE.Group();
    alreadyHidden.visible = false;
    // The visitor's body is drawn from a shared container inside a group.
    const people = new THREE.Group();
    const avatarContainer = new THREE.Group();
    avatarContainer.name = "avatarContainer";
    const besideAvatars = new THREE.Mesh();
    people.add(avatarContainer, besideAvatars);
    const player: any = new THREE.Group();
    player.position.set(10, 1, -4);
    const other: any = new THREE.Group();
    other.avatar3D = { visible: true };
    other.username = { wrapper: { visible: true } };
    scene.add(room, artworks, alreadyHidden, people, player, other);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    camera.position.set(12, 3, -1);
    return {
        scene,
        room,
        wall,
        artworks,
        alreadyHidden,
        people,
        avatarContainer,
        besideAvatars,
        player,
        other,
        camera,
    };
}

function rig(ready: Promise<void> = Promise.resolve()) {
    const calls: { elapsed: number; pose: any }[] = [];
    let active = false;
    const instance: WorldTravelRig & { disposed: boolean } = {
        disposed: false,
        get active() {
            return active;
        },
        async prepare() {
            await ready;
            active = true;
        },
        depart(pose, elapsed) {
            calls.push({ elapsed, pose: { ...pose } });
        },
        dispose() {
            instance.disposed = true;
        },
    };
    return { instance, calls };
}

const start = {
    cameraOffset: { x: 2, y: 2, z: 3 },
    cameraTargetOffset: { x: 0, y: 1.2, z: 0 },
};

describe("darkening a world", () => {
    it("hides everything but the visitor and the shared avatar container, and puts it back", () => {
        const w = world();
        const lighten = darkenWorld(w.scene, [w.player]);
        expect(w.room.visible).toBe(false);
        expect(w.artworks.visible).toBe(false);
        expect(w.other.visible).toBe(false);
        expect(w.besideAvatars.visible).toBe(false);
        // One flag on the highest object: children keep their own.
        expect(w.wall.visible).toBe(true);
        expect(w.player.visible).toBe(true);
        expect(w.people.visible).toBe(true);
        expect(w.avatarContainer.visible).toBe(true);
        expect(w.scene.visible).toBe(true);
        lighten();
        expect(w.room.visible).toBe(true);
        expect(w.artworks.visible).toBe(true);
        expect(w.other.visible).toBe(true);
        expect(w.besideAvatars.visible).toBe(true);
        // What was hidden before stays hidden.
        expect(w.alreadyHidden.visible).toBe(false);
    });
});

describe("leaving a world for another", () => {
    it("goes dark at once, plays the trip on the rig and stops the camera on the clap", async () => {
        const w = world();
        const avatar: any = { visible: true };
        const { instance, calls } = rig();
        let now = 1000;
        const sky = w.scene.background;
        const trip = createWorldTravelDeparture({
            scene: w.scene,
            player: w.player,
            avatar,
            camera: w.camera,
            others: () => [w.player, w.other],
            start,
            avatarRotation: 0.5,
            avatarHeight: 1.7,
            createRig: async () => instance,
            now: () => now,
        });
        // Dark before any frame and before the rig exists.
        expect(w.room.visible).toBe(false);
        expect(w.scene.background).not.toBe(sky);
        expect(w.scene.background.getHex()).toBe(0);
        expect(w.scene.fog).toBeNull();
        expect(trip.update(now)).toBe(false);
        // The first frame is the view the visitor had.
        expect(w.camera.position.x).toBeCloseTo(12);
        expect(w.camera.position.y).toBeCloseTo(3);
        expect(w.camera.position.z).toBeCloseTo(-1);
        expect(avatar.visible).toBe(true);
        await flush();
        // The rig's clock starts when it is ready.
        now = 1100;
        expect(trip.update(now)).toBe(false);
        expect(avatar.visible).toBe(false);
        expect(calls[calls.length - 1].elapsed).toBe(100);
        expect(calls[calls.length - 1].pose).toMatchObject({
            rotation: 0.5,
            height: 1.7,
            visible: true,
        });
        expect(w.other.visible).toBe(false);
        expect(w.other.avatar3D.visible).toBe(false);
        expect(w.other.username.wrapper.visible).toBe(false);
        // Just before the clap the camera is still moving; on it, it has stopped.
        now = 1000 + WORLD_TRAVEL_CAMERA_MS - 60;
        trip.update(now);
        const before = w.camera.position.clone();
        now = 1000 + WORLD_TRAVEL_CAMERA_MS;
        trip.update(now);
        const onClap = w.camera.position.clone();
        expect(before.distanceTo(onClap)).toBeGreaterThan(0);
        now += 400;
        expect(trip.update(now)).toBe(false);
        expect(w.camera.position.distanceTo(onClap)).toBeCloseTo(0);
        // Behind an avatar that faces (sin, cos), and centred on it.
        const back = new THREE.Vector3(
            onClap.x - w.player.position.x,
            0,
            onClap.z - w.player.position.z
        ).normalize();
        expect(back.x).toBeCloseTo(-Math.sin(0.5));
        expect(back.z).toBeCloseTo(-Math.cos(0.5));
        // Done once the crouch-down has played in full.
        now = 1000 + WORLD_TRAVEL_DEPARTURE_MS - 1;
        expect(trip.update(now)).toBe(false);
        now = 1000 + WORLD_TRAVEL_DEPARTURE_MS;
        expect(trip.update(now)).toBe(true);
        const view = readLobbyTravelView(trip.view());
        expect(view).toBeTruthy();
        // No idle flag: the next world stands the visitor up.
        expect(view.avatarTravelPose).toBeUndefined();
        expect(view.cameraMode).toBe("third-person");
        expect(view.avatarHeight).toBe(1.7);
    });

    it("never moves the camera back when the rig is late", async () => {
        const w = world();
        let release = () => {};
        const { instance } = rig(new Promise((resolve) => (release = resolve)));
        let now = 0;
        const trip = createWorldTravelDeparture({
            scene: w.scene,
            player: w.player,
            camera: w.camera,
            others: () => [],
            start,
            avatarRotation: 0,
            createRig: async () => instance,
            now: () => now,
        });
        const progress = () =>
            Math.hypot(
                w.camera.position.x - 12,
                w.camera.position.y - 3,
                w.camera.position.z + 1
            );
        let previous = 0;
        for (now = 0; now <= 900; now += 50) {
            trip.update(now);
            expect(progress()).toBeGreaterThanOrEqual(previous - 1e-9);
            previous = progress();
        }
        release();
        await flush();
        for (; now <= 900 + WORLD_TRAVEL_CAMERA_MS + 200; now += 50) {
            trip.update(now);
            expect(progress()).toBeGreaterThanOrEqual(previous - 1e-9);
            previous = progress();
        }
        // In place on the clap of the late rig.
        const end = w.camera.position.clone();
        trip.update(now + 500);
        expect(w.camera.position.distanceTo(end)).toBeCloseTo(0);
    });

    it("leaves without the clap when no rig can be made", async () => {
        const w = world();
        const avatar: any = { visible: true };
        let now = 0;
        const trip = createWorldTravelDeparture({
            scene: w.scene,
            player: w.player,
            avatar,
            camera: w.camera,
            others: () => [],
            start,
            avatarRotation: 0,
            createRig: async () => {
                throw new Error("no avatar");
            },
            now: () => now,
        });
        await flush();
        now = WORLD_TRAVEL_CAMERA_MS - 10;
        expect(trip.update(now)).toBe(false);
        now = WORLD_TRAVEL_CAMERA_MS;
        expect(trip.update(now)).toBe(true);
        expect(avatar.visible).toBe(true);
        expect(trip.view().avatarTravelPose).toBe("idle");
    });

    it("stops waiting for a rig that never comes", () => {
        const w = world();
        let now = 0;
        const trip = createWorldTravelDeparture({
            scene: w.scene,
            player: w.player,
            camera: w.camera,
            others: () => [],
            start,
            avatarRotation: 0,
            createRig: () => new Promise(() => {}),
            now: () => now,
        });
        now = WORLD_TRAVEL_RIG_WAIT_MS;
        expect(trip.update(now)).toBe(false);
        let done = false;
        for (; now <= WORLD_TRAVEL_RIG_WAIT_MS + 3000 && !done; now += 50)
            done = trip.update(now);
        expect(done).toBe(true);
        expect(trip.view().avatarTravelPose).toBe("idle");
    });

    it("puts the world back when the trip is called off", async () => {
        const w = world();
        const { instance } = rig();
        const sky = w.scene.background,
            fog = w.scene.fog;
        const trip = createWorldTravelDeparture({
            scene: w.scene,
            player: w.player,
            camera: w.camera,
            others: () => [w.other],
            start,
            avatarRotation: 0,
            createRig: async () => instance,
            now: () => 0,
        });
        await flush();
        trip.update(0);
        trip.undo(false);
        expect(w.room.visible).toBe(true);
        expect(w.other.visible).toBe(true);
        expect(w.other.avatar3D.visible).toBe(true);
        expect(w.other.username.wrapper.visible).toBe(true);
        expect(w.scene.background).toBe(sky);
        expect(w.scene.fog).toBe(fog);
        expect(instance.disposed).toBe(true);
        expect(trip.update(10)).toBe(false);
    });

    it("leaves the next world's sky alone once the scene is replaced", async () => {
        const w = world();
        const trip = createWorldTravelDeparture({
            scene: w.scene,
            player: w.player,
            camera: w.camera,
            others: () => [],
            start,
            avatarRotation: 0,
            createRig: async () => rig().instance,
            now: () => 0,
        });
        const next = new THREE.Color(1, 0, 0);
        w.scene.background = next;
        trip.undo(true);
        expect(w.scene.background).toBe(next);
    });
});
