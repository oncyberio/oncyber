import { Euler, type Object3D, Quaternion, type Vector3 } from "three";
import { TRAVEL_POSE_BLEND_MS } from "@features/lobby/travelAnimationSequence";
import { TRAVEL_DEPARTURE_MS } from "@features/lobby/worldTravelTiming";
import { crouchPose } from "../../../../games/kits/avatar/src/arrival";

export const GAME_CROUCH_MS = TRAVEL_DEPARTURE_MS + TRAVEL_POSE_BLEND_MS;
export const ALIGN_MS = 320;

export function gameCrouchWeight(elapsed: number) {
    const t = Math.max(0, Math.min(1, elapsed / ALIGN_MS));
    return t * t * (3 - 2 * t);
}

// Match the SDK's avatar rig at full crouch. Every rig is in model units.
// VRM 0 faces -Z and VRM 1 faces +Z. Idle motion continues under the pose.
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
    function rotate(name: string, x: number, y = 0, z = 0) {
        const q = new Quaternion().setFromEuler(new Euler(x, y, z, "YZX"));
        if (vrm0) q.set(-q.x, q.y, -q.z, q.w);
        fixed.set(bone(name), q);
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
    const hips = bone("hips");
    const before = rest.clone();
    const at = rest.clone();
    at.y -= pose.drop;
    const joints: {
        joint: Quaternion;
        goal: Quaternion;
        original: Quaternion;
        idle: boolean;
    }[] = [];
    hips.traverse((node) => {
        const goal = fixed.get(node);
        joints.push({
            joint: node.quaternion,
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
        apply(weight: number, commit?: () => void) {
            if (commit) before.copy(hips.position);
            for (const { joint, goal, original, idle } of joints) {
                if (commit) original.copy(joint);
                if (!idle || weight < 1) joint.slerp(goal, weight);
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
