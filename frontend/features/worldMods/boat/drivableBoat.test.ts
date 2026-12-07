/** @jest-environment node */
import {
    AnimationClip,
    AnimationMixer,
    BoxGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    PerspectiveCamera,
    Quaternion,
    Vector3,
    VectorKeyframeTrack,
} from "three/webgpu";
import {
    setupDrivableBoat,
    type BoatHost,
    type DrivableBoatOptions,
} from "./drivableBoat";
import type { BoatModel } from "./speedboat";
import { HARBOUR_SWELL } from "./waves";

/** A dock along z = 14, the wall at its edge, and the author's launch. */
function harbour() {
    const space = new Group();
    const model = new Group();
    space.add(model);
    const material = new MeshBasicMaterial();
    const launch = new Mesh(new BoxGeometry(20, 4, 8), material);
    launch.name = "Launch";
    launch.position.set(0, 0, 23);
    const gate = new Mesh(new BoxGeometry(60, 20, 0.02), material);
    gate.name = "Gate";
    gate.position.set(0, 5, 14);
    const floor = new Mesh(new BoxGeometry(60, 1, 28), material);
    floor.name = "Floor";
    floor.position.set(0, -0.8, 0);
    model.add(launch, gate, floor);
    const add = (name: string, z: number) => {
        const mesh = new Mesh(new BoxGeometry(12, 6, 4), material);
        mesh.name = name;
        mesh.position.set(4, -1, z);
        model.add(mesh);
        return mesh;
    };
    return { space, model, launch, gate, colliders: [floor, gate], add };
}

function fakeBoat() {
    const calls = {
        fit: [] as number[],
        wheel: [] as number[],
        disposed: 0,
    };
    const boat: BoatModel = {
        object: new Group(),
        hull: { bow: 6, stern: 5, halfBeam: 2, rideHeight: 0 },
        helm: [-0.5, 0.5, 0],
        fitDriver: (height) => void calls.fit.push(height),
        setWheel: (steer) => void calls.wheel.push(steer),
        dispose: () => void calls.disposed++,
    };
    const at = () => new Vector3().setFromMatrixPosition(boat.object.matrix);
    return { boat, calls, at };
}

function fakeHost() {
    const frames: ((delta: number) => void)[] = [];
    const keyDowns: ((event: KeyboardEvent) => void)[] = [];
    const listen = <T>(list: T[], callback: T) => {
        list.push(callback);
        return () => void list.splice(list.indexOf(callback), 1);
    };
    const state = {
        held: false,
        keys: {} as Record<string, boolean>,
        player: new Vector3(0, -0.3, 0),
        camera: new PerspectiveCamera(),
        turned: 0,
        continuous: false,
        helm: [] as (number | null)[],
        facing: [0, 0] as [number, number],
        up: null as Vector3 | null,
    };
    const host: BoatHost = {
        playerPosition: () => state.player,
        keys: () => state.keys,
        camera: () => state.camera,
        onFrame: (callback) => listen(frames, callback),
        onLateFrame: (callback) => listen(frames, callback),
        onKeyDown: (callback) => listen(keyDowns, callback),
        hold: (held) => void (state.held = held),
        isHeld: () => state.held,
        place(position, facingX, facingZ, up) {
            state.player.copy(position);
            state.facing = [facingX, facingZ];
            state.up = up ? up.clone() : null;
        },
        standAt(position) {
            state.player.copy(position);
            state.up = null;
        },
        turnCamera(radians) {
            state.turned += radians;
            state.camera.rotateY(radians);
            return true;
        },
        setContinuous: (active) => void (state.continuous = active),
        avatarHeight: () => 3,
        helm: (steer) => void state.helm.push(steer),
    };
    return {
        host,
        state,
        listeners: () => frames.length + keyDowns.length,
        run(seconds: number) {
            for (let t = 0; t < seconds; t += 1 / 60)
                for (const frame of [...frames]) frame(1 / 60);
        },
        press(code: string, extra: Partial<KeyboardEvent> = {}) {
            for (const down of [...keyDowns])
                down({ code, ...extra } as KeyboardEvent);
        },
    };
}

const BERTH = { x: 4, z: 21, heading: -Math.PI / 2 };

function setup(
    scene = harbour(),
    more: Partial<DrivableBoatOptions> = {},
    fake = fakeHost()
) {
    const made = fakeBoat();
    const undo = setupDrivableBoat({
        host: fake.host,
        space: scene.space,
        model: scene.model,
        colliders: scene.colliders,
        mixer: new AnimationMixer(scene.model),
        animations: [],
        boat: made.boat,
        replaces: ["Launch"],
        gateName: "Gate",
        berth: BERTH,
        pier: { minX: -1.6, maxX: 1.6, maxZ: 26, y: -0.3 },
        waterLevel: -2,
        waves: HARBOUR_SWELL,
        chase: { distance: 13, height: 4 },
        ...more,
    });
    /** Walks onto the pier and takes the wheel. */
    const board = () => {
        fake.state.player.set(0, -0.3, 20);
        fake.run(0.1);
        fake.press("KeyG");
        fake.run(0.1);
    };
    return { ...scene, ...made, fake, undo, board };
}

test("leaves a room without the dock's wall alone", () => {
    const scene = harbour();
    scene.colliders.pop();
    const children = scene.space.children.length;
    const { undo, fake } = setup(scene);
    expect(undo).toBeNull();
    expect(scene.space.children).toHaveLength(children);
    expect(scene.launch.visible).toBe(true);
    expect(fake.listeners()).toBe(0);
});

test("opens the wall, builds a pier and moors the boat in place of the launch", () => {
    const { colliders, gate, space, launch, boat, calls, at, undo } = setup();
    expect(colliders).not.toContain(gate);
    expect(colliders.map((collider) => collider.name)).toContain("Floor");
    // the pier's deck and the rails round it, none of them drawn
    expect(colliders).toHaveLength(7);
    for (const collider of colliders.slice(1))
        expect(collider.visible).toBe(false);
    expect(space.getObjectByName("boatPier")?.visible).toBe(true);
    expect(launch.visible).toBe(false);
    expect(boat.object.parent?.name).toBe("boatHelpers");
    expect(at().x).toBeCloseTo(BERTH.x, 5);
    expect(at().z).toBeCloseTo(BERTH.z, 5);

    undo!();
    expect(space.getObjectByName("boatHelpers")).toBeUndefined();
    expect(launch.visible).toBe(true);
    expect(calls.disposed).toBe(1);
});

test("G takes the wheel only from the pier", () => {
    const { fake, calls } = setup();
    fake.run(0.1);
    fake.press("KeyG");
    expect(fake.state.held).toBe(false);

    fake.state.player.set(0, -0.3, 20);
    fake.run(0.1);
    fake.press("KeyG", { ctrlKey: true });
    fake.press("KeyG", { repeat: true });
    expect(fake.state.held).toBe(false);
    fake.press("KeyG");
    expect(fake.state.held).toBe(true);
    expect(fake.state.continuous).toBe(true);
    // the helm is sized to the visitor's avatar
    expect(calls.fit).toEqual([3]);
});

test("drives, carries the visitor, turns the wheel and comes back", () => {
    const { fake, at, calls, board } = setup();
    board();
    // the view comes round behind the boat (it started looking along -z)
    expect(Math.abs(fake.state.turned)).toBeCloseTo(Math.PI, 5);

    fake.state.keys.KeyW = true;
    fake.run(4);
    expect(at().z).toBeGreaterThan(BERTH.z + 15);
    expect(Math.abs(at().x - BERTH.x)).toBeLessThan(1);
    // at the helm, half a unit astern of the boat's origin
    expect(fake.state.player.z).toBeCloseTo(at().z - 0.5, 0);
    // the chase camera sits behind the stern, above the water
    expect(fake.state.camera.position.z).toBeLessThan(at().z - 8);
    expect(fake.state.camera.position.y).toBeGreaterThan(-1);
    // hands on a wheel held straight
    expect(fake.state.helm.at(-1)).toBeCloseTo(0, 5);

    fake.state.keys.KeyA = true;
    fake.run(2);
    // turning to port swings the bow towards +x, the wheel and hands too
    expect(at().x).toBeGreaterThan(BERTH.x + 1);
    expect(calls.wheel.at(-1)).toBeGreaterThan(0.9);
    expect(fake.state.helm.at(-1)).toBeGreaterThan(0.9);
    // ...and not all at once
    const first = calls.wheel.findIndex((steer) => steer > 0);
    expect(calls.wheel[first]).toBeLessThan(0.3);

    fake.press("KeyG");
    expect(fake.state.held).toBe(false);
    expect(fake.state.continuous).toBe(false);
    expect(fake.state.helm.at(-1)).toBeNull();
    expect(calls.wheel.at(-1)).toBe(0);
    // back on the pier
    expect(fake.state.player.x).toBeCloseTo(0, 5);
    expect(fake.state.player.y).toBeCloseTo(-0.3, 5);
    expect(fake.state.player.z).toBeGreaterThan(15);
    expect(fake.state.player.z).toBeLessThan(25);
    fake.state.keys = {};
    fake.run(0.1);
    expect(at().x).toBeCloseTo(BERTH.x, 5);
    expect(at().z).toBeCloseTo(BERTH.z, 5);
});

test("the visitor rides the hull rigidly: same place, same tilt, same frame", () => {
    const { fake, boat, board } = setup();
    board();
    fake.state.keys.KeyW = true;
    fake.state.keys.KeyA = true;
    fake.run(3);
    const hull = boat.object.matrix;
    const bow = new Vector3().setFromMatrixColumn(hull, 0);
    const deck = new Vector3().setFromMatrixColumn(hull, 1);
    // under way and turning, the hull is off level both ways
    expect(Math.abs(deck.x) + Math.abs(deck.z)).toBeGreaterThan(0.05);
    // feet at the helm of the hull as it was last drawn
    const helm = new Vector3(...boat.helm).applyMatrix4(hull);
    expect(fake.state.player.distanceTo(helm)).toBeLessThan(1e-6);
    // head along the deck's up
    expect(fake.state.up.distanceTo(deck)).toBeLessThan(1e-6);
    // a host turns the avatar on the ground, then leans it: that faces
    // the bow exactly
    const [x, z] = fake.state.facing;
    expect(Math.hypot(x, z)).toBeCloseTo(1, 5);
    const lean = new Quaternion().setFromUnitVectors(
        new Vector3(0, 1, 0),
        fake.state.up
    );
    const faces = new Vector3(x, 0, z).applyQuaternion(lean);
    expect(faces.distanceTo(bow)).toBeLessThan(1e-6);

    fake.press("KeyG");
    expect(fake.state.up).toBeNull();
});

test("stops at what stands in the water and can be seen", () => {
    const scene = harbour();
    scene.add("Rock", 70);
    const { fake, at, board } = setup(scene);
    board();
    fake.state.keys.KeyW = true;
    fake.run(8);
    expect(at().z).toBeLessThan(70 - 2 - 5);
    expect(at().z).toBeGreaterThan(50);
});

test("sails through what moves and through walls nobody can see", () => {
    const scene = harbour();
    // a shark a clip moves about, and a wall made for visitors on foot
    scene.add("Shark", 60);
    scene.add("Fence", 80).visible = false;
    const swim = new AnimationClip("swim", 1, [
        new VectorKeyframeTrack(
            "Shark.position",
            [0, 1],
            [4, -1, 60, 9, -1, 60]
        ),
    ]);
    const { fake, at, board } = setup(scene, { animations: [swim] });
    board();
    fake.state.keys.KeyW = true;
    fake.run(8);
    expect(at().z).toBeGreaterThan(100);
});

test("cannot leave the shore's circle", () => {
    const { fake, at, board } = setup(harbour(), {
        shore: { x: 0, z: 0, radius: 60 },
    });
    board();
    fake.state.keys.KeyW = true;
    fake.run(10);
    // the bow, six units ahead, is what meets the shore
    expect(Math.hypot(at().x, at().z)).toBeLessThan(60);
    expect(Math.hypot(at().x, at().z)).toBeGreaterThan(45);
});

test("lets go of the visitor when the engine or the world does", () => {
    const { fake, undo, board } = setup();
    board();
    // the engine freed the avatar itself
    fake.state.held = false;
    fake.run(0.1);
    expect(fake.state.continuous).toBe(false);
    expect(fake.state.player.z).toBeLessThan(25);
    expect(fake.state.helm.at(-1)).toBeNull();

    fake.press("KeyG");
    expect(fake.state.held).toBe(true);
    undo!();
    expect(fake.state.held).toBe(false);
    expect(fake.listeners()).toBe(0);
});
