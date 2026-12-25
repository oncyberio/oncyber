/**
 * From one movement into the next. A body can't stop one thing and start
 * another between two pictures: it goes on the way it went while the new
 * movement takes over. This does that for poses a game sets itself. How far
 * every bone was off the new pose as that began, and how fast it was going,
 * die down together along one curve, so nothing jumps, and nothing stands
 * still for a picture and then sets off again. See docs/games/bodies.md.
 *
 *     const carry = createCarry(kit.self);
 *     // every picture, once the pose is on the bones:
 *     if (another) carry.next(0.15);
 *     carry.update(seconds);
 *     kit.self.vrm.update(seconds);
 *
 * From a pose of the game's own back into the lobby's clips the kit does it
 * by itself.
 */
import * as THREE from "three";
import { HUMAN_BONES, type VrmLike } from "./rig.ts";

export interface Carry {
    /**
     * The pose on the bones is another movement's from this picture on.
     * What they did until now dies down over `seconds`: 0.1 to 0.2 for a
     * quick move, up to 0.3 back into a walk. (A kick has to be all there
     * before it meets the ball.)
     */
    next(seconds?: number): void;
    /** Every picture, when the pose is on the bones, before `vrm.update`. */
    update(seconds: number): void;
    /** A picture that somebody else has posed: only remembered. */
    saw(seconds: number): void;
    /** Put somewhere else on purpose: there is nothing to go on from. */
    cut(): void;
}

/** Nothing is carried on faster than this: a bone (rad/s), the hips (m/s). */
const FLUNG = 16,
    SLUNG = 3;

interface Bone {
    node: THREE.Object3D;
    /** The pose it was given last. */
    pose: THREE.Quaternion;
    /** As it was drawn last, and a picture before that. */
    last: THREE.Quaternion;
    before: THREE.Quaternion;
    /** The new movement's own first picture. */
    first: THREE.Quaternion;
    /** How far off the new pose it was, and how fast against that it went,
     * as turns: the axis, as long as the angle. */
    off: THREE.Vector3;
    speed: THREE.Vector3;
}

const q = new THREE.Quaternion(),
    round = new THREE.Quaternion(),
    axis = new THREE.Vector3(),
    v = new THREE.Vector3();

function wound({ x, y, z, w }: THREE.Quaternion, out: THREE.Vector3) {
    const s = Math.hypot(x, y, z);
    if (s < 1e-9) return out.set(0, 0, 0);
    const angle = (w < 0 ? -2 : 2) * Math.atan2(s, Math.abs(w));
    return out.set(x, y, z).multiplyScalar(angle / s);
}
function unwound(turn: THREE.Vector3, out: THREE.Quaternion) {
    const angle = turn.length();
    if (angle < 1e-9) return out.identity();
    return out.setFromAxisAngle(axis.copy(turn).divideScalar(angle), angle);
}

export function createCarry(avatar: { vrm: VrmLike | null }): Carry {
    let vrm: VrmLike | null = null;
    let bones: Bone[] = [];
    let hips: THREE.Object3D | null = null;
    const place = {
        pose: new THREE.Vector3(),
        last: new THREE.Vector3(),
        before: new THREE.Vector3(),
        first: new THREE.Vector3(),
        off: new THREE.Vector3(),
        speed: new THREE.Vector3(),
    };
    /** Which way what the hips hang on was turned, last picture. */
    const facing = new THREE.Quaternion();
    let known = 0, // how many pictures there are to go on from
        took = 0,
        asked = -1,
        lasts = 0,
        gone = 0,
        learnt = true;

    /** The new pose goes so far by itself in a picture: not carried too. */
    const less = (
        part: { off: THREE.Vector3; speed: THREE.Vector3 },
        by: THREE.Vector3,
        most: number,
        dt: number
    ) => {
        by.clampLength(0, most * dt);
        part.off.addScaledVector(by, gone / dt);
        part.speed.addScaledVector(by, -1 / dt);
    };

    /** The new movement begins where the body was, and goes on as it went. */
    function begins(slung: number) {
        bones.forEach((bone, i) => {
            q.copy(bone.last);
            if (!i) q.premultiply(round);
            bone.first.copy(bone.node.quaternion);
            wound(q.multiply(bone.first.clone().invert()), bone.off);
            bone.speed.set(0, 0, 0);
            if (known > 1) {
                wound(
                    q.copy(bone.before).invert().premultiply(bone.last),
                    bone.speed
                );
                bone.speed.divideScalar(took).clampLength(0, FLUNG);
                if (!i) bone.speed.applyQuaternion(round);
            }
        });
        place.first.copy(hips!.position);
        place.off.copy(place.last).applyQuaternion(round).sub(place.first);
        place.speed.set(0, 0, 0);
        if (known > 1)
            place.speed
                .subVectors(place.last, place.before)
                .divideScalar(took)
                .clampLength(0, slung)
                .applyQuaternion(round);
        lasts = asked;
        gone = 0;
        learnt = false;
    }

    /** What is left of that comes on top of the pose. */
    function goesOn(dt: number, slung: number) {
        const learns = !learnt && gone > 0;
        const k = Math.min(1, (gone + dt) / lasts);
        const rest = (1 - k) * (1 - k),
            stays = (1 + 2 * k) * rest,
            goes = lasts * k * rest;
        for (const bone of bones) {
            const { node, first, off, speed } = bone;
            if (learns)
                less(
                    bone,
                    wound(
                        q.copy(first).invert().premultiply(node.quaternion),
                        v
                    ),
                    FLUNG,
                    dt
                );
            v.copy(off).multiplyScalar(stays).addScaledVector(speed, goes);
            node.quaternion.premultiply(unwound(v, q));
        }
        if (learns)
            less(place, v.subVectors(hips!.position, place.first), slung, dt);
        hips!.position
            .addScaledVector(place.off, stays)
            .addScaledVector(place.speed, goes);
        learnt ||= learns;
        gone += dt;
    }

    /** The bones of whatever body it is now; false while there is none. */
    function hasBody() {
        if (vrm !== avatar.vrm) {
            // Another one: it has no movement to go on with.
            vrm = avatar.vrm;
            hips = vrm?.humanoid.getNormalizedBoneNode("hips") ?? null;
            known = lasts = 0;
            bones = [];
            for (const name of hips ? HUMAN_BONES : []) {
                const node = vrm!.humanoid.getNormalizedBoneNode(name);
                if (!node) continue;
                const bone = {
                    node,
                    pose: new THREE.Quaternion(),
                    last: new THREE.Quaternion(),
                    before: new THREE.Quaternion(),
                    first: new THREE.Quaternion(),
                    off: new THREE.Vector3(),
                    speed: new THREE.Vector3(),
                };
                // The hips first: only they turn with the body's root.
                if (node === hips) bones.unshift(bone);
                else bones.push(bone);
            }
        }
        return !!hips;
    }

    /** What is on the bones is the pose it was given. Turned round under
     * it since the last one, a body leans on the way it did. */
    function given() {
        for (const { node, pose } of bones) pose.copy(node.quaternion);
        place.pose.copy(hips!.position);
        hips!.parent!.getWorldQuaternion(q);
        round.copy(q).invert().multiply(facing);
        facing.copy(q);
    }

    /** What is on the bones is what is shown. */
    function shown(seconds: number) {
        for (const { node, last, before } of bones) {
            before.copy(last);
            last.copy(node.quaternion);
        }
        place.before.copy(place.last);
        place.last.copy(hips!.position);
        known = Math.min(2, known + 1);
        took = seconds;
    }

    return {
        next(seconds = 0.18) {
            asked = seconds;
        },
        update(seconds) {
            if (!hasBody() || !(seconds > 0)) return;
            // An animation mixer leaves a bone alone when its clip keeps it
            // still: what is on it then is ours, from the last picture.
            if (known) {
                for (const { node, pose, last } of bones)
                    if (node.quaternion.equals(last))
                        node.quaternion.copy(pose);
                if (hips!.position.equals(place.last))
                    hips!.position.copy(place.pose);
            }
            given();
            const slung = SLUNG / (hips!.parent!.getWorldScale(v).y || 1);
            if (!known) lasts = 0;
            else if (asked > 0) begins(slung);
            else if (lasts)
                for (const part of [bones[0], place]) {
                    part.off.applyQuaternion(round);
                    part.speed.applyQuaternion(round);
                }
            if (asked === 0) lasts = 0;
            asked = -1;
            if (lasts) goesOn(seconds, slung);
            if (gone >= lasts) lasts = 0;
            shown(seconds);
        },
        saw(seconds) {
            if (!hasBody() || !(seconds > 0)) return;
            lasts = 0;
            given();
            shown(seconds);
        },
        cut() {
            known = lasts = 0;
        },
    };
}
