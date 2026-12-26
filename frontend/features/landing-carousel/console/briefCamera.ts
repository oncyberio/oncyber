import { createRef } from "react";
import { gridPortrait } from "@features/world-builder/gridView";
import { motion, readyAt, phaseAt } from "./briefMachine";

export function createBriefCamera() {
    return {
        figure: createRef<HTMLDivElement>(),
        glass: createRef<HTMLDivElement>(),
        screen: createRef<HTMLDivElement>(),
        choices: createRef<HTMLElement>(),
        drawGrid: undefined as ((zoom: number) => void) | undefined,
        setInWorld: undefined as ((ready: boolean) => void) | undefined,
        avatarScale: 1,
        portrait: 0.8855,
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

// One silhouette crosses the rim. Its feet and height follow the projection
// of the grid's player until the world can take over at the end of the zoom.
export function moveToGlass(
    camera: BriefCamera,
    update: (elapsed: number) => void
) {
    const figure = camera.figure.current;
    const glass = camera.glass.current;
    const room = glass.parentElement;
    const stage = room.parentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let x = 0,
        y = 0,
        height = 0,
        aspect = 1,
        body = 1,
        frame = 0;
    camera.started = performance.now();

    function place(ms: number) {
        const { shade, glass: light, travel, zoom } = motion(ms);
        const menu = camera.choices.current;
        if (menu) menu.style.opacity = String(1 - shade);
        stage.style.setProperty("--shade", String(shade));
        figure.style.setProperty("--pool", String(shade * (1 - zoom)));
        glass.style.opacity = String(light);
        room.style.transform = `scale(${1 - 0.1 * zoom})`;
        const player = 1 + (camera.avatarScale - 1) * zoom;
        const target = gridPortrait(aspect, zoom, 1.8 * player);
        camera.drawGrid?.(zoom);
        const scale = (target.height * height) / (body * camera.portrait);
        const down = y + target.feet * height;
        figure.style.transform = `translate(${x * travel}px,${
            down * travel
        }px) scale(${1 + (scale - 1) * travel})`;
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
        y = glass.offsetTop - figure.offsetTop;
        height = glass.offsetHeight;
        aspect = glass.offsetWidth / height || 1;
        body = figure.offsetHeight || 1;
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
        figure.style.removeProperty("--pool");
    };
}
