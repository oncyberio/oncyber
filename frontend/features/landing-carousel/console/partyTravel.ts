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

// The shelf has two renderers: the Regular and its neighbours can have
// different shader backends. Borrow the second one and give it the same
// camera and clock, without reloading a single rig.
export function takeParty(
    root: HTMLElement,
    overlay: HTMLElement,
    lead: DOMRect,
    body: number
) {
    const canvas = root.querySelector<HTMLCanvasElement>(
        "canvas[data-party-figures]"
    );
    const cast = canvas && partyPreviews.get(canvas)?.();
    if (!cast) return;
    const original = canvas.style.cssText;
    const parent = canvas.parentElement;
    const anchor = canvas.nextSibling;
    const friends = cast.members
        .map(({ actor, node, pose }) => {
            const rect = node.getBoundingClientRect();
            const unit = body / (lead.height * 0.8855);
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
            return { actor, pose, initial, gap, lift, height };
        })
        .sort((a, b) => a.gap - b.gap);
    Object.assign(canvas.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        zIndex: "2",
        pointerEvents: "none",
    });
    overlay.append(canvas);
    const count = friends.length;
    let restored = false;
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
        restore,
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
            const range = Math.hypot(lens.position.x, lens.position.z);
            const c = Math.cos(theta),
                s = Math.sin(theta);
            canvas.style.opacity = String(1 - fade);
            for (const [
                i,
                { actor, pose, initial, gap, lift, height: tall },
            ] of friends.entries()) {
                // Begin at the exact Home marks. Open the line out into a
                // shallow diagonal as the group takes its stance.
                const distance = gap + (body * (0.7 + i * 0.63) - gap) * spread;
                const depth = body * (0.105 + i * 0.19) * spread;
                const { position, rotation, scale } = actor.root;
                position.set(
                    -distance * c - depth * s,
                    lift * (1 - spread),
                    distance * s - depth * c
                );
                const from = initial.yaw + theta;
                const target = companionYaw(yaw, range, distance, depth);
                rotation.y = from + (target - from) * spread;
                scale
                    .copy(initial.size)
                    .multiplyScalar(
                        (tall + (body - tall) * spread) / actor.height
                    );
                if (ms >= TRAVEL_ISOLATE_MS) pose(ms, alignment, 1 - fade);
                else actor.update(Math.min(0.06, dt / 1000), "IDLE");
            }
            cast.render(lens, width, height);
        },
    };
}
