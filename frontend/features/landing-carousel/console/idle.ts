import {
    Matrix4,
    Object3D,
    Quaternion,
    QuaternionKeyframeTrack,
    Vector3,
    VectorKeyframeTrack,
} from "three";
import clip from "./idle.json";
import { bindGamePose } from "./gamePose";

// Lobby IDLE from games/kits/avatar/motion/locomotion.json, retargeted to
// the Regulars' VRM 0 skeleton. Fingers keep their authored resting curls.
export function makeIdle(model: Object3D) {
    const bone = (name: string) => model.getObjectByName(name);
    const pose = bindGamePose(bone);
    const hips = bone("hips");
    const head = bone("head");
    const rest = hips.position.clone();
    const shift = new VectorKeyframeTrack(
        "hips",
        clip.hips[0],
        clip.hips[1]
    ).InterpolantFactoryMethodLinear();
    // Bind the second set of tracks only on a visit to Code a game.
    function bindWalk(stride: typeof clip) {
        const rise = new VectorKeyframeTrack(
            "hips",
            stride.hips[0],
            stride.hips[1]
        ).InterpolantFactoryMethodLinear();
        const steps = Object.keys(clip.tracks).map((name) =>
            new QuaternionKeyframeTrack(
                name,
                stride.tracks[name][0],
                stride.tracks[name][1]
            ).InterpolantFactoryMethodLinear()
        );
        return { rise, steps };
    }
    let gait: ReturnType<typeof bindWalk>;
    const walk = new Quaternion();
    const tracks = Object.entries(clip.tracks).map(
        ([name, [times, values]]) => ({
            target: bone(name).quaternion,
            sample: new QuaternionKeyframeTrack(
                name,
                times,
                values
            ).InterpolantFactoryMethodLinear(),
        })
    );

    // Keep shoe contact in model coordinates, independent of the turntable.
    const inverse = new Matrix4();
    const point = new Vector3();
    const height = (node: Object3D) =>
        point.setFromMatrixPosition(node.matrixWorld).applyMatrix4(inverse).y;
    model.updateWorldMatrix(true, true);
    inverse.copy(model.matrixWorld).invert();
    const feet = ["leftFoot", "leftToes", "rightFoot", "rightToes"].map(
        (name) => {
            const node = bone(name);
            return { node, base: height(node) };
        }
    );

    return (
        seconds: number,
        look: number,
        action = 0,
        walking = 0,
        elapsed = 0,
        stride?: typeof clip
    ) => {
        const time = seconds % clip.duration;
        if (walking && stride) gait ??= bindWalk(stride);
        const stepTime = walking && stride ? elapsed % stride.duration : 0;
        for (let i = 0; i < tracks.length; i++) {
            const { target, sample } = tracks[i];
            target.fromArray(sample.evaluate(time)).normalize();
            if (walking && gait)
                target.slerp(
                    walk
                        .fromArray(gait.steps[i].evaluate(stepTime))
                        .normalize(),
                    walking
                );
        }
        if (action) pose.blend(action);
        const offset = shift.evaluate(time);
        hips.position.set(
            rest.x + offset[0] * rest.y,
            rest.y,
            rest.z + offset[2] * rest.y
        );
        if (walking && gait) {
            // WALK keeps its rise and fall relative to the hips at rest in IDLE.
            const delta = gait.rise.evaluate(stepTime);
            hips.position.x += (delta[0] - offset[0]) * rest.y * walking;
            hips.position.y += (delta[1] - 1) * rest.y * walking;
            hips.position.z += (delta[2] - offset[2]) * rest.y * walking;
        }
        head.rotateY(look * 0.22);
        head.rotateZ(look * 0.095);
        head.rotateX(look * 0.034);
        model.updateWorldMatrix(true, true);
        inverse.copy(model.matrixWorld).invert();
        let gap = Infinity;
        for (const { node, base } of feet)
            gap = Math.min(gap, height(node) - base);
        // Release foot contact as the avatar takes off. A slight drift
        // keeps the held pose alive while the Game tile is highlighted.
        hips.position.y +=
            (0.1 + Math.sin(seconds * 2) * 0.014) * action -
            gap * (1 - action) * (1 - walking);
    };
}
