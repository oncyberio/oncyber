/** @jest-environment jsdom */
import { createBriefCamera, moveToGlass } from "./briefCamera";
import { readyAt } from "./briefMachine";
import { gridPortrait } from "@features/world-builder/gridView";

const original = {
    matchMedia: window.matchMedia,
    ResizeObserver: window.ResizeObserver,
    requestAnimationFrame: window.requestAnimationFrame,
    cancelAnimationFrame: window.cancelAnimationFrame,
};
afterEach(() => Object.assign(window, original));

function setup(reduced = false) {
    const camera = createBriefCamera();
    const stage = document.createElement("div");
    const room = document.createElement("div");
    const figure = document.createElement("div");
    const glass = document.createElement("div");
    const choices = document.createElement("section");
    stage.appendChild(room);
    room.append(figure, glass);
    Object.assign(camera.figure, { current: figure });
    Object.assign(camera.glass, { current: glass });
    Object.assign(camera.choices, { current: choices });
    Object.defineProperties(figure, {
        offsetLeft: { value: 1200 },
        offsetTop: { value: 700 },
        offsetHeight: { value: 640 },
    });
    Object.defineProperties(glass, {
        offsetLeft: { value: 70 },
        offsetTop: { value: 110 },
        offsetWidth: { value: 800 },
        offsetHeight: { value: 660 },
    });
    let frame: FrameRequestCallback;
    const update = jest.fn();
    Object.assign(window, {
        matchMedia: () => ({
            matches: reduced,
            addEventListener() {},
            removeEventListener() {},
        }),
        ResizeObserver: class {
            observe() {}
            disconnect() {}
        },
        requestAnimationFrame: (fn: FrameRequestCallback) => {
            frame = fn;
            return 1;
        },
        cancelAnimationFrame: () => {
            frame = undefined;
        },
    });
    const stop = moveToGlass(camera, update);
    return {
        camera,
        stage,
        room,
        figure,
        glass,
        choices,
        update,
        stop,
        step: (ms: number) => frame?.(camera.started + ms),
    };
}

test("lights and choices fade together, even while the floor loads", () => {
    const { camera, stage, figure, choices, step, stop } = setup();
    step(150);
    expect(+stage.style.getPropertyValue("--shade")).toBeCloseTo(0.5);
    expect(+choices.style.opacity).toBeCloseTo(0.5);
    step(300);
    expect(+choices.style.opacity).toBe(0);
    step(2140);
    const halfway = figure.style.transform;
    camera.drawGrid = jest.fn();
    step(2140);
    expect(figure.style.transform).toBe(halfway);
    expect(camera.drawGrid).toHaveBeenCalledWith(expect.any(Number));
    step(readyAt);
    const { height } = gridPortrait(800 / 660, 1, 1.8);
    const scale = Number(figure.style.transform.match(/scale\((.+)\)/)[1]);
    expect(scale * 640 * camera.portrait).toBeCloseTo(height * 660);
    stop();
    expect(figure.style.transform).toBe("");
    expect(stage.style.getPropertyValue("--shade")).toBe("");
});

test("reduced motion skips directly to the grid and never replays", () => {
    const { step, update, stage, choices, stop } = setup(true);
    expect(+stage.style.getPropertyValue("--shade")).toBe(1);
    expect(+choices.style.opacity).toBe(0);
    step(100);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(readyAt);
    stop();
});
