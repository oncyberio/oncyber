import { createRef } from "react";
import { motion, readyAt, phaseAt } from "./briefMachine";

export function createBriefCamera() {
    return {
        figure: createRef<HTMLDivElement>(),
        glass: createRef<HTMLDivElement>(),
        closeup: createRef<HTMLDivElement>(),
        screen: createRef<HTMLDivElement>(),
        lens: createRef<HTMLCanvasElement>(),
        setInWorld: undefined as ((ready: boolean) => void) | undefined,
        started: 0,
        reduced: false,
        stride: undefined as typeof import("./walk.json") | undefined,
    };
}
export type BriefCamera = ReturnType<typeof createBriefCamera>;

export function crossing(camera: BriefCamera, now: number, still: boolean) {
    if (!camera || still || camera.reduced) return;
    const elapsed = now - camera.started;
    return elapsed < readyAt ? motion(elapsed) : undefined;
}

// Keep layout reads out of the frame loop. The figure and its magnification
// share a foot position, even if the phone rotates partway through the walk.
export function moveToGlass(
    camera: BriefCamera,
    update: (elapsed: number) => void
) {
    const figure = camera.figure.current;
    const glass = camera.glass.current;
    const closeup = camera.closeup.current;
    const room = glass.parentElement;
    const stage = room.parentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let x = 0,
        y = 0,
        scale = 1,
        frame = 0;
    camera.started = performance.now();

    function place(ms: number) {
        const { shade, glass: light, travel, zoom } = motion(ms);
        stage.style.setProperty("--shade", String(shade));
        glass.style.opacity = String(light);
        room.style.transform = `scale(${1 - 0.1 * zoom})`;
        const size = 1 + (scale - 1) * travel;
        figure.style.transform = `translate(${x * travel}px,${
            y * travel
        }px) scale(${size})`;
        closeup.style.transform = `translate(${x * (travel - 1)}px,${
            y * (travel - 1)
        }px) scale(${(1.2 * size) / scale})`;
    }

    const elapsed = (now: number) =>
        camera.reduced ? readyAt : Math.max(0, now - camera.started);
    let lastPhase = phaseAt(0);
    function tick(now: number) {
        const ms = elapsed(now);
        place(ms);
        if (lastPhase !== phaseAt(ms)) {
            lastPhase = phaseAt(ms);
            update(ms);
        }
        if (ms < readyAt) frame = requestAnimationFrame(tick);
    }
    function resize() {
        x = glass.offsetLeft + glass.offsetWidth / 2 - figure.offsetLeft;
        y = glass.offsetTop + closeup.offsetTop - figure.offsetTop;
        scale = (closeup.offsetHeight || 1) / (figure.offsetHeight || 1);
        place(elapsed(performance.now()));
    }
    function start() {
        cancelAnimationFrame(frame);
        // Never replay a completed walk if the preference changes.
        camera.reduced ||= reduced.matches;
        tick(performance.now());
    }
    const observer = new ResizeObserver(resize);
    observer.observe(glass);
    observer.observe(figure);
    resize();
    start();
    reduced.addEventListener("change", start);
    return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        reduced.removeEventListener("change", start);
        stage.style.removeProperty("--shade");
        room.style.removeProperty("transform");
        figure.style.removeProperty("transform");
    };
}

// Copy before returning the WebGL drawing buffer to the browser. The small
// canvas follows the figure behind the rounded clip, never the whole screen.
export function copyToGlass(camera: BriefCamera, source: HTMLCanvasElement) {
    const lens = camera?.lens.current;
    if (!lens || !source.width || !source.height) return;
    const context = lens.getContext("2d");
    if (!context) return;
    if (lens.width !== source.width || lens.height !== source.height) {
        lens.width = source.width;
        lens.height = source.height;
    }
    context.globalCompositeOperation = "copy";
    context.drawImage(source, 0, 0);
}
