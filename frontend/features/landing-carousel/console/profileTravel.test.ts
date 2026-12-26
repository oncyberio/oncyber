/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { type Object3D, Vector3 } from "three";
import { createAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { ALIGN_MS, GAME_CROUCH_MS } from "./gameCrouch";
import { stageTime } from "./travelStage";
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
    "%s settles both hands into the game pose on its visible bones",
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
        } finally {
            model.dispose();
        }
    }
);
