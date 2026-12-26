import { sampleTravelDeparture } from "@features/lobby/travelAnimationSequence";
import { isVrm0, type LobbyAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { bindGameCrouch, GAME_CROUCH_MS, gameCrouchWeight } from "./gameCrouch";

/** The same normalized rig drives the Home portrait and its departure. */
export function bindProfileTravel(model: LobbyAvatar) {
    const { vrm } = model;
    const travel = (elapsed: number) =>
        model.sampleTravelPose?.(sampleTravelDeparture(elapsed));
    if (!vrm) return travel;
    const { humanoid } = vrm;
    const bone = (name: string) => humanoid.getNormalizedBoneNode(name);
    const hips = bone("hips");
    if (!hips) return travel;
    // The portrait may be leaning or jumping when Play is pressed. Take the
    // hip origin from the bind pose and leave the displayed frame untouched.
    const original = humanoid.getNormalizedPose();
    humanoid.resetNormalizedPose();
    const rest = hips.position.clone();
    humanoid.setNormalizedPose(original);
    const crouch = bindGameCrouch(bone, rest, isVrm0(vrm));
    const commit = () => vrm.update(0);
    return (elapsed: number, alignmentMs = 0) => {
        const weight = gameCrouchWeight(alignmentMs);
        if (!weight) return travel(elapsed);
        // The game's first idle frame supplies the shoulders, torso and
        // hands. Let its breathing continue while the game finishes loading.
        if (
            !model.sampleTravelPose?.({
                name: "IDLE",
                time: Math.max(0, elapsed - GAME_CROUCH_MS) / 1000,
            })
        )
            return travel(elapsed);
        if (weight < 1) {
            crouch.rememberIdle();
            travel(elapsed);
        }
        crouch.apply(weight, commit);
    };
}
