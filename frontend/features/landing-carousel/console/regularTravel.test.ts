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
    sampleGameRise,
    sampleGameDeparture,
    gameReady,
} from "./gameCrouch";
import { entryView, gameEntryView } from "./travelStage";
import { makeIdle } from "./idle";
import { prepareRegularTravel } from "./regularTravel";

const bytes = (path: string) =>
    Uint8Array.from(readFileSync(join(__dirname, "../../../public", path)))
        .buffer;
const crouch = TRAVEL_ISOLATE_MS + TRAVEL_ANIMATION_PLAY_MS.TRAVEL_ATTACK;
const arrived = TRAVEL_DEPARTURE_MS + TRAVEL_POSE_BLEND_MS;
const orange = "console-home/avatars/orange.glb";

test.each([orange, "models/regulars/zenith.vrm"])(
    "%s steps into the opening split without skating or flipping a knee",
    async (path) => {
        const model = await regular(path);
        const at = (name: string) =>
            model.getObjectByName(name).getWorldPosition(new Vector3());
        const idle = makeIdle(model);
        const travel = await prepareRegularTravel(model);
        const bones = [
            "leftFoot",
            "rightFoot",
            "leftLowerLeg",
            "rightLowerLeg",
        ];
        const start = TRAVEL_ISOLATE_MS;
        const stride = TRAVEL_POSE_BLEND_MS;
        let previous: Vector3[] = [];
        let support: Vector3, ground: number;
        for (let t = 0; t <= 2 * stride + 80; t += 10) {
            idle((start + t) / 1000, 0);
            travel(start + t);
            const current = bones.map(at);
            const [front, rear] = current;
            // Check a whole step, including the transfer of weight. A knee
            // pole flip would jump much farther than the foot in 10 ms.
            previous.forEach((p, i) =>
                expect(current[i].distanceTo(p)).toBeLessThan(0.045)
            );
            previous = current;
            if (!t) {
                support = rear;
                ground = rear.y;
            }
            if (t <= stride)
                expect(rear.distanceTo(support)).toBeLessThan(0.005);
            if (t === stride) support = front;
            if (t >= stride && t <= 2 * stride)
                expect(front.distanceTo(support)).toBeLessThan(0.005);
            if (t === stride / 2)
                expect(front.y - ground).toBeGreaterThan(0.035);
            if (t === 1.5 * stride)
                expect(rear.y - ground).toBeGreaterThan(0.035);
            if (t === 2 * stride) expect(rear.z - front.z).toBeGreaterThan(0.5);
        }
    }
);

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

test("the baked joint rotations match the kit's ready idle", () => {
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
        spine: "Spine",
        head: "Head",
        leftUpperArm: "LeftArm",
        rightUpperArm: "RightArm",
        leftLowerArm: "LeftForeArm",
        rightLowerArm: "RightForeArm",
        leftUpperLeg: "LeftUpLeg",
        rightUpperLeg: "RightUpLeg",
        leftLowerLeg: "LeftLeg",
        rightLowerLeg: "RightLeg",
        leftFoot: "LeftFoot",
        rightFoot: "RightFoot",
        leftToes: "LeftToeBase",
        rightToes: "RightToeBase",
    })) {
        const track = IDLE_CC0.tracks.find(
            ({ name }: { name: string }) =>
                name === "mixamorig" + joint + ".quaternion"
        );
        expect(gameReady[name]).toEqual(track.values.slice(0, 4));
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
    "%s winds up through the whole attack and lands in the game crouch with both hands down",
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
        // The reference uses the whole wind-up, including the low sweep
        // before impact. Compare every key against the original track.
        let lowest = 1;
        for (let i = 0; i < rise.times.length; i++) {
            const ms =
                (1000 * rise.times[i]) / TRAVEL_ANIMATION_SPEED.TRAVEL_ATTACK;
            const elapsed = TRAVEL_ISOLATE_MS + ms;
            const pose = sampleGameDeparture(elapsed);
            if (elapsed < crouch)
                expect(pose.time).toBeCloseTo(rise.times[i], 6);
            if (ms < TRAVEL_POSE_BLEND_MS) continue;
            idle(ms / 1000, 0);
            travel(elapsed, 0, 1);
            const y = hips.position.y / rest.y;
            // Retargeting can shift the root to bring each shoe to ground.
            expect(Math.abs(y - rise.values[i * 3 + 1] / 96.7448)).toBeLessThan(
                0.09
            );
            if (ms < TRAVEL_CLAP_MS) lowest = Math.min(lowest, y);
        }
        expect(lowest).toBeLessThan(0.56);
        idle(1, 0);
        travel(TRAVEL_ISOLATE_MS + TRAVEL_CLAP_MS, 0, 1);
        expect(hips.position.y / rest.y).toBeGreaterThan(0.8);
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

test("the asymmetric landing is visible until the kit reveal and never bends twice", async () => {
    const model = await regular();
    const idle = makeIdle(model);
    const play = await prepareRegularTravel(model);
    const at = (name: string) =>
        model.getObjectByName(name).getWorldPosition(new Vector3());
    const draw = (elapsed: number, weight: number) => {
        idle(elapsed / 1000, 0);
        play(elapsed, weight * ALIGN_MS, 1 - weight);
        return { hip: at("hips"), hand: at("rightHand"), head: at("head") };
    };
    const held = draw(arrived, 0);
    expect(held.hand.y - at("leftHand").y).toBeGreaterThan(0.24);
    expect(at("leftFoot").z).toBeLessThan(at("rightFoot").z - 0.3);
    expect(held.head.y - held.hip.y).toBeGreaterThan(0.47);
    let previous = held,
        high = held.hip.y;
    for (let i = 1; i <= 32; i++) {
        const pose = draw(arrived + 12 * i, i / 32);
        expect(pose.head.y - pose.hip.y).toBeGreaterThan(0.47);
        expect(previous.hand.distanceTo(pose.hand)).toBeLessThan(0.065);
        high = Math.max(high, pose.hip.y);
        expect(high - pose.hip.y).toBeLessThan(0.01);
        previous = pose;
    }
    expect(previous.hand.distanceTo(held.hand)).toBeGreaterThan(0.35);
    expect(previous.hip.y).toBeGreaterThan(held.hip.y);
    const settled = draw(arrived + 900, 1);
    expect(previous.hand.distanceTo(settled.hand)).toBeLessThan(1e-5);
});

test.each([orange, "models/regulars/zenith.vrm"])(
    "%s lands both shoes and locks the soles while the upper body breathes",
    async (path) => {
        const model = await regular(path);
        const idle = makeIdle(model);
        const play = await prepareRegularTravel(model);
        const at = (name: string) =>
            model.getObjectByName(name).getWorldPosition(new Vector3());
        const mesh = model.getObjectByProperty(
            "isSkinnedMesh",
            true
        ) as SkinnedMesh;
        const vertices = mesh.geometry.attributes.position;
        const shoes: number[][] = [[], []],
            point = new Vector3();
        for (let i = 0; i < vertices.count; i++)
            if (vertices.getY(i) < 0.12)
                shoes[Number(vertices.getX(i) > 0)].push(i);
        let low = Infinity,
            high = -Infinity,
            marks: Vector3[];
        for (let i = 0; i <= 90; i++) {
            const ms = TRAVEL_DEPARTURE_MS + i * 20;
            idle(ms / 1000, 0);
            play(ms, 0, 1);
            const feet = [at("leftFoot"), at("rightFoot")];
            marks ??= feet;
            feet.forEach((p, j) =>
                expect(p.distanceTo(marks[j])).toBeLessThan(1e-4)
            );
            const hand = at("rightHand").y;
            high = Math.max(high, hand);
            low = Math.min(low, hand);
            if (!(i % 10)) {
                model.updateMatrixWorld(true);
                for (const indices of shoes) {
                    let min = Infinity;
                    for (const j of indices)
                        min = Math.min(
                            min,
                            mesh.applyBoneTransform(
                                j,
                                point.fromBufferAttribute(vertices, j)
                            ).y
                        );
                    expect(Math.abs(min)).toBeLessThan(0.01);
                }
            }
        }
        expect(high - low).toBeGreaterThan(0.06);
    }
);

test("the hands stay continuous as the clap releases into a single landing and hold", async () => {
    const model = await regular();
    const idle = makeIdle(model);
    const travel = await prepareRegularTravel(model);
    const hands = ["leftHand", "rightHand"].map((name) =>
        model.getObjectByName(name)
    );
    let last: Vector3[] = [];
    const hips = model.getObjectByName("hips");
    let lowest = Infinity;
    for (let ms = crouch - 200; ms <= arrived + 1400; ms += 10) {
        idle(ms / 1000, 0);
        travel(ms, 0, 1);
        if (ms >= crouch + 150 && ms <= TRAVEL_DEPARTURE_MS) {
            lowest = Math.min(lowest, hips.position.y);
            expect(hips.position.y - lowest).toBeLessThan(0.01);
        }
        if (ms >= arrived) expect(hips.position.y - lowest).toBeLessThan(0.055);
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
    const half = TRAVEL_POSE_BLEND_MS / 2;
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

test.each([orange, "models/regulars/zenith.vrm"])(
    "%s rises directly from the held stride with one supporting shoe throughout",
    async (path) => {
        const model = await regular(path),
            idle = makeIdle(model),
            travel = await prepareRegularTravel(model);
        const mesh = model.getObjectByProperty(
            "isSkinnedMesh",
            true
        ) as SkinnedMesh;
        const vertices = mesh.geometry.attributes.position;
        const soles: number[] = [];
        for (let i = 0; i < vertices.count; i++)
            if (vertices.getY(i) < 0.12) soles.push(i);
        const point = new Vector3();
        const bones = [
            "hips",
            "head",
            "leftHand",
            "rightHand",
            "leftFoot",
            "rightFoot",
        ].map((key) => model.getObjectByName(key));
        const draw = (elapsed: number, up: number) => {
            idle(elapsed / 1000, 0);
            travel(elapsed, -up, 1);
            model.updateMatrixWorld(true);
            let floor = Infinity;
            for (const i of soles)
                floor = Math.min(
                    floor,
                    mesh.applyBoneTransform(
                        i,
                        point.fromBufferAttribute(vertices, i)
                    ).y
                );
            expect(Math.abs(floor)).toBeLessThan(0.006);
            return bones.map((b) => b.getWorldPosition(new Vector3()));
        };
        const { clips } = await loadTravelAnimationPack();
        const hand = clips.TRAVEL_STAND_UP.tracks.find(
            (t) => t.name === "mixamorigRightHand.quaternion"
        );
        const key = new QuaternionKeyframeTrack(
            hand.name,
            hand.times,
            hand.values
        )
            .InterpolantFactoryMethodLinear()
            .evaluate(0.5);
        const expected = new Quaternion(
            -key[0],
            key[1],
            -key[2],
            key[3]
        ).normalize();
        for (const delay of [310, 570, 1190]) {
            const held = TRAVEL_DEPARTURE_MS + delay;
            draw(TRAVEL_DEPARTURE_MS - 10, 0);
            draw(TRAVEL_DEPARTURE_MS, 0);
            let prev = draw(held, 0);
            const start = prev[0].y,
                startHead = prev[1].y,
                mark = prev[4].clone();
            let peak = start;
            expect(sampleGameRise(held, 0).previous.time).toBeCloseTo(
                delay / 1000
            );
            for (let up = 10; up <= 700; up += 10) {
                const current = draw(held, up);
                const [hip, head, , , front, rear] = current;
                current.forEach((p, j) =>
                    expect(p.distanceTo(prev[j])).toBeLessThan(
                        up === 10 ? 0.002 : 0.055
                    )
                );
                expect(head.y - hip.y).toBeGreaterThan(0.47);
                expect(peak - hip.y).toBeLessThan(0.006);
                peak = Math.max(peak, hip.y);
                if (up <= 350)
                    expect(mark.distanceTo(front)).toBeLessThan(0.003);
                if (up === 350) {
                    // Confirm that the middle key comes directly from the real
                    // standing clip, with no kit crouch inserted in its place.
                    expect(bones[3].quaternion.angleTo(expected)).toBeLessThan(
                        0.0001
                    );
                    expect(hip.y - start).toBeGreaterThan(0.2);
                    expect(Math.abs(front.z - rear.z)).toBeGreaterThan(0.38);
                }
                prev = current;
            }
            // The game stands with knees apart and hips a little lower
            // than the narrow portrait idle. Use the VRM rise checks here.
            expect(prev[0].y - start).toBeGreaterThan(0.37);
            expect(prev[1].y - startHead).toBeGreaterThan(0.4);
            // The last frame belongs to the game's wider ready stance.
            // Match all its rotations, including both feet, on the raw VRM 0.
            for (const [name, [x, y, z, w]] of Object.entries(gameReady)) {
                const joint = model.getObjectByName(name);
                if (!joint) continue;
                const key = new Quaternion(-x, y, -z, w).normalize();
                expect(joint.quaternion.angleTo(key)).toBeLessThan(0.0001);
            }
            expect(Math.abs(prev[4].z - prev[5].z)).toBeGreaterThan(0.35);
        }
    }
);
