import {
    Matrix4,
    Object3D,
    QuaternionKeyframeTrack,
    Vector3,
    VectorKeyframeTrack,
} from "three";
import clip from "./idle.json";

// Lobby IDLE from games/kits/avatar/motion/locomotion.json, retargeted to
// the Regulars' VRM 0 skeleton. Fingers keep their authored resting curls.
export function makeIdle(model: Object3D) {
    const bone = (name: string) => model.getObjectByName(name);
    const hips = bone("hips");
    const head = bone("head");
    const rest = hips.position.clone();
    const shift = new VectorKeyframeTrack(
        "hips",
        clip.hips[0],
        clip.hips[1]
    ).InterpolantFactoryMethodLinear();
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

    return (seconds: number, look: number) => {
        const time = seconds % clip.duration;
        for (const { target, sample } of tracks)
            target.fromArray(sample.evaluate(time)).normalize();
        const offset = shift.evaluate(time);
        hips.position.set(
            rest.x + offset[0] * rest.y,
            rest.y,
            rest.z + offset[2] * rest.y
        );
        head.rotateY(look * 0.22);
        head.rotateZ(look * 0.095);
        head.rotateX(look * 0.034);
        model.updateWorldMatrix(true, true);
        inverse.copy(model.matrixWorld).invert();
        let gap = Infinity;
        for (const { node, base } of feet)
            gap = Math.min(gap, height(node) - base);
        hips.position.y -= gap;
    };
}
