/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import {
    Euler,
    MeshBasicMaterial,
    Quaternion,
    QuaternionKeyframeTrack,
    SkinnedMesh,
    Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
    loadTravelAnimationPack,
    TRAVEL_ANIMATION_PLAY_MS,
    TRAVEL_ANIMATION_SPEED,
    TRAVEL_PACK_URL,
} from "@features/lobby/travelAnimationPack";
import { TRAVEL_POSE_BLEND_MS } from "@features/lobby/travelAnimationSequence";
import {
    TRAVEL_CLAP_MS,
    TRAVEL_DEPARTURE_MS,
    TRAVEL_ISOLATE_MS,
} from "@features/lobby/worldTravelTiming";
import { crouchPose } from "../../../../games/kits/avatar/src/arrival";
import {
    ALIGN_MS,
    sampleGameDeparture,
    gameIdle,
    SWEEP_BLEND_MS,
} from "./gameCrouch";
import { entryView, gameEntryView, stageTime } from "./travelStage";
import { makeIdle } from "./idle";
import { prepareRegularTravel } from "./regularTravel";

const bytes = (path: string) =>
    Uint8Array.from(readFileSync(join(__dirname, "../../../public", path)))
        .buffer;
const crouch = TRAVEL_ISOLATE_MS + TRAVEL_ANIMATION_PLAY_MS.TRAVEL_ATTACK;
const arrived = TRAVEL_DEPARTURE_MS + TRAVEL_POSE_BLEND_MS;
const orange = "console-home/avatars/orange.glb";

// Real skinned geometry and inverse bind matrices, with no image decoder.
async function regular(path = orange) {
    const loader = new GLTFLoader().register(() => ({
        name: "untextured",
        loadMaterial: async () => new MeshBasicMaterial(),
    }));
    const { scene } = await loader.parseAsync(bytes(path), "");
    return scene;
}

const fetchAsset = jest.fn(async (path: string) => ({
    ok: true,
    arrayBuffer: async () => bytes(path),
}));
const savedFetch = globalThis.fetch;
beforeAll(() => {
    Object.assign(globalThis, { fetch: fetchAsset });
});
afterAll(() => {
    globalThis.fetch = savedFetch;
});

test("the baked torso and hand rotations match the kit's ready idle", () => {
    const { IDLE_CC0, IDLE } = JSON.parse(
        readFileSync(
            join(
                __dirname,
                "../../../../games/kits/avatar/motion/locomotion.json"
            ),
            "utf8"
        )
    );
    const rootY = (clip: typeof IDLE) =>
        clip.tracks.find(
            ({ name }: { name: string }) => name === "mixamorigHips.position"
        ).values[1];
    const home = entryView(),
        game = gameEntryView();
    const hipHeight = 0.48 * home.avatarHeight;
    const movement = hipHeight * (rootY(IDLE_CC0) / rootY(IDLE) - 1);
    expect(game.cameraOffset.y - home.cameraOffset.y).toBeCloseTo(movement, 6);
    expect(game.cameraTargetOffset.y - home.cameraTargetOffset.y).toBeCloseTo(
        movement,
        6
    );
    for (const [name, joint] of Object.entries({
        hips: "Hips",
        chest: "Spine1",
        upperChest: "Spine2",
        neck: "Neck",
        leftShoulder: "LeftShoulder",
        rightShoulder: "RightShoulder",
        leftHand: "LeftHand",
        rightHand: "RightHand",
    })) {
        const track = IDLE_CC0.tracks.find(
            ({ name }: { name: string }) =>
                name === "mixamorig" + joint + ".quaternion"
        );
        expect(gameIdle[name]).toEqual(track.values.slice(0, 4));
    }
});

test("two Regulars share the pack but have independent poses", async () => {
    const [a, b] = await Promise.all([regular(), regular()]);
    const [play] = await Promise.all([
        prepareRegularTravel(a),
        prepareRegularTravel(b),
    ]);
    const neck = b.getObjectByName("head");
    const before = neck.quaternion.clone();
    play(arrived);
    expect(before.equals(neck.quaternion)).toBe(true);
    expect(before.equals(a.getObjectByName("head").quaternion)).toBe(false);
    expect(fetchAsset).toHaveBeenCalledTimes(1);
    expect(fetchAsset.mock.calls[0][0]).toBe(TRAVEL_PACK_URL);
});

test.each([orange, "models/regulars/zenith.vrm"])(
    "%s preserves the attack's lift and lands in the game crouch with both hands down",
    async (path) => {
        const model = await regular(path);
        const hips = model.getObjectByName("hips");
        const rest = hips.position.clone();
        const idle = makeIdle(model);
        model.rotation.y = 1.25;
        model.scale.setScalar(0.72);
        const feet = ["leftFoot", "rightFoot", "leftToes", "rightToes"].map(
            (name) => model.getObjectByName(name)
        );
        const heights = () =>
            feet.map((foot) => foot.getWorldPosition(new Vector3()).y);
        const base = heights();
        // Bind while the normal Home animation has the hips off the floor.
        idle(0.25, 0.3, 1);
        const travel = await prepareRegularTravel(model);
        const { clips } = await loadTravelAnimationPack();
        const rise = clips.TRAVEL_ATTACK.tracks.find(
            (track) => track.name === "mixamorigHips.position"
        );
        // The arm sweep and clap never revisit the deep wind-up.
        for (let ms = 0; ms < TRAVEL_CLAP_MS; ms += 16) {
            idle(ms / 1000, 0);
            travel(TRAVEL_ISOLATE_MS + ms);
            expect(hips.position.y / rest.y).toBeGreaterThan(0.8);
        }
        for (let i = 0; i < rise.times.length; i++) {
            const ms =
                (1000 * rise.times[i]) / TRAVEL_ANIMATION_SPEED.TRAVEL_ATTACK;
            if (ms < TRAVEL_CLAP_MS) continue;
            travel(TRAVEL_ISOLATE_MS + ms);
            expect(hips.position.y / rest.y).toBeCloseTo(
                rise.values[i * 3 + 1] / 96.7448,
                5
            );
        }
        for (
            let ms = crouch + TRAVEL_POSE_BLEND_MS;
            ms < arrived + 1800;
            ms += 80
        ) {
            idle(ms / 1000, 0);
            travel(ms);
            const gaps = heights().map((y, i) => y - base[i]);
            expect(Math.min(...gaps)).toBeCloseTo(0, 6);
        }
        const pose = crouchPose(
            1,
            model.getObjectByName("leftLowerLeg").position.length(),
            model.getObjectByName("leftFoot").position.length()
        );
        idle(arrived / 1000, 0);
        travel(arrived, ALIGN_MS);
        expect(Math.abs(hips.position.y - (rest.y - pose.drop))).toBeLessThan(
            0.02
        );
        for (const side of ["left", "right"]) {
            const sign = side === "left" ? 1 : -1;
            const target = new Quaternion().setFromEuler(
                new Euler(
                    0,
                    -sign * pose.armForward,
                    -sign * pose.armDown,
                    "YZX"
                )
            );
            const arm = model.getObjectByName(side + "UpperArm");
            expect(arm.quaternion.angleTo(target)).toBeLessThan(0.001);
            const hand = model.getObjectByName(side + "Hand");
            expect(hand.getWorldPosition(new Vector3()).y).toBeLessThan(
                arm.getWorldPosition(new Vector3()).y
            );
        }
        const chest = model.getObjectByName("chest");
        const first = chest.quaternion.clone();
        idle(arrived / 1000 + 1, 0);
        travel(arrived + 1000, ALIGN_MS);
        expect(first.angleTo(chest.quaternion)).toBeLessThan(0.00001);
        expect(model.rotation.y).toBe(1.25);
        expect(model.scale.y).toBe(0.72);
        // Check the bottom of the actual shoes as well as the bone pivots.
        model.updateWorldMatrix(true, true);
        const mesh = model.getObjectByProperty(
            "isSkinnedMesh",
            true
        ) as SkinnedMesh;
        const vertices = mesh.geometry.attributes.position;
        const point = new Vector3();
        let low = Infinity;
        for (let i = 0; i < vertices.count; i++) {
            if (vertices.getY(i) > 0.12) continue;
            point.fromBufferAttribute(vertices, i);
            low = Math.min(low, mesh.applyBoneTransform(i, point).y);
        }
        expect(Math.abs(low)).toBeLessThan(0.01);
    }
);

test("the party braces together and comes out of the group shot without a second knee bend", async () => {
    const model = await regular();
    const idle = makeIdle(model);
    const play = await prepareRegularTravel(model);
    const at = (name: string) =>
        model.getObjectByName(name).getWorldPosition(new Vector3());
    const draw = (group: number) => {
        idle(0, 0);
        play(arrived, ALIGN_MS, group);
        return {
            hip: at("hips"),
            hand: at("rightHand"),
            ankle: at("leftFoot"),
        };
    };
    const game = draw(0),
        braced = draw(1);
    expect(braced.hand.distanceTo(game.hand)).toBeGreaterThan(0.18);
    // Hands stay clear of the shorts throughout the loading hold.
    for (const side of ["left", "right"]) {
        expect(at(side + "Hand").y).toBeGreaterThan(braced.hip.y);
        expect(at(side + "Hand").z).toBeLessThan(
            at(side + "LowerLeg").z - 0.04
        );
    }
    let previous = braced.hand;
    for (let i = 1; i <= 24; i++) {
        const pose = draw(1 - i / 24);
        expect(Math.abs(pose.hip.y - game.hip.y)).toBeLessThan(0.012);
        expect(pose.ankle.distanceTo(game.ankle)).toBeLessThan(0.035);
        expect(previous.distanceTo(pose.hand)).toBeLessThan(0.04);
        previous = pose.hand;
    }
    expect(previous.distanceTo(game.hand)).toBeLessThan(0.00001);
});

test("the hands settle into the game pose continuously, including the first waiting frame", async () => {
    const model = await regular();
    const idle = makeIdle(model);
    const travel = await prepareRegularTravel(model);
    const hands = ["leftHand", "rightHand"].map((name) =>
        model.getObjectByName(name)
    );
    let last: Vector3[] = [];
    const hips = model.getObjectByName("hips");
    let lowest = Infinity;
    for (let ms = 1770; ms <= 3350; ms += 10) {
        const step = stageTime(ms);
        idle(step.time / 1000, 0);
        travel(step.time, step.alignmentMs);
        if (ms >= 1800) {
            lowest = Math.min(lowest, hips.position.y);
            expect(hips.position.y - lowest).toBeLessThan(0.01);
        }
        const points = hands.map((hand) =>
            hand.getWorldPosition(new Vector3())
        );
        for (let i = 0; i < last.length; i++) {
            expect(last[i].distanceTo(points[i])).toBeLessThan(0.08);
        }
        last = points;
    }
});

test("the live idle blends into the attack, then its last frame blends into the crouch", async () => {
    const model = await regular();
    const idle = makeIdle(model);
    const travel = await prepareRegularTravel(model);
    const hand = model.getObjectByName("rightHand");
    idle(0.75, -0.5);
    const start = hand.quaternion.clone();
    travel(TRAVEL_ISOLATE_MS - 1);
    travel(TRAVEL_ISOLATE_MS);
    expect(hand.quaternion.equals(start)).toBe(true);

    const { clips } = await loadTravelAnimationPack();
    const handAt = (
        name: "TRAVEL_ATTACK" | "TRAVEL_CROUCH_DOWN",
        ms: number
    ) => {
        const track = clips[name].tracks.find(
            (entry) => entry.name === "mixamorigRightHand.quaternion"
        );
        const sample = new QuaternionKeyframeTrack(
            track.name,
            track.times,
            track.values
        ).InterpolantFactoryMethodLinear();
        const [x, y, z, w] = sample.evaluate(
            (ms * TRAVEL_ANIMATION_SPEED[name]) / 1000
        );
        return new Quaternion(-x, y, -z, w).normalize();
    };
    const half = SWEEP_BLEND_MS / 2;
    travel(TRAVEL_ISOLATE_MS + half);
    expect(
        hand.quaternion.angleTo(
            start.slerp(
                handAt(
                    "TRAVEL_ATTACK",
                    (sampleGameDeparture(TRAVEL_ISOLATE_MS + half).time *
                        1000) /
                        TRAVEL_ANIMATION_SPEED.TRAVEL_ATTACK
                ),
                0.5
            )
        )
    ).toBeLessThan(0.001);
    const last = handAt(
        "TRAVEL_ATTACK",
        TRAVEL_ANIMATION_PLAY_MS.TRAVEL_ATTACK
    );
    travel(crouch);
    expect(hand.quaternion.angleTo(last)).toBeLessThan(0.001);
    idle(2, 0);
    const crossing = TRAVEL_POSE_BLEND_MS / 2;
    travel(crouch + crossing);
    expect(
        hand.quaternion.angleTo(
            last.slerp(handAt("TRAVEL_CROUCH_DOWN", crossing), 0.5)
        )
    ).toBeLessThan(0.001);
});
