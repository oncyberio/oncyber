import { bindArrivalLight } from "./arrivalNodeLight";
import { shareGameFigure } from "./gameFigure";
import { PerspectiveCamera, Scene, WebGPURenderer } from "three/webgpu";
import { cubicBezier } from "framer-motion";
import {
    createAvatar,
    isVrm0,
    type LobbyAvatar,
} from "@features/lobby/webgpu/avatarAdapter";
import { avatarTurnCurve } from "./AvatarLooks";
import { avatarFrame, followGrid } from "./avatarFrame";
import { crossing, type BriefCamera } from "./briefCamera";

import { orbitMs } from "./useJump";
import { bindGamePose, createLeap } from "./gamePose";

const ease = cubicBezier(...avatarTurnCurve);

// Account VRMs may use several skinned meshes, profile textures and VRM 1
// rigs. Load the native player path only for those visitors.
export function createProfilePreview(
    canvas: HTMLCanvasElement,
    onReady: () => void
) {
    const renderer = new WebGPURenderer({
        canvas,
        alpha: true,
        antialias: true,
        forceWebGL: true,
    });
    const scene = new Scene();
    const camera = new PerspectiveCamera(21, 0.58, 0.1, 30);
    camera.position.set(0, 1.05, 5.35);
    camera.lookAt(0, 0.91, 0);
    const follow = followGrid(camera);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let model: LobbyAvatar;
    const leap = createLeap();
    let pose: ReturnType<typeof bindGamePose>;
    let gameFocus = false;
    let brief: BriefCamera;
    let frame = 0,
        last = 0,
        departure = 0;
    let covered = true,
        turning = false,
        disposed = false,
        ready = false;
    function draw(now: number) {
        if (trip.held || disposed || !model || covered || document.hidden)
            return;
        const still = reduced.matches;
        const t = turning
            ? still
                ? 1
                : ease(Math.min(1, Math.max(0, now - departure) / orbitMs))
            : 0;
        const weight = leap.step(
            now - last,
            gameFocus && !turning,
            still,
            model.root
        );
        const step = crossing(brief, now, still);
        follow(step?.zoom ?? (brief ? 1 : 0));
        const front = Math.PI - 0.39;
        model.root.rotation.y =
            front +
            (Math.PI / 2 - front) * (step?.turn || 0) +
            (Math.PI + 0.39) * t -
            weight * 0.3;
        model.update(
            Math.min((now - last) / 1000, 0.06),
            step?.walk ? "WALK" : "IDLE"
        );
        if (pose && weight) {
            // Copy the normalized pose to the actual VRM bones. Restore
            // the mixer's inputs so partial blends never accumulate.
            pose.blend(weight);
            model.vrm.update(0);
            pose.restore();
        }
        renderer.render(scene, camera);
        if (!ready) {
            ready = true;
            onReady();
        }
        last = now;
        if (!still) frame = requestAnimationFrame(draw);
    }
    function resume() {
        cancelAnimationFrame(frame);
        draw(performance.now());
    }
    function resize() {
        if (trip.held) return;
        const h = Math.round(
            Math.min(1280, innerHeight * 1.2, innerWidth * 1.6)
        );
        if (h <= 0) return;
        const { width, height } = avatarFrame(camera, canvas, h, true);
        renderer.setSize(width, height, false);
        resume();
    }
    const trip = shareGameFigure(
        canvas,
        () => {
            if (!ready || !model || covered || disposed) return;
            return {
                model: model.root,
                height: model.height,
                camera,
                scene,
                render: (lens) => renderer.render(scene, lens),
                resize: (width, height) =>
                    renderer.setSize(width, height, false),
                idle: (_, delta) =>
                    model.update(Math.min(0.06, delta / 1000), "IDLE"),
                async prepare() {
                    // The idle and the kit's crouch are already on this rig.
                    void model.prepareTravel?.().catch(() => {});
                    const { bindProfileTravel } = await import(
                        "./profileTravel"
                    );
                    return bindProfileTravel(model);
                },
            };
        },
        () => cancelAnimationFrame(frame),
        () => {
            resize();
            resume();
        },
        () => {
            if (disposed) return;
            disposed = true;
            cancelAnimationFrame(frame);
            window.removeEventListener("resize", resize);
            document.removeEventListener("visibilitychange", resume);
            reduced.removeEventListener("change", resume);
            model?.dispose();
            canvas.removeEventListener("console-travel-frame", resume);
            renderer.dispose();
        }
    );
    canvas.addEventListener("console-travel-frame", resume);
    return {
        async load(url: string, profilePhoto: string, signal: AbortSignal) {
            await renderer.init();
            if (signal.aborted) return;
            model = await createAvatar(url, {
                signal,
                profilePhoto,
                onProfileReady: resume,
            });
            if (signal.aborted) return model.dispose();
            bindArrivalLight(model.root);
            if (model.vrm)
                pose = bindGamePose(
                    (name) => model.vrm.humanoid.getNormalizedBoneNode(name),
                    isVrm0(model.vrm)
                );
            scene.add(model.root);
            window.addEventListener("resize", resize);
            document.addEventListener("visibilitychange", resume);
            reduced.addEventListener("change", resume);
            resize();
        },
        present(next: {
            covered: boolean;
            turning: boolean;
            gameFocus: boolean;
            camera?: BriefCamera;
        }) {
            brief = next.camera;
            gameFocus = next.gameFocus;
            covered = next.covered;
            if (!turning && next.turning) departure = performance.now();
            turning = next.turning;
            resume();
        },
        dispose: trip.dispose,
    };
}
