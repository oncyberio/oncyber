/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { type Object3D, PerspectiveCamera, Vector3 } from "three";
import { createAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { ALIGN_MS, GAME_CROUCH_MS } from "./gameCrouch";
import { entryView, stageTime } from "./travelStage";
import { companionYaw } from "./partyTravel";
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

            let last: Vector3[] = [];
            for (let ms = 1780; ms <= 2500; ms += 10) {
                const step = stageTime(ms);
                travel(step.time, step.alignmentMs);
                const hands = [at("leftHand"), at("rightHand")];
                for (let i = 0; i < last.length; i++)
                    expect(hands[i].distanceTo(last[i])).toBeLessThan(0.1);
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

            // A bent leg can project as a straight line when the lens looks
            // along the thigh. Check both knees on the actual visible rig.
            const view = entryView();
            const camera = new PerspectiveCamera(view.fov, 16 / 9, 0.04, 80);
            const { y, z } = view.cameraOffset;
            camera.position.set(0, y, z);
            camera.lookAt(0, view.cameraTargetOffset.y, 0);
            camera.updateMatrixWorld();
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
            model.root.rotation.y = view.avatarRotation;
            travel(GAME_CROUCH_MS, ALIGN_MS, 1);
            const lead = { left: bend("left"), right: bend("right") };
            for (const i of [0, 1]) {
                const distance = model.height * (0.7 + i * 0.63);
                const depth = model.height * (0.105 + i * 0.19);
                model.root.position.set(-distance, 0, -depth);
                model.root.rotation.y = companionYaw(
                    view.avatarRotation,
                    z,
                    distance,
                    depth
                );
                travel(GAME_CROUCH_MS, ALIGN_MS, 1);
                for (const side of ["left", "right"] as const) {
                    expect(bend(side)).toBeGreaterThan(lead[side] * 0.8);
                    const wrist = screen(side + "Hand").y;
                    expect(wrist).toBeLessThan(screen(side + "UpperArm").y);
                    expect(wrist).toBeGreaterThan(screen(side + "LowerLeg").y);
                }
            }
        } finally {
            model.dispose();
        }
    }
);
