/**
 * Moves a shaped person by its skeleton, on the processor: for pictures
 * of poses, for tests, and to hand a cloth simulator the body as vertex
 * positions over time. Viewers move the avatar file's skeleton
 * themselves; this is the same arithmetic.
 */
import type { PersonData } from "./person";

/** Turns of humanoid bones in degrees about x, then y, then z. */
export type Pose = Record<string, [number, number, number]>;

function turn([x, y, z]: [number, number, number]): number[] {
    const r = Math.PI / 180;
    const a = Math.cos(x * r);
    const b = Math.sin(x * r);
    const c = Math.cos(y * r);
    const d = Math.sin(y * r);
    const e = Math.cos(z * r);
    const f = Math.sin(z * r);
    // Rows of the matrix for x, then y, then z.
    return [
        c * e,
        -c * f,
        d,
        a * f + b * e * d,
        a * e - b * f * d,
        -b * c,
        b * f - a * e * d,
        b * e + a * f * d,
        a * c,
    ];
}

const times = (m: number[], n: number[]) => {
    const out = new Array(9);
    for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++)
            out[r * 3 + c] =
                m[r * 3] * n[c] +
                m[r * 3 + 1] * n[3 + c] +
                m[r * 3 + 2] * n[6 + c];
    return out;
};

/**
 * The person's vertices in a pose. `p` is the shaped person at rest and
 * `at` its joints (from placeJoints), three numbers each.
 */
export function posePerson(
    data: PersonData,
    p: Float32Array,
    at: Float32Array,
    pose: Pose
): Float32Array {
    const count = data.joints.length;
    const turns: number[][] = [];
    const places: number[][] = [];
    data.joints.forEach((joint, j) => {
        const own = turn((joint.humanoid && pose[joint.humanoid]) || [0, 0, 0]);
        if (joint.parent < 0) {
            turns.push(own);
            places.push([at[j * 3], at[j * 3 + 1], at[j * 3 + 2]]);
            return;
        }
        const up = turns[joint.parent];
        const from = places[joint.parent];
        const d = [0, 1, 2].map(
            (c) => at[j * 3 + c] - at[joint.parent * 3 + c]
        );
        turns.push(times(up, own));
        places.push(
            [0, 1, 2].map(
                (r) =>
                    from[r] +
                    up[r * 3] * d[0] +
                    up[r * 3 + 1] * d[1] +
                    up[r * 3 + 2] * d[2]
            )
        );
    });
    void count;
    const out = new Float32Array(p.length);
    for (let v = 0; v < data.meta.nSrc; v++) {
        let x = 0;
        let y = 0;
        let z = 0;
        let sum = 0;
        for (let k = 0; k < 4; k++) {
            const w = data.skinWeights[v * 4 + k];
            if (!w) continue;
            const j = data.skinJoints[v * 4 + k];
            const m = turns[j];
            const dx = p[v * 3] - at[j * 3];
            const dy = p[v * 3 + 1] - at[j * 3 + 1];
            const dz = p[v * 3 + 2] - at[j * 3 + 2];
            x += w * (places[j][0] + m[0] * dx + m[1] * dy + m[2] * dz);
            y += w * (places[j][1] + m[3] * dx + m[4] * dy + m[5] * dz);
            z += w * (places[j][2] + m[6] * dx + m[7] * dy + m[8] * dz);
            sum += w;
        }
        if (sum > 0) {
            out[v * 3] = x / sum;
            out[v * 3 + 1] = y / sum;
            out[v * 3 + 2] = z / sum;
        } else out.set(p.subarray(v * 3, v * 3 + 3), v * 3);
    }
    return out;
}

const ease = (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
};

/**
 * The turns that set each leg straight under its hip as seen from the
 * front, feet flat. Motion made for a standard skeleton expects that
 * rest; the body model rests with its legs apart, and would then stand
 * and walk with them wide. `at` is the joints, from placeJoints.
 */
export function legsUnderHips(data: PersonData, at: Float32Array): Pose {
    const joint = (name: string) =>
        data.joints.findIndex((j) => j.humanoid === name);
    /** How far a bone leans outward from straight down, in degrees. */
    const lean = (from: number, to: number) =>
        (Math.atan2(
            at[to * 3] - at[from * 3],
            at[from * 3 + 1] - at[to * 3 + 1]
        ) *
            180) /
        Math.PI;
    const pose: Pose = {};
    for (const side of ["left", "right"]) {
        const hip = joint(side + "UpperLeg");
        const knee = joint(side + "LowerLeg");
        const ankle = joint(side + "Foot");
        if (hip < 0 || knee < 0 || ankle < 0) continue;
        const thigh = lean(hip, knee);
        const shin = lean(knee, ankle);
        pose[side + "UpperLeg"] = [0, 0, -thigh];
        pose[side + "LowerLeg"] = [0, 0, thigh - shin];
        pose[side + "Foot"] = [0, 0, shin];
    }
    return pose;
}

/** Arms at the sides, a little bent. */
export const RELAXED: Pose = {
    leftUpperArm: [0, 0, -72],
    rightUpperArm: [0, 0, 72],
    leftLowerArm: [0, -12, 0],
    rightLowerArm: [0, 12, 0],
};

/** One pose scaled toward rest, or two poses mixed. */
export function mixPoses(a: Pose, b: Pose, t: number): Pose {
    const out: Pose = {};
    for (const bone of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const x = a[bone] ?? [0, 0, 0];
        const y = b[bone] ?? [0, 0, 0];
        out[bone] = [0, 1, 2].map((c) => x[c] + (y[c] - x[c]) * t) as [
            number,
            number,
            number
        ];
    }
    return out;
}

/**
 * Simple motions by name, each a pose for a time in seconds. Every one
 * starts in the rest pose (arms out), where nothing touches anything,
 * as a cloth simulator wants its first frame.
 */
export const MOTIONS: Record<string, (seconds: number) => Pose> = {
    /** Lowers the arms over a second and stays. */
    settle: (s) => mixPoses({}, RELAXED, ease(s)),
    /** Lowers the arms, then walks on the spot, a step every half second. */
    walk: (s) => {
        const start = ease(s);
        const swing = Math.sin((s - 1) * Math.PI * 2) * ease(s - 1);
        const lift = (side: number) => Math.max(0, -swing * side);
        return {
            ...mixPoses({}, RELAXED, start),
            leftUpperArm: [swing * 22 * start, 0, -72 * start],
            rightUpperArm: [-swing * 22 * start, 0, 72 * start],
            leftUpperLeg: [-swing * 26, 0, 0],
            rightUpperLeg: [swing * 26, 0, 0],
            leftLowerLeg: [10 + lift(1) * 38, 0, 0].map(
                (v) => v * ease(s - 1)
            ) as [number, number, number],
            rightLowerLeg: [10 + lift(-1) * 38, 0, 0].map(
                (v) => v * ease(s - 1)
            ) as [number, number, number],
            spine: [3 * ease(s - 1), -swing * 5, 0],
        };
    },
};
