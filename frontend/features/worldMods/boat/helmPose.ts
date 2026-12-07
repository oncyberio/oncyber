import {
    AnimationClip,
    AnimationMixer,
    Box3,
    Quaternion,
    QuaternionKeyframeTrack,
    Vector3,
    type KeyframeTrack,
    type Object3D,
} from "three";

/**
 * An avatar at a steering wheel: three held poses (wheel straight, turned
 * to port, turned to starboard) made for each avatar from its own idle
 * pose and arm lengths, so the hands land on the same wheel whatever the
 * avatar's build. The avatar system bakes them with its other clips; a
 * vehicle blends between them as the wheel turns.
 *
 * Everything is measured in avatar heights, from the point on the ground
 * between the avatar's feet, so a vehicle can put its wheel where the
 * hands will be (wheelPlacement).
 */
export const HELM_CLIPS = {
    centre: "HELM",
    left: "HELM_LEFT",
    right: "HELM_RIGHT",
} as const;

export const HELM_WHEEL = {
    /** The hub, ahead of the feet and above the ground. */
    forward: 0.215,
    up: 0.6,
    radius: 0.105,
    /** How far the wheel leans back from upright (radians). */
    tilt: (25 * Math.PI) / 180,
    /** Where the hands hold the rim, either side of the top (radians). */
    grip: (62 * Math.PI) / 180,
    /** How far the wheel is turned in the left and right poses (radians). */
    turn: (50 * Math.PI) / 180,
};

/**
 * Where a vehicle puts its wheel for an avatar of this height standing at
 * the origin and facing +x (y up, +z to the avatar's right): the hub, and
 * the wheel's axis pointing at the driver.
 */
export function wheelPlacement(height: number) {
    const { forward, up, radius, tilt } = HELM_WHEEL;
    return {
        hub: [forward * height, up * height, 0] as [number, number, number],
        axis: [-Math.cos(tilt), Math.sin(tilt), 0] as [number, number, number],
        radius: radius * height,
        tilt,
    };
}

/**
 * Where a wrist goes, in the same axes as wheelPlacement: `side` is -1 for
 * the left hand and 1 for the right; `turn` is how far the wheel is turned
 * to port (radians), which carries its top to the driver's left. A wrist
 * sits a little off the rim, on the driver's side.
 */
export function wristPoint(
    height: number,
    side: -1 | 1,
    turn: number
): [number, number, number] {
    const { hub, axis, radius, tilt } = wheelPlacement(height);
    const angle = side * HELM_WHEEL.grip - turn;
    const up = Math.cos(angle) * radius;
    const off = 0.028 * height;
    return [
        hub[0] + Math.sin(tilt) * up + axis[0] * off,
        hub[1] + Math.cos(tilt) * up + axis[1] * off,
        hub[2] + Math.sin(angle) * radius,
    ];
}

const UP = new Vector3(0, 1, 0);
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const reach = new Vector3();
const bend = new Vector3();
const from = new Vector3();
const to = new Vector3();
const swing = new Quaternion();
const worldQ = new Quaternion();
const parentQ = new Quaternion();

/** Turns a bone so the direction to `tip` becomes the direction to `goal`. */
function aim(bone: Object3D, tip: Vector3, goal: Vector3) {
    bone.getWorldPosition(a);
    from.copy(tip).sub(a).normalize();
    to.copy(goal).sub(a).normalize();
    swing.setFromUnitVectors(from, to);
    bone.getWorldQuaternion(worldQ).premultiply(swing);
    if (bone.parent) {
        bone.parent.getWorldQuaternion(parentQ).invert();
        worldQ.premultiply(parentQ);
    }
    bone.quaternion.copy(worldQ);
    bone.updateWorldMatrix(false, true);
}

/**
 * Bends a two-bone limb (shoulder, elbow, wrist) so the wrist reaches
 * `target`, with the elbow on the `pole` side. A target out of reach
 * leaves the limb straight towards it. Only the two bones' rotations
 * change.
 */
export function solveTwoBone(
    upper: Object3D,
    lower: Object3D,
    end: Object3D,
    target: Vector3,
    pole: Vector3
) {
    upper.updateWorldMatrix(true, true);
    upper.getWorldPosition(a);
    lower.getWorldPosition(b);
    end.getWorldPosition(c);
    const first = a.distanceTo(b);
    const second = b.distanceTo(c);
    reach.copy(target).sub(a);
    const span = Math.min(
        Math.max(reach.length(), Math.abs(first - second) + 1e-4),
        (first + second) * 0.999
    );
    reach.normalize();
    // the elbow: on the circle both bones allow, towards the pole
    const along = (first * first + span * span - second * second) / (2 * span);
    const out = Math.sqrt(Math.max(0, first * first - along * along));
    bend.copy(pole).addScaledVector(reach, -pole.dot(reach));
    if (bend.lengthSq() < 1e-8) bend.set(0, -1, 0);
    bend.normalize();
    const elbow = new Vector3()
        .copy(a)
        .addScaledVector(reach, along)
        .addScaledVector(bend, out);
    const wrist = new Vector3().copy(a).addScaledVector(reach, span);
    aim(upper, b.clone(), elbow);
    lower.getWorldPosition(b);
    end.getWorldPosition(c);
    aim(lower, c.clone(), wrist);
}

/**
 * Where the avatar's soles are and how tall it stands: its meshes' bounds,
 * as the avatar system measures height, or failing that its head bone.
 */
function standing(
    root: Object3D,
    bone: (name: string) => Object3D | null | undefined
): { ground: number; height: number } | null {
    try {
        const bounds = new Box3().setFromObject(root);
        const height = bounds.max.y - bounds.min.y;
        if (Number.isFinite(height) && height > 0)
            return { ground: bounds.min.y, height };
    } catch {
        // a mesh that cannot be measured: go by the skeleton
    }
    const head = bone("head");
    if (!head) return null;
    const ground = root.getWorldPosition(new Vector3()).y;
    // the head bone sits at the base of the skull
    const height = (head.getWorldPosition(new Vector3()).y - ground) * 1.12;
    return height > 0 ? { ground, height } : null;
}

const ARMS = [
    ["leftUpperArm", "leftLowerArm", "leftHand"],
    ["rightUpperArm", "rightLowerArm", "rightHand"],
] as const;

/**
 * The three helm poses for one avatar. `idle` is its standing clip, `bone`
 * finds its humanoid bones by name and `root` is the object the clips
 * animate. The rest of the body holds the idle clip's first frame. Returns
 * no clips for a rig without both arms.
 */
export function authorHelmClips(
    idle: AnimationClip,
    bone: (name: string) => Object3D | null | undefined,
    root: Object3D
): AnimationClip[] {
    const hips = bone("hips");
    const arms = ARMS.map((names) => names.map((name) => bone(name)));
    if (!hips || arms.some((arm) => arm.some((part) => !part))) return [];

    // pose the rig as the idle clip starts; the mixer puts it back after
    const mixer = new AnimationMixer(root);
    mixer.clipAction(idle).play();
    mixer.setTime(0);
    try {
        root.updateWorldMatrix(true, true);
        const stature = standing(root, bone);
        if (!stature) return [];
        const { ground, height } = stature;

        // the avatar's own axes, from where its arms hang
        const left = arms[0][0]!.getWorldPosition(new Vector3());
        const right = arms[1][0]!.getWorldPosition(new Vector3());
        const toRight = right.sub(left).setY(0).normalize();
        const forward = new Vector3().crossVectors(UP, toRight).normalize();
        const feet = hips.getWorldPosition(new Vector3()).setY(ground);

        const wheel = HELM_WHEEL;
        // from the driver's own axes (wristPoint) to the rig's
        const rim = (side: -1 | 1, turn: number) => {
            const [x, y, z] = wristPoint(height, side, turn);
            return feet
                .clone()
                .addScaledVector(forward, x)
                .addScaledVector(UP, y)
                .addScaledVector(toRight, z);
        };

        const rest = arms.map((arm) =>
            arm.map((part) => part!.quaternion.clone())
        );
        const pose = (turn: number) => {
            const held = new Map<string, Quaternion>();
            arms.forEach((arm, side) => {
                const [upper, lower, hand] = arm as Object3D[];
                arm.forEach((part, i) => part!.quaternion.copy(rest[side][i]));
                const sign = side === 0 ? -1 : 1;
                const target = rim(sign, turn);
                const pole = new Vector3()
                    .copy(UP)
                    .multiplyScalar(-1)
                    .addScaledVector(toRight, sign * 0.55)
                    .addScaledVector(forward, -0.15);
                solveTwoBone(upper, lower, hand, target, pole);
                held.set(upper.name, upper.quaternion.clone());
                held.set(lower.name, lower.quaternion.clone());
            });
            arms.forEach((arm, side) =>
                arm.forEach((part, i) => part!.quaternion.copy(rest[side][i]))
            );
            return held;
        };

        const duration = 0.2;
        const clip = (name: string, turn: number) => {
            const held = pose(turn);
            const tracks: KeyframeTrack[] = [];
            for (const track of idle.tracks) {
                const size = track.getValueSize();
                const [node, property] = track.name.split(/\.(?=[^.]+$)/);
                const own =
                    property === "quaternion" ? held.get(node) : undefined;
                const value = own
                    ? own.toArray()
                    : Array.from(track.values.slice(0, size));
                held.delete(own ? node : "");
                tracks.push(
                    new (track.constructor as any)(
                        track.name,
                        [0, duration],
                        [...value, ...value]
                    )
                );
            }
            // arm bones the idle clip does not animate
            for (const [node, value] of held)
                tracks.push(
                    new QuaternionKeyframeTrack(
                        `${node}.quaternion`,
                        [0, duration],
                        [...value.toArray(), ...value.toArray()]
                    )
                );
            const made = new AnimationClip(name, duration, tracks);
            (made as any).loop = true;
            return made;
        };
        return [
            clip(HELM_CLIPS.centre, 0),
            clip(HELM_CLIPS.left, wheel.turn),
            clip(HELM_CLIPS.right, -wheel.turn),
        ];
    } finally {
        mixer.stopAllAction();
        mixer.uncacheRoot(root);
    }
}
