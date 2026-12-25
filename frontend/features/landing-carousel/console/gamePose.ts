import type { Object3D } from "three";
// A single airborne frame of games/kits/avatar/motion's JUMP in VRM 0
// coordinates, with the raised palm and tucked knee from the Game artwork.
import leap from "./leap.json";

// Both renderers use the same reversible takeoff. Rapid navigation can
// interrupt the motion without restarting the rig or its idle clock.
export function createLeap() {
    let phase = 0;
    return {
        weight: 0,
        step(
            deltaMs: number,
            focused: boolean,
            still: boolean,
            root: Object3D
        ) {
            const elapsed = Math.min(90, Math.max(0, deltaMs));
            phase = still
                ? 0
                : focused
                ? Math.min(1, phase + elapsed / 580)
                : Math.max(0, phase - elapsed / 400);
            this.weight = phase * phase * (3 - 2 * phase);
            // Counterbalance the reaching arm inside the narrow canvas.
            root.position.x = this.weight * (0.48 - 0.4 * this.weight);
            return this.weight;
        },
    };
}

// Resolve once against the live skeleton, leaving optional bones and
// fingers alone. No imports from either Three runtime in this shared path.
export function bindGamePose(bone: (name: string) => Object3D, vrm0 = true) {
    const joints = Object.entries(leap).flatMap(([name, values]) => {
        const joint = bone(name)?.quaternion;
        if (!joint) return [];
        const goal = joint.clone().fromArray(values).normalize();
        if (!vrm0) {
            goal.x *= -1;
            goal.z *= -1;
        }
        return [{ joint, goal, idle: joint.clone() }];
    });
    return {
        blend(weight: number) {
            for (const { joint, goal, idle } of joints) {
                idle.copy(joint);
                joint.slerp(goal, weight);
            }
        },
        restore() {
            for (const { joint, idle } of joints) joint.copy(idle);
        },
    };
}
