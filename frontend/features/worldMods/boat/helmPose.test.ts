import {
    AnimationClip,
    AnimationMixer,
    Bone,
    BoxGeometry,
    Group,
    Mesh,
    Object3D,
    Quaternion,
    QuaternionKeyframeTrack,
    Vector3,
    VectorKeyframeTrack,
} from "three";
import {
    HELM_CLIPS,
    HELM_WHEEL,
    authorHelmClips,
    solveTwoBone,
    wheelPlacement,
    wristPoint,
} from "./helmPose";

const HEIGHT = 1.7;

/** A stick figure facing +z, arms hanging, with a body 1.7 tall. */
function rig() {
    const root = new Group();
    const body = new Mesh(new BoxGeometry(0.4, HEIGHT, 0.2));
    body.position.y = HEIGHT / 2;
    root.add(body);
    const bones: Record<string, Object3D> = {};
    const bone = (
        name: string,
        parent: Object3D,
        x: number,
        y: number,
        z = 0
    ) => {
        const made = new Bone();
        made.name = name;
        made.position.set(x, y, z);
        parent.add(made);
        bones[name] = made;
        return made;
    };
    const hips = bone("hips", root, 0, 0.95);
    const chest = bone("chest", hips, 0, 0.45);
    // facing +z, the left arm is on +x
    for (const [side, x] of [
        ["left", 0.18],
        ["right", -0.18],
    ] as const) {
        const upper = bone(`${side}UpperArm`, chest, x, 0);
        const lower = bone(`${side}LowerArm`, upper, 0, -0.27);
        bone(`${side}Hand`, lower, 0, -0.25);
    }
    const still = [0, 0, 0, 1];
    const idle = new AnimationClip("IDLE", 1, [
        new VectorKeyframeTrack(
            "hips.position",
            [0, 1],
            [0, 0.95, 0, 0, 0.97, 0]
        ),
        new QuaternionKeyframeTrack(
            "chest.quaternion",
            [0, 1],
            [...still, ...still]
        ),
        new QuaternionKeyframeTrack(
            "leftUpperArm.quaternion",
            [0, 1],
            [...still, ...still]
        ),
    ]);
    return { root, bones, idle };
}

/** A point given in the driver's axes (forward, up, right), for the rig. */
const inRig = ([forward, up, right]: [number, number, number]) =>
    new Vector3(-right, up, forward);

describe("solveTwoBone", () => {
    it("puts the wrist on a target within reach and keeps bone lengths", () => {
        const { root, bones } = rig();
        root.updateWorldMatrix(true, true);
        const target = new Vector3(0.1, 1.15, 0.36);
        solveTwoBone(
            bones.leftUpperArm,
            bones.leftLowerArm,
            bones.leftHand,
            target,
            new Vector3(0.5, -1, -0.2)
        );
        root.updateWorldMatrix(true, true);
        const shoulder = bones.leftUpperArm.getWorldPosition(new Vector3());
        const elbow = bones.leftLowerArm.getWorldPosition(new Vector3());
        const wrist = bones.leftHand.getWorldPosition(new Vector3());
        expect(wrist.distanceTo(target)).toBeLessThan(1e-3);
        expect(shoulder.distanceTo(elbow)).toBeCloseTo(0.27, 4);
        expect(elbow.distanceTo(wrist)).toBeCloseTo(0.25, 4);
        // the elbow bends towards the pole: below the straight line
        const straight = shoulder.clone().lerp(target, 0.5);
        expect(elbow.y).toBeLessThan(straight.y);
    });

    it("reaches straight for a target too far away", () => {
        const { root, bones } = rig();
        root.updateWorldMatrix(true, true);
        const target = new Vector3(0.18, 1.4, 3);
        solveTwoBone(
            bones.leftUpperArm,
            bones.leftLowerArm,
            bones.leftHand,
            target,
            new Vector3(0, -1, 0)
        );
        root.updateWorldMatrix(true, true);
        const wrist = bones.leftHand.getWorldPosition(new Vector3());
        expect(wrist.z).toBeGreaterThan(0.5);
        expect(wrist.z).toBeLessThan(0.53);
    });
});

describe("authorHelmClips", () => {
    it("makes three looping poses with the hands on the wheel", () => {
        const { root, bones, idle } = rig();
        const before = bones.leftUpperArm.quaternion.clone();
        const clips = authorHelmClips(idle, (name) => bones[name], root);
        expect(clips.map((clip) => clip.name)).toEqual([
            HELM_CLIPS.centre,
            HELM_CLIPS.left,
            HELM_CLIPS.right,
        ]);
        // the rig is left as it was found
        expect(bones.leftUpperArm.quaternion.equals(before)).toBe(true);

        const turns = [0, HELM_WHEEL.turn, -HELM_WHEEL.turn];
        clips.forEach((clip, i) => {
            expect((clip as any).loop).toBe(true);
            const mixer = new AnimationMixer(root);
            mixer.clipAction(clip).play();
            mixer.setTime(0.1);
            root.updateWorldMatrix(true, true);
            for (const [name, side] of [
                ["leftHand", -1],
                ["rightHand", 1],
            ] as const) {
                const wrist = bones[name].getWorldPosition(new Vector3());
                const wanted = inRig(wristPoint(HEIGHT, side, turns[i]));
                expect(wrist.distanceTo(wanted)).toBeLessThan(0.01);
            }
            // the rest of the body holds the idle clip's first frame
            expect(bones.hips.position.y).toBeCloseTo(0.95, 5);
            mixer.stopAllAction();
            mixer.uncacheRoot(root);
        });
    });

    it("turns the hands with the wheel: to port, the left hand drops", () => {
        const [leftStraight, rightStraight] = [-1, 1].map((side) =>
            wristPoint(HEIGHT, side as -1 | 1, 0)
        );
        const [leftPort, rightPort] = [-1, 1].map((side) =>
            wristPoint(HEIGHT, side as -1 | 1, HELM_WHEEL.turn)
        );
        expect(leftStraight[2]).toBeCloseTo(-rightStraight[2], 6);
        expect(leftPort[1]).toBeLessThan(leftStraight[1]);
        expect(rightPort[1]).toBeGreaterThan(rightStraight[1]);
        // every grip stays on the rim
        const { hub, radius } = wheelPlacement(HEIGHT);
        for (const point of [leftStraight, rightPort, leftPort]) {
            const off = Math.hypot(
                point[0] - hub[0],
                point[1] - hub[1],
                point[2] - hub[2]
            );
            expect(off).toBeGreaterThan(radius * 0.99);
            expect(off).toBeLessThan(radius + 0.03 * HEIGHT);
        }
    });

    it("goes by the head bone when the meshes cannot be measured", () => {
        const { root, bones, idle } = rig();
        root.remove(root.children.find((child) => (child as Mesh).isMesh)!);
        const head = new Bone();
        head.name = "head";
        head.position.set(0, 0.12, 0);
        bones.chest.add(head);
        bones.head = head;
        const clips = authorHelmClips(idle, (name) => bones[name], root);
        expect(clips).toHaveLength(3);
        // (0.95 + 0.45 + 0.12) * 1.12 = 1.70: the same wheel as before
        const mixer = new AnimationMixer(root);
        mixer.clipAction(clips[0]).play();
        mixer.setTime(0.1);
        root.updateWorldMatrix(true, true);
        const wrist = bones.rightHand.getWorldPosition(new Vector3());
        expect(wrist.distanceTo(inRig(wristPoint(1.7024, 1, 0)))).toBeLessThan(
            0.01
        );
    });

    it("makes nothing for a rig without arms", () => {
        const { root, bones, idle } = rig();
        expect(
            authorHelmClips(
                idle,
                (name) => (name.includes("Arm") ? null : bones[name]),
                root
            )
        ).toEqual([]);
        expect(new Quaternion().equals(bones.hips.quaternion)).toBe(true);
    });
});
