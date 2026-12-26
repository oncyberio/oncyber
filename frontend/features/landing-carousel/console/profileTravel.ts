import { isVrm0, type LobbyAvatar } from "@features/lobby/webgpu/avatarAdapter";
import {
    sampleGameDeparture,
    bindGameCrouch,
    GAME_CROUCH_MS,
    gameCrouchWeight,
} from "./gameCrouch";

/** The same normalized rig drives the Home portrait and its departure. */
export function bindProfileTravel(model: LobbyAvatar) {
    const { vrm } = model;
    // The adapter returns false before its optional travel clips are ready.
    // Keep the same choice for the entire trip, even if they arrive mid-jump.
    let authored = true;
    const travel = (elapsed: number) =>
        (authored &&= !!model.sampleTravelPose?.(sampleGameDeparture(elapsed)));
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
    return (elapsed: number, alignmentMs = 0, group = 0) => {
        const weight = gameCrouchWeight(alignmentMs);
        if (!weight && travel(elapsed)) return;
        // The idle supplies the remaining fingers and accessories. The
        // matched joints stay fixed until the game can take over.
        model.sampleTravelPose?.({
            name: "IDLE",
            time:
                (authored ? Math.max(0, elapsed - GAME_CROUCH_MS) : elapsed) /
                1000,
        });
        if (!weight) return;
        if (weight < 1) {
            crouch.rememberIdle();
            travel(elapsed);
        }
        crouch.apply(weight, commit, group);
    };
}
