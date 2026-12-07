import { HELM_CLIPS } from "@features/worldMods/boat/helmPose";
import { IDLE } from "./constants";

/**
 * Holding a steering wheel. The poses are baked with each avatar's other
 * clips (baker/abstract.js); this blends between them as the wheel turns,
 * on both kinds of avatar: the live skeleton (mixer weights) and the baked
 * one (two exact pose samples and a blend).
 *
 * The action below is not one of the avatar system's own, so while it is
 * current the walking animation stands down, as for a space's own actions.
 */
const HELM_ACTION = { name: HELM_CLIPS.centre, loop: true };

const clamp = (value: number) => Math.min(1, Math.max(-1, value || 0));

function clipIndex(wrapper: any, name: string): number {
    return wrapper.metaIds?.[0]?.indexOf(name) ?? -1;
}

/** Whether this avatar has the helm poses (older bakes and odd rigs don't). */
export function canHoldHelm(wrapper: any): boolean {
    if (!wrapper) return false;
    const names = Object.values(HELM_CLIPS);
    return wrapper.isHighQuality
        ? names.every((name) => !!wrapper.vrm?.possibleActions?.[name])
        : names.every((name) => clipIndex(wrapper, name) >= 0);
}

/**
 * Puts the avatar's hands on the wheel, turned by `steer`: 1 is hard to
 * port (left), -1 hard to starboard. Call it every frame while driving.
 * Returns false when this avatar has no helm poses; nothing changes then.
 */
export function holdHelm(wrapper: any, steer: number): boolean {
    if (!canHoldHelm(wrapper)) return false;
    if (wrapper.currentAction !== HELM_ACTION)
        wrapper.setCurrentAction(HELM_ACTION, true);
    const turn = clamp(steer);
    const side = turn >= 0 ? HELM_CLIPS.left : HELM_CLIPS.right;
    const other = turn >= 0 ? HELM_CLIPS.right : HELM_CLIPS.left;
    const amount = Math.abs(turn);
    if (wrapper.isHighQuality) {
        const actions = wrapper.vrm.possibleActions;
        actions[HELM_CLIPS.centre]
            .setEffectiveWeight(1 - amount)
            .setEffectiveTimeScale(1);
        if (!actions[side].isRunning()) actions[side].reset().play();
        actions[side].setEffectiveWeight(amount).setEffectiveTimeScale(1);
        actions[other].stop();
    } else {
        // [first clip + phase, second clip + phase, unused, -1 - blend]:
        // the baked avatar's exact-pose form (see lobbyMotion.ts)
        wrapper.animations = [
            clipIndex(wrapper, HELM_CLIPS.centre),
            clipIndex(wrapper, side),
            0,
            -1 - amount,
        ];
        wrapper.currentAnimationIndex = clipIndex(wrapper, HELM_CLIPS.centre);
    }
    return true;
}

/** Gives the avatar back to the walking animation. */
export function releaseHelm(wrapper: any) {
    if (!wrapper || wrapper.currentAction !== HELM_ACTION) return;
    if (wrapper.isHighQuality) {
        const actions = wrapper.vrm?.possibleActions;
        actions?.[HELM_CLIPS.left]?.stop();
        actions?.[HELM_CLIPS.right]?.stop();
    }
    wrapper.setCurrentAction(IDLE, true);
}
