import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";
import { sampleTravelGlowAngle } from "@features/lobby/travelGlowTexture";
import { baseTokens } from "@styles/tokens/base";

// Sample the core, bloom and asymmetric trail from travelGlowTexture in CSS.
// Its +Y points up, so the long tail is above the rightmost point of the ring.
const fade = (alpha: number) =>
    `color-mix(in srgb, ${baseTokens.color.white} ${alpha}%, transparent)`;
const light = `radial-gradient(circle closest-side, transparent 72%,
    ${fade(5)} 75.25%, ${fade(19)} 77.25%, ${fade(36)} 78.05%,
    ${fade(82)} 78.65%, ${baseTokens.color.white} 79.25%,
    ${fade(82)} 79.85%, ${fade(36)} 80.45%, ${fade(19)} 81.25%,
    ${fade(5)} 83.25%, transparent 86.5%)`;
const trail = `conic-gradient(transparent 40deg, ${fade(14)} 62deg,
    ${fade(61)} 76deg, ${baseTokens.color.white} 90deg,
    ${fade(61)} 94deg, ${fade(14)} 98deg, transparent 104deg)`;
const radius = 128;

/** Project the 2 × 2 glow plane with frameStage's settled lens. CSS Y runs
 * toward the camera on the floor, so it also changes perspective depth. */
function project(height: number, view: LobbyTravelView) {
    const { y, z } = view.cameraOffset;
    const pitch = Math.atan2(y - view.cameraTargetOffset.y, z);
    const sin = Math.sin(pitch);
    const cos = Math.cos(pitch);
    const above = y - (0.026 * view.avatarHeight) / height - 0.001;
    const depth = above * sin + z * cos;
    const focal = innerHeight / (2 * Math.tan((view.fov * Math.PI) / 360));

    // The projection is an ellipse. Put the perspective in the angle
    // instead of a CSS matrix3d, which can collapse a masked layer in WebKit.
    const ring = 0.7925;
    const q = (cos * ring) / depth;
    const k = Math.sqrt(1 - q * q);
    const center = (focal * (above * cos - z * sin)) / depth;
    const rise = (focal * ring * sin) / depth;
    const top = (center + q * rise) / (k * k);
    const sx = focal / (depth * radius * k);
    const sy = (rise + q * center) / (k * k * radius * ring);
    return (angle: number) => {
        const phase = Math.atan2(Math.sin(angle) - q, k * Math.cos(angle));
        const turns = Math.round((angle - phase) / (2 * Math.PI));
        return `translateY(${top}px) scale(${sx},${sy}) rotate(${
            phase + turns * 2 * Math.PI
        }rad)`;
    };
}

/** Keep the moving glint on the compositor while the game occupies the main
 * thread. The stationary ring and the avatar stay in the transparent canvas. */
export function holdHalo(
    overlay: HTMLElement,
    elapsed: number,
    height: number,
    view: LobbyTravelView
): (() => void) | undefined {
    const arc = document.createElement("div");
    if (
        !arc.animate ||
        !window.CSS?.supports?.("mask-image", trail) ||
        !overlay
            .querySelector("canvas")
            ?.getContext("webgl2")
            ?.getContextAttributes()?.alpha
    )
        return;
    arc.dataset.holdHalo = "";
    arc.setAttribute("aria-hidden", "true");
    Object.assign(arc.style, {
        position: "absolute",
        zIndex: "0",
        pointerEvents: "none",
        left: "50%",
        top: "50%",
        width: `${2 * radius}px`,
        height: `${2 * radius}px`,
        margin: `-${radius}px`,
        backgroundImage: light,
        maskImage: trail,
        willChange: "transform",
    });
    const plane = project(height, view);
    const frames = Array.from({ length: 49 }, (_, i) => {
        const angle = -sampleTravelGlowAngle(elapsed + (i * 1000) / 48);
        return { transform: plane(angle) };
    });
    try {
        const spin = arc.animate(frames, {
            duration: 1000,
            iterations: Infinity,
            fill: "both",
        });
        overlay.append(arc);
        return () => {
            spin.cancel();
            arc.remove();
        };
    } catch {
        // A browser may support gradients but refuse the animation.
        return;
    }
}
