import type { PerspectiveCamera } from "three";
import type { LobbyAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { TRAVEL_ISOLATE_MS } from "@features/lobby/worldTravelTiming";
import { feetAt } from "./partyStage";

export interface Companion {
    actor: LobbyAvatar;
    node: HTMLElement;
    pose: (time: number, alignmentMs: number, group?: number) => void;
}

interface Cast {
    members: Companion[];
    render(lens: PerspectiveCamera, width: number, height: number): void;
    restore(): void;
}
export const partyPreviews = new WeakMap<HTMLCanvasElement, () => Cast>();

// Match the leader's three-quarter view from every mark. At a shared world
// yaw the camera looks straight down the outer players' bent thighs.
export function companionYaw(
    yaw: number,
    cameraDistance: number,
    distance: number,
    depth: number
) {
    return yaw + Math.atan2(distance, cameraDistance + depth);
}

// Arrange a pair once in world space. The first camera is off-axis so a
// single line already looks like the receding row on Home. Recomputing that
// line from each frame's yaw makes the guest orbit as the camera swings.
// The Home portrait leaves 7% clearance above the head.
export const portraitBody = feetAt - 0.07;
export const PAIR_GAP = 0.82;
export const PAIR_Z = 0.09;

// The two Home portraits start at different sizes and screen heights.
// Recover one eye from their horizontal separation and relative heights,
// so the floor, shadows and people all share one perspective from frame 0.
export function pairCamera(lead: DOMRect, guest: DOMRect, height: number) {
    const ratio = guest.height / lead.height;
    const gap =
        (lead.left + lead.width / 2 - guest.left - guest.width / 2) /
        (lead.height * portraitBody);
    if (!(gap > 0 && ratio > 0)) return;
    const base = Math.hypot(PAIR_GAP, PAIR_Z);
    const turn = Math.acos(Math.min(1, gap / (ratio * base)));
    const bearing = turn + Math.atan2(PAIR_Z, PAIR_GAP);
    const distance = Math.min(
        18 * height,
        Math.max(
            height,
            (height * base * Math.sin(turn) * ratio) /
                Math.max(0.001, 1 - ratio)
        )
    );
    const lift =
        (lead.top - guest.top + (lead.height - guest.height) * feetAt) /
        (lead.height * portraitBody);
    const eye = height * (ratio < 0.999 ? lift / (1 - ratio) : 0.65);
    return { bearing, distance, eye };
}

// Distances in body heights. Keep the local mark at the front right.
// A fourth person starts a staggered row instead of extending off-camera.
export function partyMark(index: number, count: number) {
    if (count === 1) return { across: PAIR_GAP, back: -PAIR_Z };
    const slot = index + 1;
    const row = Math.floor(slot / 3);
    const column = slot % 3;
    return {
        across: column * 0.68 + (row % 2) * 0.32,
        back: row * 0.85 + column * 0.13,
    };
}

// The shelf has two renderers: the Regular and its neighbours can have
// different shader backends. Borrow the second one and give it the same
// camera and clock, without reloading a single rig.
export function takeParty(
    root: HTMLElement,
    overlay: HTMLElement,
    lead: DOMRect,
    body: number,
    sourceCamera?: PerspectiveCamera
) {
    const canvas = root.querySelector<HTMLCanvasElement>(
        "canvas[data-party-figures]"
    );
    const cast = canvas && partyPreviews.get(canvas)?.();
    if (!cast) return;
    const original = canvas.style.cssText;
    const parent = canvas.parentElement;
    const anchor = canvas.nextSibling;
    const count = cast.members.length;
    const friends = cast.members
        .map(({ actor, node, pose }) => {
            const rect = node.getBoundingClientRect();
            const unit = body / (lead.height * portraitBody);
            const gap =
                (lead.left + lead.width / 2 - rect.left - rect.width / 2) *
                unit;
            const height = (body * rect.height) / lead.height;
            const lift =
                (lead.top +
                    lead.height * feetAt -
                    rect.top -
                    rect.height * feetAt) *
                unit;
            const { position, rotation, scale } = actor.root;
            const initial = {
                at: position.clone(),
                yaw: rotation.y,
                size: scale.clone(),
            };
            return { actor, pose, initial, gap, lift, height, rect };
        })
        .sort((a, b) => a.gap - b.gap)
        .map((friend, i) => ({ ...friend, ...partyMark(i, count) }));
    const framing =
        count === 1 && sourceCamera
            ? pairCamera(lead, friends[0].rect, body)
            : undefined;
    Object.assign(canvas.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        zIndex: "2",
        pointerEvents: "none",
    });
    overlay.append(canvas);
    let restored = false;
    let entryYaw: number;

    const restore = () => {
        if (restored) return;
        restored = true;
        for (const { actor, initial } of friends) {
            const { position, rotation, scale } = actor.root;
            position.copy(initial.at);
            rotation.y = initial.yaw;
            scale.copy(initial.size);
        }
        canvas.style.cssText = original;
        parent.insertBefore(
            canvas,
            anchor?.parentNode === parent ? anchor : null
        );
        cast.restore();
    };
    return {
        count,
        framing,
        restore,
        roots: friends.map((f) => f.actor.root),
        feet: friends.map((f) => f.actor.root.position),
        draw(
            lens: PerspectiveCamera,
            yaw: number,
            ms: number,
            alignment: number,
            spread: number,
            fade: number,
            dt: number,
            width: number,
            height: number
        ) {
            if (restored) return;
            if (fade >= 1) {
                restore();
                return;
            }
            const theta = Math.atan2(lens.position.x, lens.position.z);
            entryYaw ??= theta;
            const c = Math.cos(entryYaw),
                s = Math.sin(entryYaw);
            canvas.style.opacity = String(1 - fade);
            for (const {
                actor,
                pose,
                initial,
                gap,
                lift,
                height: tall,
                across,
                back,
            } of friends) {
                const pair = count === 1;
                const distance = body * across;
                const depth = body * back;
                const { position, rotation, scale } = actor.root;
                // Pairs keep these coordinates for the entire trip. Larger
                // casts still fan out from one row into staggered rows.
                const home = pair ? 0 : 1 - spread;
                position.set(
                    -gap * c * home - distance * (1 - home),
                    lift * home,
                    gap * s * home - depth * (1 - home)
                );
                const from = initial.yaw + entryYaw;
                const target = pair
                    ? yaw + 0.14
                    : companionYaw(yaw, body * (3.38 / 1.8), distance, depth);
                rotation.y = pair ? target : from + (target - from) * spread;
                const size = body + (tall - body) * home;
                scale.copy(initial.size).multiplyScalar(size / actor.height);
                if (ms >= TRAVEL_ISOLATE_MS) pose(ms, alignment, 1 - fade);
                else actor.update(Math.min(0.06, dt / 1000), "IDLE");
            }
            cast.render(lens, width, height);
            return lens;
        },
    };
}
