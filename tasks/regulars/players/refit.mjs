// The clothes and the body are drawn once, for the tallest player. For
// another one every bone's own part is stretched about its joint: how long it
// is from joint to joint, and how slim he is. The paint goes with it.
import { mix } from "./maths.mjs";

/** How far up the trunk a bone is: from the width of the hips to the chest's. */
const UP = { hips: 0, spine: 0.25, chest: 0.6, upperChest: 1 };

/** The `hips` go with the shoulders, and the `legs` are as slim as he is. */
export function refit(mesh, from, to, { slim = 1, hips, legs = slim } = {}) {
    const ratio = (a, b, axis = 1) =>
        (to.at(b)[axis] - to.at(a)[axis]) /
        (from.at(b)[axis] - from.at(a)[axis]);
    const across = to.reach.half / from.reach.half;
    const arm = to.reach.arm / from.reach.arm;
    const palm = ({ half, arm: long, tip }) => tip - half - long;
    const hand = palm(to.reach) / palm(from.reach);
    const high = ratio("hips", "neck");
    const foot = to.at("leftFoot")[1] / from.at("leftFoot")[1];
    const scaleOf = (bone) => {
        const part = bone.replace(/^(left|right)/, "");
        if (part in UP)
            return [mix(hips ?? across, across, UP[part]), high, slim];
        if (part === "neck") return [across, ratio("neck", "head"), slim];
        if (part === "head") return [1, 1, 1];
        if (part === "Shoulder") return [across, slim, slim];
        if (/Arm$/.test(part)) return [arm, slim, slim];
        if (part === "UpperLeg")
            return [legs, ratio("leftUpperLeg", "leftLowerLeg"), legs];
        if (part === "LowerLeg")
            return [legs, ratio("leftLowerLeg", "leftFoot"), legs];
        if (/^(Foot|Toes)$/.test(part)) return [foot, foot, foot];
        return [hand, hand, hand];
    };
    const known = new Map();
    const move = (bone, p) => {
        if (!known.has(bone))
            known.set(bone, [scaleOf(bone), from.at(bone), to.at(bone)]);
        const [scale, old, now] = known.get(bone);
        return p.map((v, i) => (v - old[i]) * scale[i] + now[i]);
    };
    mesh.p = mesh.p.map((p, v) =>
        mesh.skin[v]
            .map(([bone, w]) => move(bone, p).map((x) => x * w))
            .reduce((a, b) => a.map((x, i) => x + b[i]))
    );
}
