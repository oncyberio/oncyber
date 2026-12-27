import { Euler, type Object3D, Quaternion, Vector3 } from "three";
import {
    sampleTravelDeparture,
    TRAVEL_POSE_BLEND_MS,
} from "@features/lobby/travelAnimationSequence";
import {
    TRAVEL_ANIMATION_PLAY_MS,
    TRAVEL_ANIMATION_DURATION_MS,
    type TravelAnimationPose,
} from "@features/lobby/travelAnimationPack";
import {
    TRAVEL_DEPARTURE_MS,
    TRAVEL_ISOLATE_MS,
} from "@features/lobby/worldTravelTiming";
import {
    ARRIVAL_RISE_SECONDS,
    crouchPose,
} from "../../../../games/kits/avatar/src/arrival";

export const GAME_CROUCH_MS = TRAVEL_DEPARTURE_MS;
export const ALIGN_MS = TRAVEL_ANIMATION_PLAY_MS.TRAVEL_CROUCH_DOWN;
const landingAt = GAME_CROUCH_MS - ALIGN_MS;
const identity = new Quaternion();
function smooth(u: number) {
    const t = Math.min(1, Math.max(0, u));
    return t * t * (3 - 2 * t);
}

// Use the whole wind-up, clap, asymmetric descent and crouch idle on
// every screen. Only the explicit reveal clock blends into the kit pose.
// A cold rig without clips still bends on the original landing beat.
export const sampleGameDeparture = sampleTravelDeparture;
// Sports keep the cast on screen through the rise. Its clock is separate
// from the final breathing sample, so a slow load cannot restart the idle.
export const RISE_MS = ARRIVAL_RISE_SECONDS * 1000;
export function sampleGameRise(
    elapsedMs: number,
    up: number
): TravelAnimationPose {
    const progress = Math.min(1, up / RISE_MS);
    return {
        name: "TRAVEL_STAND_UP",
        time: (progress * TRAVEL_ANIMATION_DURATION_MS.TRAVEL_STAND_UP) / 1000,
        previous: {
            name: "TRAVEL_CROUCH_IDLE",
            time: Math.max(0, elapsedMs - GAME_CROUCH_MS) / 1000,
        },
        // Keep the unbroken stand-up clip over the planted stride. The
        // final weight shift goes straight into the game's ready pose.
        blend: smooth((progress - 0.105) / 0.27),
    };
}

export function gameCrouchWeight(alignmentMs: number, fallbackMs = 0) {
    return smooth(Math.max(alignmentMs, fallbackMs - landingAt) / ALIGN_MS);
}

// Work in the hips parent's space on both the normalized VRM and the
// Regular. The camera, turntable scale and formation never enter this solve.
// Sample three joints per leg instead of scanning the skinned shoes on every
// frame. Use the clip's own knee plane and stride, including its leading foot.
function bindLeg(
    bone: (name: string) => Object3D | null,
    side: string,
    hips: Object3D,
    rest: Vector3
) {
    const upper = bone(side + "UpperLeg");
    const lower = bone(side + "LowerLeg");
    const foot = bone(side + "Foot");
    const toes = bone(side + "Toes");
    if (
        !upper ||
        !lower ||
        !foot ||
        upper.parent !== hips ||
        lower.parent !== upper ||
        foot.parent !== lower
    )
        return;
    const a = lower.position.length(),
        b = foot.position.length();
    if (!a || !b) return;
    const reach = a + b;
    const neutral = rest
        .clone()
        .add(upper.position)
        .add(lower.position)
        .add(foot.position);
    const floor = neutral.y;
    const start = new Vector3(),
        knee = new Vector3(),
        ankle = new Vector3();
    const thigh = new Quaternion(),
        shin = new Quaternion(),
        shoe = new Quaternion();
    const q = new Quaternion(),
        v = new Vector3(),
        worldUp = new Vector3(0, 1, 0);
    const mark = new Vector3(),
        end = new Vector3(),
        axis = new Vector3();
    const pole = new Vector3(),
        joint = new Vector3(),
        from = new Vector3();
    let planted = false,
        gap = 0,
        opening = false;
    return {
        // Catch the support foot before the first attack sample replaces idle.
        anchor() {
            if (opening) return;
            this.measure(0, false, 0, 0);
            mark.copy(ankle);
            opening = true;
        },
        measure(landing: number, hold: boolean, align: number, up: number) {
            thigh.multiplyQuaternions(hips.quaternion, upper.quaternion);
            shin.multiplyQuaternions(thigh, lower.quaternion);
            shoe.multiplyQuaternions(shin, foot.quaternion);
            start
                .copy(upper.position)
                .applyQuaternion(hips.quaternion)
                .add(hips.position);
            knee.copy(lower.position).applyQuaternion(thigh).add(start);
            ankle.copy(foot.position).applyQuaternion(shin).add(knee);
            if (landing > 0) {
                // Roll back onto the whole sole as the second foot lands.
                v.copy(worldUp).applyQuaternion(shoe);
                q.setFromUnitVectors(v, worldUp).multiply(shoe);
                shoe.slerp(q, landing);
                toes?.quaternion.slerp(identity, landing);
            }
            end.copy(ankle);
            if (!hold) planted = false;
            else {
                if (!planted) mark.copy(ankle);
                planted = true;
                // A breathing torso must not drag its shoes. Release the
                // mark only as the kit draws the stride back underneath it.
                if (up && side === "right") {
                    // Place the rear foot under the hips before the front foot
                    // steps in. The clip alone ends with a wide attack stride.
                    const step = smooth((up - 0.08) / 0.46),
                        release = smooth((up - 0.78) / 0.22);
                    end.lerpVectors(mark, neutral, step).lerp(ankle, release);
                    end.y = ankle.y;
                } else {
                    const lock = 1 - smooth(up ? (up - 0.5) / 0.23 : align * 2);
                    end.x += (mark.x - end.x) * lock;
                    end.z += (mark.z - end.z) * lock;
                }
            }
            gap = ankle.y - floor;
            if (toes)
                gap += Math.min(
                    0,
                    v.copy(toes.position).applyQuaternion(shoe).y -
                        toes.position.y
                );
            return gap;
        },
        target(
            low: number,
            plant: number,
            align: number,
            up: number,
            beat: number
        ) {
            // Let the raised foot take its authored step. Near the floor both
            // soles settle. Pick up the forward foot briefly to close the stride.
            const raised = (gap - low) / reach;
            const step = raised * smooth((raised - 0.065) / 0.08) * (1 - plant);
            // The back foot regains its stance first. Bring the forward shoe
            // in only after weight is on the other side.
            const stride =
                side === "left" ? (up - 0.54) / 0.42 : (up - 0.08) / 0.46;
            const stepUp =
                stride > 0 && stride < 1
                    ? Math.sin(stride * Math.PI) ** 2 * 0.045
                    : 0;
            const gather = up
                ? stepUp
                : side === "left"
                ? 0.05 * 4 * align * (1 - align)
                : 0;
            end.y += (step + gather) * reach - gap;
            // The attack already opens the leading leg during its blend.
            // Transfer weight to that shoe before stepping the rear foot out.
            if (beat >= 0 && beat < 2.4) {
                const front = side === "left";
                const phase = Math.min(1, Math.max(0, front ? beat : beat - 1));
                const release = smooth((beat - 2) / 0.4);
                if (front && beat >= 1 && !opening) {
                    mark.copy(ankle);
                    opening = true;
                }
                if (opening) {
                    const lock = front ? 1 - release : 1 - smooth(phase);
                    end.x += (mark.x - end.x) * lock;
                    end.z += (mark.z - end.z) * lock;
                }
                end.y +=
                    (0.055 * Math.sin(Math.PI * phase) ** 2 -
                        step * (1 - release)) *
                    reach;
            } else opening = false;
            const dx = end.x - start.x,
                dz = end.z - start.z;
            const available = Math.sqrt(
                Math.max(0, reach ** 2 - dx ** 2 - dz ** 2)
            );
            return end.y + available - start.y;
        },
        solve(shift: number, align: number) {
            start.y += shift;
            knee.y += shift;
            ankle.y += shift;
            // Fade the correction out along with the stride. The final kit
            // angles are identical on both sides of the renderer handoff.
            end.y += (ankle.y - end.y) * align;
            axis.subVectors(end, start);
            const length = axis.length();
            if (length < 1e-6) return;
            axis.multiplyScalar(1 / length);
            pole.subVectors(knee, start);
            if (opening) {
                // Preserve the clip's bend direction even when the planted
                // ankle is well behind its animated position.
                v.subVectors(ankle, start).normalize();
                pole.addScaledVector(v, -v.dot(pole));
            }
            pole.addScaledVector(axis, -axis.dot(pole)).normalize();
            const along = (a * a - b * b + length * length) / (2 * length);
            joint
                .copy(start)
                .addScaledVector(axis, along)
                .addScaledVector(
                    pole,
                    Math.sqrt(Math.max(0, a * a - along * along))
                );
            // Solve in the original bend plane, then convert back to local rotations.
            q.setFromUnitVectors(
                from.subVectors(knee, start).normalize(),
                v.subVectors(joint, start).normalize()
            );
            thigh.premultiply(q);
            q.setFromUnitVectors(
                from.subVectors(ankle, knee).normalize(),
                v.subVectors(end, joint).normalize()
            );
            shin.premultiply(q);
            upper.quaternion.copy(hips.quaternion).invert().multiply(thigh);
            lower.quaternion.copy(thigh).invert().multiply(shin);
            foot.quaternion.copy(shin).invert().multiply(shoe);
        },
    };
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

// At the top of the rise the game takes over in IDLE_CC0. Its feet
// are farther apart than in Home's resting pose. Keep the authored
// step and land in the first key of the game's stance on both rigs.
export const gameReady = {
    ...gameIdle,
    spine: [0, 0, 0, 1],
    head: [0.07724, 0.09571, 0.00797, 0.99238],
    leftUpperArm: [-0.0098, 0.06223, -0.57222, 0.81768],
    rightUpperArm: [-0.00955, -0.08908, 0.55848, 0.82466],
    leftLowerArm: [0.04291, -0.26377, -0.00488, 0.96362],
    rightLowerArm: [0.15372, 0.35149, 0.06168, 0.92142],
    leftUpperLeg: [-0.12213, -0.00076, 0.11121, 0.98626],
    rightUpperLeg: [0.11008, 0.00079, -0.11533, 0.98721],
    leftLowerLeg: [0.14902, 0.1128, -0.01636, 0.98224],
    rightLowerLeg: [0.08072, -0.36012, 0.02872, 0.92896],
    leftFoot: [0.03647, -0.06244, -0.07129, 0.99483],
    rightFoot: [-0.0679, 0.11933, 0.1233, 0.98283],
    leftToes: [0, 0, 0, -1],
    rightToes: [0, 0, 0, -1],
};

// Match the SDK's avatar rig at full crouch. Every rig is in model units.
// VRM 0 faces -Z and VRM 1 faces +Z.
export function bindGameCrouch(
    bone: (name: string) => Object3D | null,
    rest: Vector3,
    vrm0: boolean
) {
    const thigh = bone("leftLowerLeg")?.position.length() ?? 0;
    const shin = bone("leftFoot")?.position.length() ?? 0;
    const pose = crouchPose(1, thigh, shin);
    const fixed = new Map<Object3D, Quaternion>();
    function target(name: string, q: Quaternion) {
        if (vrm0) q.set(-q.x, q.y, -q.z, q.w);
        fixed.set(bone(name), q);
    }
    for (const [name, key] of Object.entries(gameIdle))
        target(name, new Quaternion().fromArray(key).normalize());
    const ready = Object.entries(gameReady).flatMap(([name, key]) => {
        const node = bone(name);
        if (!node) return [];
        const goal = new Quaternion().fromArray(key).normalize();
        if (vrm0) goal.set(-goal.x, goal.y, -goal.z, goal.w);
        return [{ joint: node.quaternion, goal }];
    });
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
    const hips = bone("hips");
    const before = rest.clone();
    const at = rest.clone();
    at.y -= pose.drop;
    const left = bindLeg(bone, "left", hips, rest);
    const right = bindLeg(bone, "right", hips, rest);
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
    // Reuse the kit's exact knee curve when a companion stays for the rise.
    const pairs = ["left", "right"].map((side) => ({
        upper: bone(side + "UpperLeg"),
        lower: bone(side + "LowerLeg"),
        foot: bone(side + "Foot"),
    }));
    const tilt = new Quaternion();
    const xAxis = new Vector3(1, 0, 0);
    function rise(seconds: number, commit?: () => void) {
        const amount = smooth(1 - seconds / ARRIVAL_RISE_SECONDS);
        if (!amount) return;
        const legs = Math.min(1, amount * 4);
        const bend = crouchPose(amount, thigh, shin);
        const pitch = (node: Object3D, angle: number) => {
            if (!node) return;
            node.quaternion.slerp(
                tilt.setFromAxisAngle(xAxis, vrm0 ? -angle : angle),
                legs
            );
        };
        before.copy(hips.position);
        for (const { joint, goal, original, idle } of joints) {
            original.copy(joint);
            if (!idle) joint.slerp(goal, amount);
        }
        for (const { upper, lower, foot } of pairs) {
            pitch(upper, bend.upperLeg);
            pitch(lower, bend.lowerLeg);
            pitch(foot, bend.foot);
        }
        hips.position.lerp(rest, legs);
        hips.position.y -= bend.drop;
        if (!commit) return;
        try {
            commit();
        } finally {
            hips.position.copy(before);
            for (const { joint, original } of joints) joint.copy(original);
        }
    }
    return {
        rise,
        anchor(elapsed: number) {
            if (
                elapsed >= TRAVEL_ISOLATE_MS &&
                elapsed < TRAVEL_ISOLATE_MS + TRAVEL_POSE_BLEND_MS
            )
                right?.anchor();
        },
        rememberIdle() {
            for (const { joint, goal, idle } of joints)
                if (idle) goal.copy(joint);
        },
        apply(
            weight: number,
            commit?: () => void,
            elapsed?: number,
            riseMs = 0
        ) {
            if (commit) before.copy(hips.position);
            for (const { joint, goal, original, idle } of joints) {
                if (commit) original.copy(joint);
                if (weight && (!idle || weight < 1)) joint.slerp(goal, weight);
            }
            if (weight) hips.position.lerp(at, weight);
            try {
                if (elapsed !== undefined && weight < 1 && left && right) {
                    const plant = smooth((elapsed - landingAt) / ALIGN_MS);
                    const up = Math.min(1, riseMs / RISE_MS);
                    if (up > 0.5) {
                        const stance = smooth((up - 0.5) / 0.42);
                        hips.position.lerp(rest, stance);
                        for (const { joint, goal } of ready)
                            joint.slerp(goal, stance);
                    }
                    const release = up
                        ? smooth((up - 0.78) / 0.22)
                        : smooth((weight - 0.72) / 0.28);
                    const landing =
                        plant * (1 - weight) * (up ? 1 - release : 1);
                    const hold = elapsed >= GAME_CROUCH_MS;
                    const beat =
                        (elapsed - TRAVEL_ISOLATE_MS) / TRAVEL_POSE_BLEND_MS;
                    const low = Math.min(
                        left.measure(landing, hold, weight, up),
                        right.measure(landing, hold, weight, up)
                    );
                    const shift = Math.min(
                        -low,
                        left.target(low, plant, weight, up, beat),
                        right.target(low, plant, weight, up, beat)
                    );
                    const lift = commit ? shift * (1 - weight) : shift;
                    hips.position.y += lift;
                    left.solve(lift, release);
                    right.solve(lift, release);
                }
                commit?.();
            } finally {
                // Let the visible VRM keep the corrected pose, while the
                // mixer gets its unmodified inputs back for its next sample.
                if (commit) {
                    hips.position.copy(before);
                    for (const { joint, original } of joints)
                        joint.copy(original);
                }
            }
        },
    };
}
