import { Euler, type Object3D, Quaternion, type Vector3 } from "three";
import { sampleTravelDeparture } from "@features/lobby/travelAnimationSequence";
import {
    TRAVEL_ANIMATION_PLAY_MS,
    TRAVEL_ANIMATION_SPEED,
} from "@features/lobby/travelAnimationPack";
import {
    TRAVEL_CLAP_MS,
    TRAVEL_ISOLATE_MS,
    TRAVEL_DEPARTURE_MS,
} from "@features/lobby/worldTravelTiming";
import { crouchPose } from "../../../../games/kits/avatar/src/arrival";

export const GAME_CROUCH_MS = TRAVEL_DEPARTURE_MS;

// Enter at the bottom of the arm swing. Blend in as the hands rise from
// waist level, giving the shoulders time to open before the clap. On the
// Home clock the 570 ms blend takes ~350 ms of screen time.
const sweep = 37 / 30;
export const SWEEP_BLEND_MS = 570;
const clap = (TRAVEL_CLAP_MS * TRAVEL_ANIMATION_SPEED.TRAVEL_ATTACK) / 1000;
export function sampleGameDeparture(elapsed: number) {
    const pose = sampleTravelDeparture(elapsed);
    if (pose.name === "TRAVEL_ATTACK" && pose.time < clap) {
        pose.time = sweep + (clap - sweep) * (pose.time / clap);
        const t = (elapsed - TRAVEL_ISOLATE_MS) / SWEEP_BLEND_MS;
        if (t < 1) {
            pose.previous = { name: "IDLE_CC0", time: elapsed / 1000 };
            pose.blend = t * t * (3 - 2 * t);
        }
    }
    return pose;
}

// The descent itself is the entire alignment window.
export const ALIGN_MS = TRAVEL_ANIMATION_PLAY_MS.TRAVEL_CROUCH_DOWN;

export function gameCrouchWeight(elapsed: number) {
    const progress = Math.max(0, Math.min(1, elapsed / ALIGN_MS));
    // Take the knees early, through the small upward set at the start
    // of the authored crouch. Ease off as the shoes reach their marks.
    const t = 1 - (1 - progress) ** 1.65;
    return t * t * (3 - 2 * t);
}

// Only the joints left free by the SDK crouch. Bake the first IDLE_CC0
// keys so a cold Home can match the game's stance without fetching its
// locomotion pack. Checked against kits/avatar/motion in the rig tests.
export const gameIdle = {
    hips: [-0.04627, -0.11588, -0.0054, 0.99217],
    chest: [0.09259, 0.00012, 0.00024, 0.9957],
    upperChest: [0.09259, 0.00034, 0.00024, 0.9957],
    neck: [-0.09259, -0.00021, -0.00027, 0.9957],
    leftShoulder: [-0.01584, -0.05475, -0.01559, 0.99825],
    rightShoulder: [-0.01569, -0.04935, 0.0159, 0.99853],
    leftHand: [0.00659, -0.11457, -0.0256, 0.99306],
    rightHand: [-0.00253, 0.12525, 0.0448, 0.99111],
};

// Match the SDK's avatar rig at full crouch. Every rig is in model units.
// VRM 0 faces -Z and VRM 1 faces +Z.
export function bindGameCrouch(
    bone: (name: string) => Object3D | null,
    rest: Vector3,
    vrm0: boolean
) {
    const pose = crouchPose(
        1,
        bone("leftLowerLeg")?.position.length() ?? 0,
        bone("leftFoot")?.position.length() ?? 0
    );
    const fixed = new Map<Object3D, Quaternion>();
    function target(name: string, q: Quaternion) {
        if (vrm0) q.set(-q.x, q.y, -q.z, q.w);
        fixed.set(bone(name), q);
    }
    for (const [name, key] of Object.entries(gameIdle))
        target(name, new Quaternion().fromArray(key).normalize());
    function rotate(name: string, x: number, y = 0, z = 0) {
        target(name, new Quaternion().setFromEuler(new Euler(x, y, z, "YZX")));
    }
    for (const side of ["left", "right"]) {
        const sign = side === "left" ? 1 : -1;
        rotate(side + "UpperLeg", pose.upperLeg);
        rotate(side + "LowerLeg", pose.lowerLeg);
        rotate(side + "Foot", pose.foot);
        rotate(
            side + "UpperArm",
            0,
            -sign * pose.armForward,
            sign * pose.armDown
        );
        rotate(side + "LowerArm", 0, -sign * pose.elbow);
    }
    rotate("spine", pose.spine);
    rotate("head", pose.head);
    // Hold a balanced athletic stance for the group shot. Bring the
    // forearms forward for balance and open the knees without changing
    // hip height. Release the arms into the exact SDK pose as the camera
    // returns to the visitor, without ever standing up between renderers.
    const guard = new Map<Object3D, Quaternion>();
    const brace = (name: string, x: number, y = 0, z = 0) => {
        const q = new Quaternion().setFromEuler(new Euler(x, y, z, "YZX"));
        if (vrm0) q.set(-q.x, q.y, -q.z, q.w);
        guard.set(bone(name), q);
    };
    for (const side of ["left", "right"]) {
        const sign = side === "left" ? 1 : -1;
        brace(side + "UpperArm", -1.1, -sign * 1.08, -sign * 0.27);
        brace(side + "LowerArm", 0, -sign * 1.18);
        brace(side + "UpperLeg", pose.upperLeg, sign * 0.22);
    }
    brace("spine", pose.spine + 0.27);
    brace("head", pose.head - 0.21);
    const aim = new Quaternion();
    const hips = bone("hips");
    const before = rest.clone();
    const at = rest.clone();
    at.y -= pose.drop;
    const joints: {
        joint: Quaternion;
        goal: Quaternion;
        guard?: Quaternion;
        original: Quaternion;
        idle: boolean;
    }[] = [];
    hips.traverse((node) => {
        const goal = fixed.get(node);
        joints.push({
            joint: node.quaternion,
            guard: guard.get(node),
            original: node.quaternion.clone(),
            goal: goal ?? node.quaternion.clone(),
            idle: !goal,
        });
    });
    return {
        rememberIdle() {
            for (const { joint, goal, idle } of joints)
                if (idle) goal.copy(joint);
        },
        apply(weight: number, commit?: () => void, group = 0) {
            if (commit) before.copy(hips.position);
            for (const { joint, goal, original, idle, guard } of joints) {
                if (commit) original.copy(joint);
                if (!idle || weight < 1)
                    joint.slerp(
                        guard && group
                            ? aim.copy(goal).slerp(guard, group)
                            : goal,
                        weight
                    );
            }
            hips.position.lerp(at, weight);
            if (!commit) return;
            // A normalized VRM rig feeds a second, visible skeleton. Restore
            // the mixer's exact inputs after transferring the pose.
            try {
                commit();
            } finally {
                hips.position.copy(before);
                for (const { joint, original } of joints) joint.copy(original);
            }
        },
    };
}
