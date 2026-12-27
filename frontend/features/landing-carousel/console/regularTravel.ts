import {
    type Bone,
    type Object3D,
    Quaternion,
    QuaternionKeyframeTrack,
    type SkinnedMesh,
    Vector3,
    VectorKeyframeTrack,
} from "three";
import rigMap from "@3/three/factory/player/instanceavatarvrm/baker/rigmap";
import type { CC0LocomotionPack } from "@features/lobby/cc0LocomotionPack";
import {
    isTravelAnimation,
    loadTravelAnimationPack,
    type TravelAnimationName,
} from "@features/lobby/travelAnimationPack";
import {
    sampleGameDeparture,
    sampleGameRise,
    bindGameCrouch,
    gameCrouchWeight,
} from "./gameCrouch";
import manifest from "../../../public/lobby/travel/manifest.json";

/** Apply after makeIdle on the same Regular, including during the turn. */
export async function prepareRegularTravel(
    model: Object3D,
    { waitForPack = true } = {}
): Promise<(elapsedMs: number, alignmentMs?: number, group?: number) => void> {
    const hips = model.getObjectByName("hips") as Bone;
    const mesh = model.getObjectByProperty(
        "isSkinnedMesh",
        true
    ) as SkinnedMesh;
    const skeleton = mesh?.skeleton;
    // The hips are a root bone. Reading the bind pose keeps height independent
    // of the live idle, camera turn and any scaling of the model for Home.
    const bindPoint = (bone: Bone) => {
        const inverse = skeleton?.boneInverses[skeleton.bones.indexOf(bone)];
        const point = new Vector3();
        if (inverse)
            return point.setFromMatrixPosition(inverse.clone().invert());
        // A bare rig without a skinned mesh still has its rest offsets.
        for (let p: Object3D = bone; p && p !== model; p = p.parent)
            point.add(p.position);
        return point;
    };
    const rest = bindPoint(hips);
    const arrival = bindGameCrouch(
        (name) => model.getObjectByName(name),
        rest,
        true
    );
    const feet = ["leftFoot", "leftToes", "rightFoot", "rightToes"]
        .map((name) => model.getObjectByName(name) as Bone)
        .filter(Boolean)
        .map((bone) => ({ bone, y: bindPoint(bone).y }));
    const rotation = new Quaternion();
    const position = new Vector3();

    function bind(
        name: TravelAnimationName,
        { clips, metadata }: CC0LocomotionPack
    ) {
        const clip = clips[name];
        const scale =
            rest.y / manifest.packs[0].clips[name].referenceHipsHeightCm;
        const tracks: ((time: number, weight: number) => void)[] = [];
        for (const { name: key, times, values, type } of clip.tracks) {
            if (type === "vector") {
                // Travel keeps its absolute hip Y through the crouch. The
                // Regular faces -Z, so mirror X and Z like the lobby's VRM 0.
                const move = new VectorKeyframeTrack(
                    key,
                    times,
                    values
                ).InterpolantFactoryMethodLinear();
                tracks.push((t, weight) => {
                    const [x, y, z] = move.evaluate(t);
                    hips.position.lerp(
                        position.set(-x, y, -z).multiplyScalar(scale),
                        weight
                    );
                });
                continue;
            }
            // The rig map uses VRM 1 thumb names. Raw VRM 0 bones start
            // at proximal and have an intermediate joint instead.
            const bone = rigMap[key.split(".")[0]]
                ?.replace("ThumbProximal", "ThumbIntermediate")
                .replace("ThumbMetacarpal", "ThumbProximal");
            const joint = bone && model.getObjectByName(bone)?.quaternion;
            if (!joint) continue;
            const turn = new QuaternionKeyframeTrack(
                key,
                times,
                values
            ).InterpolantFactoryMethodLinear();
            tracks.push((t, weight) => {
                const [x, y, z, w] = turn.evaluate(t);
                joint.slerp(rotation.set(-x, y, -z, w).normalize(), weight);
            });
        }
        return (time: number, weight: number) => {
            const t = metadata[name].loop ? time % clip.duration : time;
            for (const apply of tracks) apply(t, weight);
        };
    }

    // A live trip can start as soon as the rig is bound. Give the optional
    // clips until the first motion sample, then never join a jump in progress.
    let started = false;
    let pose: Partial<Record<TravelAnimationName, ReturnType<typeof bind>>>;
    const ready = loadTravelAnimationPack().then((pack) => {
        if (started) return;
        pose = {
            TRAVEL_ATTACK: bind("TRAVEL_ATTACK", pack),
            TRAVEL_CROUCH_DOWN: bind("TRAVEL_CROUCH_DOWN", pack),
            TRAVEL_CROUCH_IDLE: bind("TRAVEL_CROUCH_IDLE", pack),
            TRAVEL_STAND_UP: bind("TRAVEL_STAND_UP", pack),
        };
    });
    if (waitForPack) await ready;
    else void ready.catch(() => {});
    return (elapsedMs, alignmentMs = 0) => {
        const up = Math.max(0, -alignmentMs);
        const {
            name,
            time,
            previous,
            blend = 1,
        } = up ? sampleGameRise(elapsedMs, up) : sampleGameDeparture(elapsedMs);
        if (!isTravelAnimation(name)) return;
        started = true;
        if (pose) arrival.anchor(elapsedMs);
        // The first blend starts from this frame's live idle. All others
        // sample both authored clips, even when a slow frame skips a cut.
        const settling = gameCrouchWeight(alignmentMs, pose ? 0 : elapsedMs);
        if (settling < 1) {
            if (settling > 0) arrival.rememberIdle();
            if (pose && previous && isTravelAnimation(previous.name))
                pose[previous.name](previous.time, 1);
            if (pose && blend > 0) pose[name](time, blend);
        }
        if (pose && settling < 1) {
            if (blend || (previous && isTravelAnimation(previous.name)))
                arrival.apply(settling, undefined, elapsedMs, up);
            return;
        }
        if (!settling) return;
        if (up) arrival.rise(up / 1000);
        else arrival.apply(settling);
        // Match Home's idle support at the kit handoff and on the cold path.
        let gap = Infinity;
        for (const { bone, y } of feet) {
            position.set(0, 0, 0);
            for (let p: Object3D = bone; p && p !== model; p = p.parent)
                position.applyQuaternion(p.quaternion).add(p.position);
            gap = Math.min(gap, position.y - y);
        }

        if (feet.length) hips.position.y -= gap * settling;
    };
}
