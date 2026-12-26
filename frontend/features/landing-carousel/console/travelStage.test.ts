/** @jest-environment jsdom */
import { Object3D, PerspectiveCamera, Scene, Vector3 } from "three";
import {
    entryView,
    frameStage,
    liveStage,
    stageTime,
    warmTravelStage,
} from "./travelStage";
import * as travelWall from "./travelWall";
import { gameFigure, shareGameFigure, type GameFigure } from "./gameFigure";
import {
    TRAVEL_DISSOLVE_AT_MS,
    TRAVEL_DEPARTURE_MS,
} from "@features/lobby/worldTravelTiming";

function rig(): GameFigure {
    const model = new Object3D();
    const camera = new PerspectiveCamera(21, 0.58, 0.1, 30);
    camera.position.set(0, 1.19, 6.15);
    camera.lookAt(0, 1.04, 0);
    camera.updateMatrixWorld();
    model.rotation.y = Math.PI - 0.39;
    const scene = new Scene();
    scene.add(model);
    return {
        model,
        camera,
        scene,
        height: 1.94,
        resize: jest.fn(),
        render: jest.fn(),
        idle: jest.fn(),
        prepare: async () => jest.fn(),
    };
}
test.each([
    [1440, 900, 0.84, 0.55, 0.76],
    [390, 844, 0.52, 0.39, 0.38],
])(
    "first live frame projects the same shoes, head and hands at %i by %i",
    (w, h, x, y, height) => {
        const avatar = rig();
        const camera = new PerspectiveCamera();
        frameStage(camera, avatar, { x, y, height }, w / h, 0);
        camera.updateMatrixWorld();
        for (const point of [
            new Vector3(0, 0, 0),
            new Vector3(0, 1.94, 0),
            new Vector3(0.32, 0.82, -0.14),
        ]) {
            const before = point
                .clone()
                .applyEuler(avatar.model.rotation)
                .project(avatar.camera);
            const after = point
                .clone()
                .applyAxisAngle(new Vector3(0, 1, 0), Math.PI)
                .project(camera);
            expect((after.x + 1) / 2).toBeCloseTo(
                x + (before.x * height * 0.58 * h) / w / 2,
                5
            );
            expect((1 - after.y) / 2).toBeCloseTo(
                y - (before.y * height) / 2,
                5
            );
        }
    }
);
test("the settled camera matches what the game receives in avatar units", () => {
    const avatar = rig(),
        camera = new PerspectiveCamera(),
        view = entryView();
    frameStage(camera, avatar, { x: 0.88, y: 0.39, height: 0.5 }, 16 / 9, 1);
    const ratio = view.avatarHeight / avatar.height;
    const pos = camera.position.clone().multiplyScalar(ratio);
    expect(pos.z).toBeCloseTo(view.cameraOffset.z);
    expect(pos.y).toBeCloseTo(view.cameraOffset.y);
    expect(pos.y + pos.z * Math.tan(camera.rotation.x)).toBeCloseTo(
        view.cameraTargetOffset.y
    );
    expect(camera.fov).toEqual(view.fov);
    expect(camera.view?.offsetX).toBeCloseTo(0);
});
test("the same clap cues the dissolve and orbit, and the hold loops at native speed", () => {
    const before = stageTime(800),
        during = stageTime(1550),
        after = stageTime(3200);
    expect(before.time).toBeLessThan(TRAVEL_DISSOLVE_AT_MS);
    expect(before.halo).toBeLessThan(0);
    expect(before.dissolve).toBe(0);
    expect(during.halo).toBeGreaterThan(0);
    expect(during.dissolve).toBeGreaterThan(0);
    expect(during.dissolve).toBeLessThan(1);
    expect(after.time).toBeGreaterThan(TRAVEL_DEPARTURE_MS);
    expect(after.settled).toBe(true);
    expect(stageTime(4200).time - after.time).toBeCloseTo(1000);
});

beforeEach(() => {
    jest.useFakeTimers();
    // Jest 27 passes the fake wall clock to rAF. Use browser time instead.
    const raf = window.requestAnimationFrame;
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((tick) =>
        raf(() => tick(performance.now()))
    );
    window.matchMedia = jest.fn().mockReturnValue({ matches: false });
});
afterEach(() => {
    document.body.replaceChildren();
    jest.restoreAllMocks();
    jest.useRealTimers();
});
function setup() {
    const canvas = document.createElement("canvas"),
        rigged = rig(),
        frame = document.createElement("div"),
        overlay = document.createElement("div");
    frame.setAttribute("data-console-figure", "");
    frame.append(canvas);
    document.body.append(frame, overlay);
    jest.spyOn(frame, "getBoundingClientRect").mockReturnValue({
        x: 290,
        y: 95,
        width: 350,
        height: 600,
    } as DOMRect);
    const resume = jest.fn(),
        destroy = jest.fn(),
        pose = jest.fn();
    const owner = shareGameFigure(
        canvas,
        () => rigged,
        jest.fn(),
        resume,
        destroy
    );
    const stage = liveStage(frame, canvas, rigged, Promise.resolve(pose)).mount(
        overlay
    );
    return {
        canvas,
        rigged,
        frame,
        overlay,
        resume,
        destroy,
        pose,
        owner,
        stage,
    };
}

test("warmup generates the fixed images without a canvas or repeat work at Play", () => {
    const context = jest.spyOn(HTMLCanvasElement.prototype, "getContext");
    warmTravelStage();
    expect(context).not.toHaveBeenCalled();
    const exp = jest.spyOn(Math, "exp");
    const hypot = jest.spyOn(Math, "hypot");
    warmTravelStage();
    const { stage, owner } = setup();
    expect(exp).not.toHaveBeenCalled();
    expect(hypot.mock.calls.length).toBeLessThan(10);
    stage.dispose();
    owner.dispose();
});

test("bounded drawing buffer, full-speed movement and no cover texture left during the wait", async () => {
    const original = { innerWidth, innerHeight, devicePixelRatio };
    const wall = { dispose: jest.fn(), update: jest.fn() };
    jest.spyOn(travelWall, "createTravelWall").mockReturnValue(wall);
    Object.assign(window, {
        innerWidth: 2048,
        innerHeight: 2048,
        devicePixelRatio: 2,
    });
    try {
        const { rigged, stage, owner } = setup();
        const draws = jest.mocked(rigged.render);
        expect(rigged.resize).toHaveBeenCalledWith(1138, 1138);
        jest.advanceTimersByTime(1600);
        expect(draws).toHaveBeenCalledTimes(101);
        expect(wall.dispose).not.toHaveBeenCalled();
        jest.advanceTimersByTime(1600);
        expect(wall.dispose).toHaveBeenCalledTimes(1);
        draws.mockClear();
        jest.advanceTimersByTime(1000);
        expect(draws.mock.calls.length).toBeGreaterThanOrEqual(29);
        expect(draws.mock.calls.length).toBeLessThanOrEqual(31);
        expect(rigged.resize).toHaveBeenCalledTimes(1);
        draws.mockClear();
        const aligned = stage.align();
        jest.advanceTimersByTime(350);
        await aligned;
        expect(draws.mock.calls.length).toBeGreaterThanOrEqual(20);
        draws.mockClear();
        jest.advanceTimersByTime(500);
        expect(draws).not.toHaveBeenCalled();
        stage.dispose();
        owner.dispose();
        expect(wall.dispose).toHaveBeenCalledTimes(1);
    } finally {
        Object.assign(window, original);
    }
});

test.each(["lost context", "failed draw"])(
    "a %s releases the retired renderer and unblocks game entry immediately",
    async (failure) => {
        const { canvas, rigged, frame, owner, stage, destroy } = setup();
        frame.remove();
        owner.dispose();
        const aligned = stage.align();
        if (failure === "lost context")
            canvas.dispatchEvent(new Event("webglcontextlost"));
        else {
            jest.mocked(rigged.render).mockImplementationOnce(() => {
                throw new Error("renderer unavailable");
            });
            jest.advanceTimersByTime(16);
        }
        expect(owner.held).toBe(false);
        expect(rigged.scene.children).toEqual([rigged.model]);
        expect(jest.getTimerCount()).toBe(0);
        await aligned;
        await stage.align();
        stage.dispose();
        expect(destroy).toHaveBeenCalledTimes(1);
    }
);

test.each([true, false])(
    "the original renderer survives the route and is only released once (cancel=%s)",
    async (cancel) => {
        const {
            canvas,
            rigged,
            frame,
            overlay,
            resume,
            destroy,
            pose,
            owner,
            stage,
        } = setup();
        expect(overlay.firstChild).toBe(canvas);
        expect(owner.held).toBe(true);
        expect(gameFigure(canvas)?.claim()).toBeUndefined();
        const rendered = jest.mocked(rigged.render);
        await Promise.resolve();
        if (!cancel) {
            frame.remove();
            owner.dispose();
            expect(destroy).not.toHaveBeenCalled();
            jest.advanceTimersByTime(3100);
            // The entire loading hold uses the unmodified lobby pose.
            expect(pose.mock.calls.at(-1)[1]).toBe(0);
            jest.advanceTimersByTime(1550);
            expect(pose.mock.calls.at(-1)[1]).toBe(0);
            const aligned = stage.align();
            jest.advanceTimersByTime(170);
            expect(pose.mock.calls.at(-1)[1]).toBeGreaterThan(0);
            jest.advanceTimersByTime(200);
            await aligned;
            expect(pose.mock.calls.at(-1)[1]).toBeGreaterThanOrEqual(320);
            expect(pose).toHaveBeenCalled();
            expect(rendered.mock.calls.length).toBeGreaterThan(20);
        }
        stage.dispose();
        stage.dispose();
        if (cancel) expect(frame.firstChild).toBe(canvas);
        expect(resume).toHaveBeenCalledTimes(cancel ? 1 : 0);
        expect(destroy).toHaveBeenCalledTimes(cancel ? 0 : 1);
        expect(rigged.scene.children).toEqual([rigged.model]);
        const count = rendered.mock.calls.length;
        jest.advanceTimersByTime(100);
        expect(rendered).toHaveBeenCalledTimes(count);
        owner.dispose();
        expect(destroy).toHaveBeenCalledTimes(1);
    }
);
