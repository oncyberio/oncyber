import { isVrm0, type LobbyAvatar } from "@features/lobby/webgpu/avatarAdapter";
import {
    sampleGameDeparture,
    sampleGameRise,
    bindGameCrouch,
    ALIGN_MS,
    gameCrouchWeight,
} from "./gameCrouch";

/** The same normalized rig drives the Home portrait and its departure. */
export function bindProfileTravel(model: LobbyAvatar) {
    const { vrm } = model;
    // The adapter returns false before its optional travel clips are ready.
    // Keep the same choice for the entire trip, even if they arrive mid-jump.
    let authored = true;
    const travel = (elapsed: number, up = 0) =>
        (authored &&= !!model.sampleTravelPose?.(
            up > 0 ? sampleGameRise(elapsed, up) : sampleGameDeparture(elapsed)
        ));
    const unrigged = (elapsed: number, alignmentMs = 0) =>
        travel(elapsed, -alignmentMs);
    if (!vrm) return unrigged;
    const { humanoid } = vrm;
    const bone = (name: string) => humanoid.getNormalizedBoneNode(name);
    const hips = bone("hips");
    if (!hips) return unrigged;
    // The portrait may be leaning or jumping when Play is pressed. Take the
    // hip origin from the bind pose and leave the displayed frame untouched.
    const original = humanoid.getNormalizedPose();
    humanoid.resetNormalizedPose();
    const rest = hips.position.clone();
    humanoid.setNormalizedPose(original);
    const crouch = bindGameCrouch(bone, rest, isVrm0(vrm));
    const commit = () => vrm.update(0);
    return (elapsed: number, alignmentMs = 0, _group = 0) => {
        if (alignmentMs < 0) {
            const up = -alignmentMs;
            if (travel(elapsed, up)) crouch.apply(0, commit, elapsed, up);
            else {
                model.sampleTravelPose?.({
                    name: "IDLE",
                    time: (elapsed + up) / 1000,
                });
                crouch.rise(up / 1000, commit);
            }
            return;
        }
        // The game takes the lead at ALIGN_MS. Friends still in the shot
        // use the same elapsed-time rise as the kit, even after a slow frame.
        if (alignmentMs > ALIGN_MS) {
            const seconds = (alignmentMs - ALIGN_MS) / 1000;
            model.sampleTravelPose?.({ name: "IDLE", time: seconds });
            crouch.rise(seconds, commit);
            return;
        }
        if (authored) crouch.anchor(elapsed);
        if (alignmentMs < ALIGN_MS && travel(elapsed)) {
            crouch.apply(gameCrouchWeight(alignmentMs), commit, elapsed);
            return;
        }
        model.sampleTravelPose?.({
            name: "IDLE",
            time: authored ? 0 : elapsed / 1000,
        });
        const weight = gameCrouchWeight(alignmentMs, authored ? 0 : elapsed);
        if (weight) crouch.apply(weight, commit);
    };
}
