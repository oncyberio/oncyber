import {
    capsule,
    ellipsoid,
    field,
    roundCone,
    smax,
    type Basis,
    type Field,
    type Shape,
    type Vec3,
} from "../kernel/sdf";

/**
 * The mannequin: an avatar base of our own, made in code and in nothing
 * else. It is a smooth, featureless body (no nose, mouth, ears or
 * fingers) made of a few rounded shapes blended into one surface, each
 * shape carried by a bone of a humanoid skeleton. Everything a character
 * adds to it (its colours, its eyes) is drawn by its shader.
 *
 * Lengths are in metres, the figure standing on y = 0 and facing +z, its
 * left on +x. It rests with its arms down and out to its sides, which is
 * how the shoulders blend best.
 */

/** The bones it has, by their humanoid names, each with its parent. */
export const MANNEQUIN_BONES = [
    ["hips", null],
    ["spine", "hips"],
    ["chest", "spine"],
    ["upperChest", "chest"],
    ["neck", "upperChest"],
    ["head", "neck"],
    ["leftShoulder", "upperChest"],
    ["leftUpperArm", "leftShoulder"],
    ["leftLowerArm", "leftUpperArm"],
    ["leftHand", "leftLowerArm"],
    ["rightShoulder", "upperChest"],
    ["rightUpperArm", "rightShoulder"],
    ["rightLowerArm", "rightUpperArm"],
    ["rightHand", "rightLowerArm"],
    ["leftUpperLeg", "hips"],
    ["leftLowerLeg", "leftUpperLeg"],
    ["leftFoot", "leftLowerLeg"],
    ["leftToes", "leftFoot"],
    ["rightUpperLeg", "hips"],
    ["rightLowerLeg", "rightUpperLeg"],
    ["rightFoot", "rightLowerLeg"],
    ["rightToes", "rightFoot"],
] as const;

export type MannequinBone = (typeof MANNEQUIN_BONES)[number][0];

/**
 * Places on the mannequin that a character's colours and eyes are set
 * by. `eyes` is on the front of the face where eyes go (the face has
 * none), `mouth` where a mouth would be, `neck` on the front of the neck
 * half way up, `shoulder` on top of the left shoulder, `chest` on the
 * upper chest below the neck. The rest lie down its middle.
 */
export type MannequinPlace =
    | "crown"
    | "eyes"
    | "mouth"
    | "chin"
    | "neck"
    | "shoulder"
    | "chest";

/**
 * What a mannequin is made from: a handful of numbers for its head,
 * neck, shoulders and limbs. Another set of numbers is another base.
 */
export interface MannequinProportions {
    /** From the floor to the crown. */
    height: number;
    /** The head: crown to chin, its width, and how deep it is over wide. */
    head: { length: number; width: number; depth: number };
    /**
     * The chin. How wide the head still is at its bottom, as a part of
     * its width (smaller is a more pointed chin), and how deep, as a
     * part of its depth (the jaw: larger keeps the face forward down to
     * the chin); how far forward the chin comes, and how much of an egg
     * a jaw's flat underside cuts off below it, as parts of the head's
     * length.
     */
    chin: { width: number; depth: number; forward: number; cut: number };
    /**
     * The neck: its radius, how long it shows below the chin, and how
     * far it leans forward as it rises, in degrees.
     */
    neck: { radius: number; length: number; lean: number };
    /**
     * Half the distance between the shoulders' joints, and how far below
     * the neck's foot they lie: the more, the more they slope.
     */
    shoulders: { half: number; drop: number };
    /** How far below the horizontal the arms hang, in degrees. */
    armAngle: number;
    /**
     * The build, at 1.7 m (scaled with the height): half the width of
     * the ribcage, of the waist and of the pelvis; how much seat there is
     * (0 none, 1 full); and how thick the arms and legs are, over the
     * first mannequin's.
     */
    build: {
        chest: number;
        waist: number;
        hips: number;
        seat: number;
        limbs: number;
    };
}

/** The mannequin the Aura character is made on. */
export const MANNEQUIN: MannequinProportions = {
    height: 1.7,
    // Fitted by outline to a model generated of the character (see
    // tasks/avatar-figure/outline.ts): its head, jaw and neck.
    head: { length: 0.224, width: 0.168, depth: 1.16 },
    chin: { width: 0.48, depth: 1, forward: 0.075, cut: 0.06 },
    neck: { radius: 0.05, length: 0.08, lean: 7 },
    // A man's build, taken part way toward the outline of two generated
    // men: broad shoulders and chest over narrow hips, thicker limbs.
    shoulders: { half: 0.19, drop: 0.05 },
    armAngle: 50,
    build: { chest: 0.17, waist: 0.13, hips: 0.125, seat: 0.4, limbs: 1.12 },
};

/** One of its shapes, and the bone that carries it. */
export interface MannequinPart {
    name: string;
    bone: MannequinBone;
    shape: Shape;
    /** How softly it blends into what is already there, in metres. */
    blend: number;
}

export interface MannequinBase {
    proportions: MannequinProportions;
    /** Where each bone's joint rests. */
    joints: Record<MannequinBone, Vec3>;
    parts: MannequinPart[];
    /** The whole surface: every part blended in, in order. */
    surface: Field;
    /** The places a character is set by, on its surface. */
    places: Record<MannequinPlace, Vec3>;
    /**
     * The head, for drawing on it: the middle of its skull, the radius
     * the face is wrapped round to place the eyes, and crown to chin.
     */
    head: { centre: Vec3; radius: number; length: number };
    /** Its bounds, for meshing. */
    min: Vec3;
    max: Vec3;
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const mirror = (a: Vec3): Vec3 => [-a[0], a[1], a[2]];

/** A basis whose y axis runs along `along` (a unit vector in the xy plane). */
function alongBasis(along: Vec3): Basis {
    const [x, y] = along;
    // y axis = along, x axis square to it in the plane, z stays z.
    return [-y, x, 0, x, y, 0, 0, 0, 1];
}

/** Make a mannequin from its proportions. */
export function mannequinBase(
    proportions: MannequinProportions = MANNEQUIN
): MannequinBase {
    const { height, head, chin, neck, shoulders, armAngle, build } =
        proportions;
    // --- The head: an egg, its broad end the skull, narrowing to a
    // soft point at the chin, deeper than it is wide.
    const crownY = height;
    const chinY = height - head.length;
    const skullR = head.width / 2;
    const skull: Vec3 = [0, crownY - skullR, 0];
    // The egg runs on below the chin by `cut`, where the jaw's flat
    // underside takes it off.
    const eggLength = head.length * (1 + chin.cut);
    const egg = eggShape(
        [0, crownY - eggLength / 2, 0],
        [skullR, eggLength / 2, skullR * head.depth],
        1 - chin.width,
        chin.forward * eggLength,
        { depthTaper: 1 - chin.depth, floor: chin.cut > 0 ? chinY : undefined }
    );

    // --- Down the middle: neck, chest, belly, pelvis.
    // Set back under the skull, so the chin stands clear of it.
    const neckTop: Vec3 = [0, chinY + 0.045, -0.03];
    const neckFoot: Vec3 = [
        0,
        chinY - neck.length,
        neckTop[2] -
            Math.tan((neck.lean * Math.PI) / 180) *
                (neckTop[1] - (chinY - neck.length)),
    ];
    const headJoint: Vec3 = [0, chinY + 0.02, -0.015];
    const neckJoint: Vec3 = [0, neckFoot[1] + 0.02, -0.018];
    const torso = height / 1.7;
    const upperChestJoint: Vec3 = [0, neckFoot[1] - 0.1 * torso, -0.01];
    const chestJoint: Vec3 = [0, neckFoot[1] - 0.24 * torso, 0];
    const spineJoint: Vec3 = [0, neckFoot[1] - 0.38 * torso, 0];
    const hipsJoint: Vec3 = [0, neckFoot[1] - 0.48 * torso, 0];

    // --- The shoulders: from the foot of the neck down to each arm's
    // joint, gently sloping.
    const shoulderJoint: Vec3 = [
        shoulders.half,
        neckFoot[1] - shoulders.drop,
        -0.012,
    ];
    const clavicleJoint: Vec3 = [0.03, neckFoot[1] - 0.012, -0.012];
    // --- The arms hang down and out at `armAngle` below the horizontal.
    const a = (armAngle * Math.PI) / 180;
    const armDir: Vec3 = [Math.cos(a), -Math.sin(a), 0];
    const elbow = add(shoulderJoint, scale(armDir, 0.285 * torso));
    const wrist = add(elbow, scale(armDir, 0.255 * torso));
    // --- The legs.
    // The legs stand as far apart as the pelvis is wide.
    const apart = build.hips / 0.14;
    const hipJoint: Vec3 = [0.09 * apart, hipsJoint[1] - 0.06, 0];
    const knee: Vec3 = [0.095 * apart, hipJoint[1] * 0.53, 0.012];
    const ankle: Vec3 = [0.1, 0.075, -0.012];
    const toes: Vec3 = [0.1, 0.02, 0.12];

    const joints: Record<MannequinBone, Vec3> = {
        hips: hipsJoint,
        spine: spineJoint,
        chest: chestJoint,
        upperChest: upperChestJoint,
        neck: neckJoint,
        head: headJoint,
        leftShoulder: clavicleJoint,
        leftUpperArm: shoulderJoint,
        leftLowerArm: elbow,
        leftHand: wrist,
        rightShoulder: mirror(clavicleJoint),
        rightUpperArm: mirror(shoulderJoint),
        rightLowerArm: mirror(elbow),
        rightHand: mirror(wrist),
        leftUpperLeg: hipJoint,
        leftLowerLeg: knee,
        leftFoot: ankle,
        leftToes: toes,
        rightUpperLeg: mirror(hipJoint),
        rightLowerLeg: mirror(knee),
        rightFoot: mirror(ankle),
        rightToes: mirror(toes),
    };

    const limb = build.limbs * torso;
    const parts: MannequinPart[] = [];
    const part = (
        name: string,
        bone: MannequinBone,
        shape: Shape,
        blend: number
    ) => parts.push({ name, bone, shape, blend });
    /** A part on the left and its mirror image on the right. */
    const both = (
        name: string,
        bone: string,
        make: (m: (v: Vec3) => Vec3) => Shape,
        blend: number
    ) => {
        part(
            `left ${name}`,
            `left${bone}` as MannequinBone,
            make((v) => v),
            blend
        );
        part(
            `right ${name}`,
            `right${bone}` as MannequinBone,
            make(mirror),
            blend
        );
    };

    // The trunk first, the head and limbs blended onto it: ribcage,
    // belly and pelvis, blended broadly into one smooth column.
    part(
        "ribcage",
        "upperChest",
        // Rounder behind, over the shoulder blades, than in front.
        ellipsoid(
            [0, neckFoot[1] - 0.15 * torso, -0.008],
            [build.chest * torso, 0.15 * torso, 0.1 * torso]
        ),
        0
    );
    part(
        "belly",
        "spine",
        ellipsoid(
            [0, spineJoint[1] + 0.05 * torso, 0.006],
            [build.waist * torso, 0.13 * torso, 0.085 * torso]
        ),
        0.12
    );
    part(
        "pelvis",
        "hips",
        ellipsoid(
            [0, hipsJoint[1] - 0.01 * torso, -0.005],
            [build.hips * torso, 0.11 * torso, 0.092 * torso]
        ),
        0.1
    );
    // The seat: a soft round behind each hip, so the side view is not
    // a column.
    if (build.seat > 0)
        for (const side of [1, -1])
            part(
                `${side > 0 ? "left" : "right"} seat`,
                "hips",
                ellipsoid(
                    [
                        side * 0.06 * apart * torso,
                        hipsJoint[1] - 0.075 * torso,
                        -0.04 + 0.02 * (1 - build.seat),
                    ],
                    [
                        0.075 * apart * torso,
                        0.085 * torso,
                        (0.052 + 0.02 * build.seat) * torso,
                    ]
                ),
                0.06
            );
    // Each shoulder: one smooth slope from the foot of the neck out over
    // the arm's joint.
    both(
        "shoulder",
        "Shoulder",
        (m) =>
            roundCone(
                m([0.015, neckFoot[1] - 0.005, -0.02]),
                m(shoulderJoint),
                0.05 * limb,
                0.046 * limb
            ),
        0.05
    );
    part("neck", "neck", capsule(neckFoot, neckTop, neck.radius), 0.05);
    part("head", "head", egg, 0.018);
    both(
        "upper arm",
        "UpperArm",
        (m) =>
            roundCone(m(shoulderJoint), m(elbow), 0.045 * limb, 0.034 * limb),
        0.04
    );
    both(
        "forearm",
        "LowerArm",
        (m) => roundCone(m(elbow), m(wrist), 0.033 * limb, 0.025 * limb),
        0.012
    );
    both(
        "hand",
        "Hand",
        (m) => {
            const centre = add(wrist, scale(armDir, 0.08 * torso));
            const basis = alongBasis(armDir);
            const c = m(centre);
            // A mitten: long down the arm's line, broad, flat front to back.
            const shape = ellipsoid(
                c,
                [0.04 * torso, 0.085 * torso, 0.02 * torso],
                c[0] < 0 ? mirrorBasis(basis) : basis
            );
            return shape;
        },
        0.022
    );
    both(
        "thigh",
        "UpperLeg",
        (m) => roundCone(m(hipJoint), m(knee), 0.075 * limb, 0.046 * limb),
        0.06
    );
    both(
        "shin",
        "LowerLeg",
        (m) => roundCone(m(knee), m(ankle), 0.046 * limb, 0.03 * limb),
        0.012
    );
    // The calf, behind the top of the shin.
    both(
        "calf",
        "LowerLeg",
        (m) =>
            ellipsoid(m([knee[0], knee[1] - 0.1 * torso, -0.012]), [
                0.042 * limb,
                0.1 * torso,
                0.048 * limb,
            ]),
        0.03
    );
    both(
        "foot",
        "Foot",
        (m) => ellipsoid(m([0.1, 0.038, 0.035]), [0.038, 0.036, 0.105]),
        0.025
    );

    const surface = field();
    for (const p of parts) surface.add(p.shape, p.blend);

    // Places on the surface: a point inside, moved forward (or up) onto
    // it.
    const onFront = (x: number, y: number, z: number): Vec3 => {
        let at = z;
        for (let i = 0; i < 60 && surface.eval(x, y, at) < 0; i++) at += 0.004;
        // Then back onto it exactly, by halves.
        let [lo, hi] = [at - 0.004, at];
        for (let i = 0; i < 24; i++) {
            const mid = (lo + hi) / 2;
            if (surface.eval(x, y, mid) < 0) lo = mid;
            else hi = mid;
        }
        return [x, y, (lo + hi) / 2];
    };
    const onTop = (x: number, y: number, z: number): Vec3 => {
        let [lo, hi] = [y, y + 0.3];
        for (let i = 0; i < 30; i++) {
            const mid = (lo + hi) / 2;
            if (surface.eval(x, mid, z) < 0) lo = mid;
            else hi = mid;
        }
        return [x, (lo + hi) / 2, z];
    };
    const eyeY = chinY + head.length * 0.5;
    const places: Record<MannequinPlace, Vec3> = {
        crown: onTop(0, skull[1], skull[2]),
        eyes: onFront(0, eyeY, 0),
        mouth: onFront(0, chinY + head.length * 0.2, 0),
        chin: onFront(0, chinY + head.length * 0.04, 0),
        neck: onFront(0, (neckFoot[1] + chinY) / 2, -0.02),
        shoulder: onTop(shoulderJoint[0] - 0.02, shoulderJoint[1], -0.012),
        chest: onFront(0, upperChestJoint[1] - 0.02 * torso, 0),
    };
    return {
        proportions,
        joints,
        parts,
        surface,
        places,
        head: {
            centre: [0, eyeY, skull[2]],
            radius: skullR,
            length: head.length,
        },
        min: [-0.85, -0.01, -0.2],
        max: [0.85, height + 0.02, 0.25],
    };
}

/**
 * An egg: an ellipsoid whose lower half narrows towards its bottom, by
 * `taper` of its width there (and by `depthTaper` of its depth, the same
 * unless given), and whose bottom comes forward by `forward`. With
 * `floor`, a flat underside cuts it there, softly, as a jaw's does. Its
 * distance is the ellipsoid's in a space squeezed to match, which is
 * near enough for blending and meshing.
 */
export function eggShape(
    c: Vec3,
    r: Vec3,
    taper: number,
    forward: number,
    { depthTaper = taper, floor }: { depthTaper?: number; floor?: number } = {}
): Shape {
    const inner = ellipsoid([0, 0, 0], r);
    // How softly the underside meets the face: a round edge, not a line.
    const soft = r[0] * 0.18;
    return {
        eval(x, y, z) {
            const down = Math.min(1, Math.max(0, (c[1] - y) / r[1]));
            const curve = down ** 1.6;
            const wide = 1 - taper * curve;
            const deep = 1 - depthTaper * curve;
            const lx = (x - c[0]) / wide;
            const lz = (z - c[2] - forward * down * down) / deep;
            const egg = inner.eval(lx, y - c[1], lz) * Math.min(wide, deep);
            return floor === undefined ? egg : smax(egg, floor - y, soft);
        },
    };
}

/** The same basis seen in a mirror across x. */
function mirrorBasis(m: Basis): Basis {
    // Each axis with its x turned round: the basis's first row.
    return [-m[0], -m[1], -m[2], m[3], m[4], m[5], m[6], m[7], m[8]];
}
