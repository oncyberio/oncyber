import {
    Euler,
    Matrix4,
    Quaternion,
    Vector3,
    type Object3D,
    type Mesh,
    type BufferGeometry,
    type MeshBasicMaterial,
} from "three";
import type { Body } from "./AvatarRenderer";

export type Cap = Mesh<BufferGeometry, MeshBasicMaterial>;

// Dimensions relative to the shared Regulars head bone, in metres.
// Some characters have separate geometry above the hairline that needs to
// tuck into the crown. These are half-open vertex ranges in the bundled VRMs.
type Fit = {
    width: number;
    depth: number;
    height: number;
    band: number;
    // How high the head bone is, for those who are taller than the others.
    head?: number;
    tuck?: [number, number][];
};
const fruit: Fit = {
    width: 0.181,
    depth: 0.18,
    height: 0.17,
    band: 0.184,
    tuck: [[504, 609]],
};
const moon: Fit = { width: 0.205, depth: 0.205, height: 0.186, band: 0.208 };
const flame: Fit = { ...fruit, tuck: [[544, 604]] };
const fits: Record<string, Fit> = {
    orange: fruit,
    lemon: fruit,
    lime: fruit,
    haze: { width: 0.233, depth: 0.184, height: 0.18, band: 0.198 },
    ember: flame,
    lumen: moon,
    tide: { ...fruit, tuck: [[512, 606]] },
    orbit: { ...moon, tuck: [[399, 639]] },
    "luna-entrance": { ...moon, tuck: [[2688, 2980]] },
    "luna-boats": { ...moon, tuck: [[2686, 2922]] },
    pip: {
        ...moon,
        tuck: [
            [2743, 3090],
            [3158, 3192],
        ],
    },
    summer: { ...moon, tuck: [[505, 589]] },
    zenith: {
        width: 0.188,
        depth: 0.192,
        height: 0.17,
        band: 0.185,
        head: 2.0324,
    },
    reed: {
        width: 0.182,
        depth: 0.182,
        height: 0.15,
        band: 0.25,
        head: 1.8781,
    },
    onyx: {
        width: 0.188,
        depth: 0.192,
        height: 0.16,
        band: 0.19,
        head: 1.7626,
    },
    rex: {
        width: 0.214,
        depth: 0.214,
        height: 0.19,
        band: 0.185,
        head: 1.8339,
        tuck: [[718, 992]],
    },
    bramble: {
        width: 0.214,
        depth: 0.214,
        height: 0.19,
        band: 0.185,
        head: 1.7375,
    },
};

function smooth(a: number, b: number, x: number) {
    const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
}

// Local to this particular preview mesh. Retain the exact bind pose to
// restore it when reversing, even if the visitor changes tabs mid-gesture.
function tuckCrown(body: Body, fit: Fit) {
    const position = body.geometry.attributes.position;
    const floor = (fit.head ?? 1.57849) + fit.band - 0.008;
    const changes: number[] = [];
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
            y = position.getY(i),
            z = position.getZ(i);
        const accessory = fit.tuck?.some(([lo, hi]) => i >= lo && i < hi);
        if (y <= floor && !accessory) continue;
        const amount = accessory ? 1 : smooth(floor, floor + 0.22, y) * 0.66;
        changes.push(i, x, y, z, amount);
    }
    let previous = 0;
    return (amount: number) => {
        if (previous === amount) return;
        previous = amount;
        for (let j = 0; j < changes.length; j += 5) {
            const scale = 1 - changes[j + 4] * amount;
            position.setXYZ(
                changes[j],
                changes[j + 1] * scale,
                floor + (changes[j + 2] - floor) * scale,
                changes[j + 3] * scale
            );
        }
        position.needsUpdate = true;
    };
}

// Aim the left arm at the brim. Both limb lengths stay fixed. The pole
// keeps the elbow out to the side as the wrist passes shoulder height.
function makeReach(upper: Object3D, forearm: Object3D, hand: Object3D) {
    const a = forearm.position.length(),
        b = hand.position.length();
    const left = new Vector3(-1, 0, 0),
        x = new Vector3(),
        y = new Vector3(),
        z = new Vector3(),
        elbow = new Vector3();
    const basis = new Matrix4(),
        arm = new Quaternion(),
        lower = new Quaternion();
    return (wrist: Vector3, grip: Quaternion, weight: number) => {
        const d = Math.min(
            a + b - 0.001,
            Math.max(Math.abs(a - b) + 0.001, wrist.length())
        );
        const along = (a * a - b * b + d * d) / (2 * d);
        wrist.setLength(d);
        // The arms extend along local -X in the source T-pose.
        y.set(-1, -0.42, 0.12).cross(wrist).normalize();
        elbow
            .crossVectors(wrist, y)
            .setLength(Math.sqrt(Math.max(0, a * a - along * along)))
            .addScaledVector(wrist, along / d);
        y.negate();
        arm.setFromUnitVectors(left, x.copy(elbow).normalize());
        x.subVectors(elbow, wrist).normalize();
        z.crossVectors(x, y);
        lower.setFromRotationMatrix(basis.makeBasis(x, y, z));
        upper.quaternion.slerp(arm, weight);
        forearm.quaternion.slerp(arm.invert().multiply(lower), weight);
        hand.quaternion.slerp(lower.invert().multiply(grip), weight);
    };
}

export function fitBuilderCap(
    model: Object3D,
    body: Body,
    id: string,
    cap: Cap
) {
    const bone = (name: string) => model.getObjectByName(name);
    const head = bone("head"),
        shoulder = bone("leftShoulder"),
        upper = bone("leftUpperArm");
    const hand = bone("leftHand");
    const reach = makeReach(upper, bone("leftLowerArm"), hand);
    const fit = fits[id.slice("regulars-".length)] ?? moon;
    const tuck = tuckCrown(body, fit);
    const offset = new Vector3(),
        wrist = new Vector3(),
        grip = new Quaternion(),
        tilt = new Euler(),
        relative = new Matrix4();
    const pinch = new Quaternion().setFromEuler(
        new Euler(-0.32, 2.57, 0.14, "YXZ")
    );
    const settle = new Quaternion().setFromEuler(
        new Euler(0.025, 0.1, -0.042, "YXZ")
    );
    const { width, depth, height, band } = fit;
    head.add(cap);
    cap.visible = false;
    // Called after the idle clip has written a fresh pose. The entire move
    // is a function of phase, so reversing never needs a new animation clip.
    return (t: number) => {
        cap.visible = t > 0.093;
        tuck(smooth(0.42, 0.474, t));
        if (t === 0) return;
        const lift = smooth(0.16, 0.555, t);
        const seat = smooth(0.545, 0.705, t);
        const release = smooth(0.705, 0.98, t);
        const nod = smooth(0.18, 0.53, t) - smooth(0.65, 0.91, t);
        const tip = smooth(0.67, 0.73, t) - smooth(0.73, 0.82, t);
        const arc = Math.sin(Math.PI * lift);
        const pop = smooth(0.093, 0.215, t);
        const weight = smooth(0, 0.19, t) * (1 - smooth(0.74, 1, t));
        const raise = smooth(0.18, 0.46, t) - smooth(0.7, 0.96, t);
        const worn = smooth(0.53, 0.82, t);
        head.rotateX(-0.205 * nod - 0.065 * tip + 0.07 * worn);
        head.rotateY(0.14 * arc + 0.07 * worn);
        head.rotateZ(-0.075 * arc);
        shoulder.rotateZ(-0.32 * raise);
        cap.scale.set(width, height, depth).multiplyScalar(pop);
        cap.position.set(
            -0.15 * (1 - lift) - 0.215 * arc,
            band + 0.138 * (1 - seat) - 0.78 * (1 - lift) - 0.011 * tip,
            0.013 - 0.25 * arc - 0.156 * (1 - lift) - 0.05 * (1 - seat)
        );
        cap.quaternion
            .setFromEuler(
                tilt.set(
                    -0.12 * (1 - lift) + 0.2 * arc,
                    0.025 * (1 - lift) + 0.31 * arc,
                    0.12 * (1 - lift) - 0.37 * arc,
                    "YXZ"
                )
            )
            .multiply(settle);
        if (!weight) return;

        // Bring the brim into shoulder coordinates. The fingers hold its
        // outer edge until the final dip, then peel away from the face.
        shoulder.updateWorldMatrix(true, false);
        head.updateWorldMatrix(true, false);
        relative.copy(shoulder.matrixWorld).invert().multiply(head.matrixWorld);
        grip.setFromRotationMatrix(relative)
            .multiply(cap.quaternion)
            .multiply(pinch);
        offset
            .set(
                -0.84 * width * pop - 0.093,
                0.024,
                -1.21 * depth * pop - 0.069
            )
            .applyQuaternion(cap.quaternion);
        wrist
            .copy(offset)
            .add(cap.position)
            .applyMatrix4(relative)
            .sub(upper.position);
        wrist.x -= 0.083 * Math.sin(release * Math.PI);
        wrist.y -= 0.89 * release;
        wrist.z -= 0.19 * Math.sin(release * Math.PI);
        reach(wrist, grip, weight);
        // Keep the hat in the palm during the pickup, even at full extension.
        if (t < 0.57) {
            head.worldToLocal(hand.getWorldPosition(wrist));
            cap.position.lerp(wrist.sub(offset), 1 - smooth(0.49, 0.57, t));
        }
    };
}
