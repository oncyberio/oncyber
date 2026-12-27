/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { type Object3D, PerspectiveCamera, Scene, Vector3 } from "three";
import { createAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { TRAVEL_ISOLATE_MS } from "@features/lobby/worldTravelTiming";
import { TRAVEL_POSE_BLEND_MS } from "@features/lobby/travelAnimationSequence";
import { ALIGN_MS, GAME_CROUCH_MS, gameReady } from "./gameCrouch";
import { entryView, frameStage } from "./travelStage";
import type { GameFigure } from "./gameFigure";
import { PAIR_GAP, PAIR_Z } from "./partyTravel";
import { bindProfileTravel } from "./profileTravel";

jest.mock("three/examples/jsm/loaders/DRACOLoader.js", () => ({
    DRACOLoader: class {
        setDecoderPath() {
            return this;
        }
        dispose() {}
    },
}));

// Keep the real loader, profile skeleton, VRM plugin and animation mixer.
// A texture decoder and a graphics context are unnecessary to check the pose.
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => {
    const { GLTFLoader } = jest.requireActual(
        "three/examples/jsm/loaders/GLTFLoader.js"
    );
    const { MeshBasicMaterial, Texture } = jest.requireActual("three");
    return {
        GLTFLoader: class extends GLTFLoader {
            constructor() {
                super();
                this.register(() => ({
                    name: "untextured",
                    loadMaterial: async () => new MeshBasicMaterial(),
                    loadTexture: async () => new Texture(),
                }));
            }
        },
    };
});

const saved = { window: globalThis.window, fetch: globalThis.fetch };

test.each([
    "/models/pfp.vrm",
    "/models/regulars/haze.vrm",
    "/models/MALE_GUARDIANv10.vrm",
])(
    "%s transfers support from back to front during the opening steps",
    async (path) => {
        const model = await createAvatar(path);
        try {
            await model.prepareTravel();
            model.sampleTravelPose({ name: "IDLE", time: 0.6 });
            const raw = model.vrm.humanoid as typeof model.vrm.humanoid & {
                getRawBoneNode(name: string): Object3D;
            };
            const at = (name: string) =>
                raw.getRawBoneNode(name).getWorldPosition(new Vector3());
            const play = bindProfileTravel(model);
            const sample = (time: number) => {
                play(TRAVEL_ISOLATE_MS + time);
                return [at("leftFoot"), at("rightFoot")];
            };
            const step = TRAVEL_POSE_BLEND_MS;
            const [front, rear] = sample(0);
            const first = sample(step / 2);
            expect(first[0].y - front.y).toBeGreaterThan(0.035);
            expect(first[1].distanceTo(rear)).toBeLessThan(0.005);
            const transfer = sample(step);
            expect(transfer[1].distanceTo(rear)).toBeLessThan(0.005);
            const second = sample(1.5 * step);
            expect(second[1].y - rear.y).toBeGreaterThan(0.035);
            expect(second[0].distanceTo(transfer[0])).toBeLessThan(0.005);
            const landed = sample(2 * step);
            expect(landed[0].distanceTo(transfer[0])).toBeLessThan(0.005);
            expect(landed[1].z - landed[0].z).toBeGreaterThan(0.5);
        } finally {
            model.dispose();
        }
    }
);

beforeAll(() => {
    Object.assign(globalThis, {
        window: {
            location: { href: "https://test.invalid/", search: "" },
            setTimeout,
            clearTimeout,
        },
        fetch: async (path: string) => ({
            ok: true,
            arrayBuffer: async () =>
                Uint8Array.from(
                    readFileSync(join(__dirname, "../../../public", path))
                ).buffer,
        }),
    });
});
afterAll(() => {
    Object.assign(globalThis, saved);
});

test.each([
    ["/models/pfp.vrm", "0"],
    ["/models/regulars/haze.vrm", "0"],
    ["/models/MALE_GUARDIANv10.vrm", "1"],
])(
    "%s settles the hands and shows both bent knees from a party seat",
    async (path, version) => {
        const model = await createAvatar(path);
        try {
            expect(model.sourceUrl).toBe(path);
            const { vrm } = model;
            expect(vrm.meta.metaVersion).toBe(version);
            await model.prepareTravel();
            const humanoid = vrm.humanoid as typeof vrm.humanoid & {
                getRawBoneNode(name: string): Object3D;
            };
            const raw = (name: string) => humanoid.getRawBoneNode(name);
            const normalized = (name: string) =>
                humanoid.getNormalizedBoneNode(name);
            const at = (name: string) =>
                raw(name).getWorldPosition(new Vector3());
            const pose = humanoid.getNormalizedPose();
            humanoid.resetNormalizedPose();
            vrm.update(0);
            const height = at("hips").y;
            const reach =
                at("leftUpperLeg").distanceTo(at("leftLowerLeg")) +
                at("leftLowerLeg").distanceTo(at("leftFoot"));
            humanoid.setNormalizedPose(pose);
            vrm.update(0);

            model.sampleTravelPose({ name: "IDLE", time: 0 });
            const elbow = normalized("rightLowerArm").quaternion.clone();
            const idle = normalized("hips").position.clone();
            model.sampleTravelPose({ name: "TRAVEL_ATTACK", time: 1.5 });
            const before = normalized("hips").position.clone();
            const travel = bindProfileTravel(model);
            expect(normalized("hips").position.distanceTo(before)).toBeLessThan(
                0.00001
            );

            // The same pre-clap swing and full stride run for normalized
            // visitors. On the deep landing the shoulders keep moving.
            travel(1110, 0, 1);
            const winding = at("hips").y;
            travel(1998, 0, 1);
            expect(at("hips").y - winding).toBeGreaterThan(0.3 * reach);
            // In the sports shot the held sample is frozen while the same
            // normalized rig performs the authored rise over the live game.
            for (const delay of [310, 570, 1190]) {
                const held = GAME_CROUCH_MS + delay;
                travel(GAME_CROUCH_MS - 20, 0, 1);
                travel(GAME_CROUCH_MS, 0, 1);
                travel(held, 0, 1);
                const bones = [
                    "hips",
                    "head",
                    "leftHand",
                    "rightHand",
                    "leftFoot",
                    "rightFoot",
                ];
                let prev = bones.map(at);
                const start = prev[0].y,
                    stance = prev[4].clone(),
                    ground = Math.min(prev[4].y, prev[5].y);
                let peak = start;
                for (let up = 10; up <= 700; up += 10) {
                    travel(held, -up, 1);
                    const current = bones.map(at);
                    const [hip, head, , , front, rear] = current;
                    current.forEach((pt, j) =>
                        expect(pt.distanceTo(prev[j])).toBeLessThan(
                            up === 10 ? 0.002 : 0.05
                        )
                    );
                    expect(
                        Math.abs(Math.min(front.y, rear.y) - ground)
                    ).toBeLessThan(0.008);
                    expect(head.y - hip.y).toBeGreaterThan(0.42 * reach);
                    expect(peak - hip.y).toBeLessThan(0.006);
                    peak = Math.max(peak, hip.y);
                    if (up <= 350)
                        expect(front.distanceTo(stance)).toBeLessThan(0.003);
                    if (up === 350) {
                        expect(hip.y - start).toBeGreaterThan(0.18);
                        expect(Math.abs(front.z - rear.z)).toBeGreaterThan(0.3);
                    }
                    prev = current;
                }
                expect(prev[0].y - start).toBeGreaterThan(0.37);
                // Compare in raw bone space, relative to the hips, using
                // the same normalized keys the game binds to each VRM.
                const saved = humanoid.getNormalizedPose();
                for (const [name, [x, y, z, w]] of Object.entries(gameReady)) {
                    const sign = version === "0" ? -1 : 1;
                    normalized(name)
                        ?.quaternion.set(sign * x, y, sign * z, w)
                        .normalize();
                }
                vrm.update(0);
                const origin = at("hips");
                bones.forEach((name, i) =>
                    expect(
                        at(name)
                            .sub(origin)
                            .distanceTo(prev[i].clone().sub(prev[0]))
                    ).toBeLessThan(0.0001)
                );
                humanoid.setNormalizedPose(saved);
                vrm.update(0);
            }
            let last: Vector3[] = [];
            let marks: Vector3[],
                lowest = Infinity,
                high = -Infinity;
            for (
                let ms = GAME_CROUCH_MS - ALIGN_MS;
                ms <= GAME_CROUCH_MS + 1520;
                ms += 10
            ) {
                travel(ms, 0, 1);
                const hands = [at("leftHand"), at("rightHand")];
                for (let i = 0; i < last.length; i++)
                    expect(hands[i].distanceTo(last[i])).toBeLessThan(0.1);
                last = hands;
                if (ms < GAME_CROUCH_MS) continue;
                const feet = [at("leftFoot"), at("rightFoot")];
                marks ??= feet;
                feet.forEach((foot, i) =>
                    expect(foot.distanceTo(marks[i])).toBeLessThan(
                        0.003 * reach
                    )
                );
                lowest = Math.min(lowest, hands[1].y);
                high = Math.max(high, hands[1].y);
                expect(hands[1].y - hands[0].y).toBeGreaterThan(0.15 * reach);
                expect(at("head").y - at("hips").y).toBeGreaterThan(
                    0.42 * reach
                );
            }
            expect(high - lowest).toBeGreaterThan(0.05 * reach);
            for (let i = 1; i <= 32; i++) {
                travel(
                    GAME_CROUCH_MS + 1520 + i * 12,
                    (ALIGN_MS * i) / 32,
                    1 - i / 32
                );
                const hands = [at("leftHand"), at("rightHand")];
                hands.forEach((point, i) =>
                    expect(point.distanceTo(last[i])).toBeLessThan(0.09)
                );
                expect(at("head").y - at("hips").y).toBeGreaterThan(
                    0.42 * reach
                );
                last = hands;
            }
            expect(height - at("hips").y).toBeCloseTo(0.42 * reach, 3);
            for (const side of ["left", "right"])
                expect(at(side + "Hand").y).toBeLessThan(
                    at(side + "UpperArm").y - 0.2
                );
            // The visible skeleton keeps the pose. The mixer gets the exact idle
            // inputs back, so another sample cannot compound the bend.
            expect(normalized("hips").position.distanceTo(idle)).toBeLessThan(
                0.00001
            );
            expect(
                normalized("rightLowerArm").quaternion.angleTo(elbow)
            ).toBeLessThan(0.001);
            const hand = at("rightHand");
            travel(GAME_CROUCH_MS, ALIGN_MS);
            expect(at("rightHand").distanceTo(hand)).toBeLessThan(0.00001);
            travel(GAME_CROUCH_MS + 1000, ALIGN_MS);
            expect(at("rightHand").distanceTo(hand)).toBeLessThan(0.00001);

            // Companions still on the stage rise at the kit's 700 ms cadence.
            let lastY = at("hips").y;
            for (let t = 0; t <= 700; t += 10) {
                travel(GAME_CROUCH_MS + 2000 + t, ALIGN_MS + t, 0);
                const y = at("hips").y;
                expect(lastY - y).toBeLessThan(0.002);
                lastY = y;
            }
            expect(lastY).toBeGreaterThan(height - 0.08 * reach);

            // A bent leg can project as a straight line when the lens looks
            // along the thigh. Check both knees on the actual visible rig.
            const view = entryView(16 / 9, 1);
            const camera = new PerspectiveCamera(view.fov, 16 / 9, 0.04, 80);
            const lead: GameFigure = {
                model: model.root,
                camera: new PerspectiveCamera(21, 0.58, 0.1, 30),
                height: model.height,
                scene: new Scene(),
                render: jest.fn(),
                resize: jest.fn(),
                idle: jest.fn(),
                prepare: async () => travel,
            };
            lead.camera.position.set(0, 1.19, 6.15);
            lead.camera.lookAt(0, 1.04, 0);
            const screen = (bone: string) => {
                const point = at(bone).project(camera);
                return point.set(point.x * camera.aspect, point.y, 0);
            };
            const bend = (side: string) => {
                const knee = screen(side + "LowerLeg");
                const thigh = knee.clone().sub(screen(side + "UpperLeg"));
                const shin = screen(side + "Foot").sub(knee);
                return thigh.angleTo(shin);
            };
            for (const seat of [0, 1]) {
                model.root.position.set(
                    -PAIR_GAP * model.height * seat,
                    0,
                    PAIR_Z * model.height * seat
                );
                model.root.rotation.y = view.avatarRotation + seat * 0.14;
                for (const k of [0, 1]) {
                    frameStage(
                        camera,
                        lead,
                        { x: 0.7, y: 0.5, height: 0.5 },
                        16 / 9,
                        1,
                        1,
                        k
                    );
                    camera.updateMatrixWorld();
                    travel(GAME_CROUCH_MS, k * ALIGN_MS, 1 - k);
                    for (const side of ["left", "right"]) {
                        // The left knee leads the asymmetric lunge. The kit's
                        // straighter arm pose still keeps the knees legible.
                        expect(bend(side)).toBeGreaterThan(k ? 0.5 : 0.6);
                        const wrist = screen(side + "Hand").y;
                        expect(wrist).toBeGreaterThan(
                            screen(side + "LowerLeg").y
                        );
                        expect(wrist).toBeLessThan(
                            screen(side + "UpperArm").y + 0.01
                        );
                    }
                }
            }
        } finally {
            model.dispose();
        }
    }
);

test("an unprepared profile bends once on the cast clock even if clips arrive mid-shot", async () => {
    const model = await createAvatar("/models/regulars/haze.vrm");
    try {
        // A real cold trip can begin before the optional clip pack resolves.
        const raw = model.vrm.humanoid as typeof model.vrm.humanoid & {
            getRawBoneNode(name: string): Object3D;
        };
        const hip = () =>
            raw.getRawBoneNode("hips").getWorldPosition(new Vector3()).y;
        const draw = bindProfileTravel(model);
        draw(750, 0, 1);
        const standing = hip();
        await model.prepareTravel();
        draw(GAME_CROUCH_MS - ALIGN_MS, 0, 1);
        expect(Math.abs(hip() - standing)).toBeLessThan(0.04);
        draw(GAME_CROUCH_MS - ALIGN_MS / 2, 0, 1);
        const middle = hip();
        draw(GAME_CROUCH_MS, 0, 1);
        const low = hip();
        expect(standing - middle).toBeGreaterThan(0.11);
        expect(middle - low).toBeGreaterThan(0.11);
        draw(GAME_CROUCH_MS + 550, 0, 1);
        expect(hip()).toBeCloseTo(low, 5);
        draw(GAME_CROUCH_MS + 1000, ALIGN_MS, 0);
        expect(hip()).toBeCloseTo(low, 5);
        draw(GAME_CROUCH_MS + 1700, ALIGN_MS + 700, 0);
        expect(Math.abs(hip() - standing)).toBeLessThan(0.04);
        draw(GAME_CROUCH_MS, 0, 1);
        draw(GAME_CROUCH_MS, -350, 1);
        expect(hip()).toBeGreaterThan(low + 0.1);
        expect(hip()).toBeLessThan(standing - 0.1);
        draw(GAME_CROUCH_MS, -700, 1);
        expect(Math.abs(hip() - standing)).toBeLessThan(0.04);
    } finally {
        model.dispose();
    }
});
