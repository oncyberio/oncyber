import { useEffect, useRef, useState } from "react";
import {
    OrthographicCamera,
    PerspectiveCamera,
    Scene,
    WebGLRenderer,
} from "three";
import { useCyberTranslation } from "@components/context/I18nContext";
import type { Plan } from "@features/world-builder/plan";
import { buildScene } from "@features/world-builder/scene";
import { fitIsometric } from "@features/world-builder/isoCamera";
import { usePreviewAvatar } from "./previewAvatar";
import type { Outfit } from "./AvatarLooks";
import type { BriefCamera } from "./briefCamera";

type Actor = ReturnType<typeof usePreviewAvatar>;

// The visitor and the empty world share one camera and depth buffer.
function mount(canvas: HTMLCanvasElement, fail: () => void) {
    const context = canvas.getContext("webgl2", { antialias: true });
    if (!context) throw new Error("WebGL unavailable");
    const renderer = new WebGLRenderer({ canvas, context, antialias: true });
    const scene = new Scene();
    const camera = new PerspectiveCamera(53, 1, 0.1, 300);
    const iso = new OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
    let active: Plan,
        actor: Actor,
        entered = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let model: ReturnType<typeof buildScene>,
        last = 0,
        frame = 0;
    function draw(now: number) {
        if (!model || document.hidden) return;
        if (now - last >= 1000 / 24 || !last) {
            model.update(reduced.matches ? 0 : now / 1000);
            actor?.update(
                reduced.matches || !last
                    ? 0
                    : Math.min(0.08, (now - last) / 1000),
                "IDLE"
            );
            const zoom =
                reduced.matches || !actor
                    ? 1
                    : 1 + 1.5 * Math.max(0, 1 - (now - entered) / 420) ** 3;
            if (iso.zoom !== zoom) {
                iso.zoom = zoom;
                iso.updateProjectionMatrix();
            }
            renderer.render(scene, active.theme === "empty" ? iso : camera);
            last = now;
        }
        if (!reduced.matches) frame = requestAnimationFrame(draw);
    }
    function refresh() {
        cancelAnimationFrame(frame);
        last = 0;
        draw(performance.now());
    }
    function resize() {
        const width = canvas.clientWidth,
            height = canvas.clientHeight;
        if (!width || !height) return;
        camera.aspect = width / height;
        fitIsometric(iso, camera.aspect, model?.objects);
        camera.position.set(0, 5.7, Math.max(25, 30 / camera.aspect));
        camera.lookAt(0, 2, 0);
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(
            Math.min(
                devicePixelRatio,
                1.6,
                Math.sqrt(1800000 / (width * height))
            )
        );
        renderer.setSize(width, height, false);
        refresh();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    document.addEventListener("visibilitychange", refresh);
    reduced.addEventListener("change", refresh);
    canvas.addEventListener("webglcontextlost", fail);
    return {
        show(plan: Plan, next: Actor) {
            if (plan !== active) {
                model?.dispose();
                active = plan;
                model = buildScene(scene, plan);
                if (plan.theme === "empty")
                    fitIsometric(iso, camera.aspect, model.objects);
            }
            if (next?.root !== actor?.root) {
                if (actor) scene.remove(actor.root);
                if (next) {
                    scene.add(next.root);
                    entered = performance.now();
                }
            }
            actor = next;
            refresh();
        },
        dispose() {
            cancelAnimationFrame(frame);
            observer.disconnect();
            reduced.removeEventListener("change", refresh);
            document.removeEventListener("visibilitychange", refresh);
            canvas.removeEventListener("webglcontextlost", fail);
            model?.dispose();
            if (actor) scene.remove(actor.root);
            renderer.dispose();
            renderer.forceContextLoss();
        },
    };
}

export default function BriefWorld({
    plan,
    outfit,
    camera,
    settled,
}: {
    plan: Plan;
    outfit?: Outfit;
    camera: BriefCamera;
    settled: boolean;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const world = useRef<ReturnType<typeof mount>>();
    const [failed, setFailed] = useState(false);
    const { t } = useCyberTranslation();
    const avatar = usePreviewAvatar(outfit, !failed && plan.theme === "empty");
    const actor = settled ? avatar : undefined;
    useEffect(() => {
        if (failed) return;
        try {
            world.current = mount(canvas.current, () => setFailed(true));
        } catch {
            setFailed(true);
        }
        return () => {
            world.current?.dispose();
            world.current = undefined;
        };
    }, [failed]);
    useEffect(() => {
        try {
            world.current?.show(plan, actor);
            camera.setInWorld?.(!!actor);
        } catch {
            setFailed(true);
        }
        return () => camera.setInWorld?.(false);
    }, [plan, actor, camera]);
    return failed ? (
        <span className="fallback">{t("Enable WebGL to see the scene.")}</span>
    ) : (
        <canvas ref={canvas} data-grid-avatar={!!actor || undefined} />
    );
}
