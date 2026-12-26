/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { MeshBasicMaterial } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { decodeCC0LocomotionPack } from "@features/lobby/cc0LocomotionPack";
import {
    loadTravelAnimationPack,
    TRAVEL_PACK_URL,
} from "@features/lobby/travelAnimationPack";
import type { LobbyAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { ALIGN_MS, GAME_CROUCH_MS } from "./gameCrouch";
import { makeIdle } from "./idle";
import { bindProfileTravel } from "./profileTravel";
import { prepareRegularTravel } from "./regularTravel";

jest.mock("@features/lobby/webgpu/avatarAdapter", () => ({
    isVrm0: () => true,
}));
jest.mock("@features/lobby/travelAnimationPack", () => ({
    ...jest.requireActual("@features/lobby/travelAnimationPack"),
    loadTravelAnimationPack: jest.fn(),
}));

const bytes = (path: string) =>
    Uint8Array.from(readFileSync(join(__dirname, "../../../public", path)))
        .buffer;
async function rig() {
    const loader = new GLTFLoader().register(() => ({
        name: "untextured",
        loadMaterial: async () => new MeshBasicMaterial(),
    }));
    return (
        await loader.parseAsync(bytes("console-home/avatars/orange.glb"), "")
    ).scene;
}

test("an already started Regular ignores late clips and lands in the same pose", async () => {
    const model = await rig();
    const hips = model.getObjectByName("hips");
    const knee = model.getObjectByName("leftLowerLeg");
    const idle = makeIdle(model);
    let release: () => void;
    const packed = new Promise<void>((resolve) => {
        release = resolve;
    }).then(() => decodeCC0LocomotionPack(bytes(TRAVEL_PACK_URL)));
    jest.mocked(loadTravelAnimationPack).mockReturnValue(packed);
    const sample = await prepareRegularTravel(model, { waitForPack: false });
    idle(0.7, 0);
    sample(700);
    release();
    await packed;
    idle(1.5, 0);
    const standing = hips.position.clone();
    sample(1500);
    expect(hips.position.distanceTo(standing)).toBe(0);
    const draw = (amount: number) => {
        idle(2, 0);
        sample(GAME_CROUCH_MS - ALIGN_MS * (1 - amount), ALIGN_MS * amount);
        return hips.position.y;
    };
    const early = draw(0.25);
    const held = draw(1);
    expect(early).toBeLessThan(standing.y);
    expect(early).toBeGreaterThan(held);
    const bent = knee.quaternion.clone();
    const next = await prepareRegularTravel(model);
    idle(1.5, 0);
    next(1500);
    expect(hips.position.distanceTo(standing)).toBeGreaterThan(0.01);
    idle(2, 0);
    next(GAME_CROUCH_MS, ALIGN_MS);
    expect(hips.position.y).toBeCloseTo(held, 6);
    expect(knee.quaternion.angleTo(bent)).toBeLessThan(0.001);
});

test("a profile with missing actions bends on its own rig and restores the mixer", async () => {
    const model = await rig();
    const hips = model.getObjectByName("hips");
    const idle = makeIdle(model);
    let loaded = false;
    const commit = jest.fn(() => hips.position.y);
    const sampleTravelPose = jest.fn(({ name }) => {
        if (name !== "IDLE") return loaded;
        idle(0, 0);
        return true;
    });
    const sample = bindProfileTravel({
        vrm: {
            humanoid: {
                getNormalizedBoneNode: (name: string) =>
                    model.getObjectByName(name),
                getNormalizedPose: jest.fn(),
                resetNormalizedPose: jest.fn(),
                setNormalizedPose: jest.fn(),
            },
            update: commit,
        },
        sampleTravelPose,
    } as unknown as LobbyAvatar);
    sample(700);
    loaded = true;
    sample(1500);
    const standing = hips.position.y;
    sample(GAME_CROUCH_MS - ALIGN_MS * 0.75, ALIGN_MS * 0.25);
    sample(GAME_CROUCH_MS, ALIGN_MS);
    expect(
        sampleTravelPose.mock.calls
            .slice(1)
            .every(([pose]) => pose.name === "IDLE")
    ).toBe(true);
    const [early, held] = commit.mock.results;
    expect(early.value).toBeLessThan(standing);
    expect(early.value).toBeGreaterThan(held.value);
    expect(hips.position.y).toBe(standing);
});
