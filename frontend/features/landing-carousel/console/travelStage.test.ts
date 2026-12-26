/** @jest-environment jsdom */
import { Object3D, PerspectiveCamera, Scene, Vector3 } from "three";
import {
    entryView,
    frameStage,
    liveStage,
    stageTime,
    warmTravelStage,
} from "./travelStage";
import { ALIGN_MS } from "./gameCrouch";
import * as partyTravel from "./partyTravel";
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
                .applyAxisAngle(
                    new Vector3(0, 1, 0),
                    entryView(w / h).avatarRotation
                )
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
test("the same clap cues the dissolve and orbit, then the pose locks while the halo keeps moving", () => {
    const before = stageTime(800),
        during = stageTime(1450),
        after = stageTime(3200);
    expect(before.time).toBeLessThan(TRAVEL_DISSOLVE_AT_MS);
    expect(before.halo).toBeLessThan(0);
    expect(before.dissolve).toBe(0);
    expect(during.halo).toBeGreaterThan(0);
    expect(during.dissolve).toBeGreaterThan(0);
    expect(during.dissolve).toBeLessThan(1);
    expect(after.time).toBe(TRAVEL_DEPARTURE_MS);
    expect(after.settled).toBe(true);
    expect(stageTime(4200).time).toBe(after.time);
    expect(stageTime(4200).halo - after.halo).toBeCloseTo(1000);
    expect(stageTime(400).isolate).toBeLessThan(1);
    expect(stageTime(400).time).toBeGreaterThan(600);
    expect(stageTime(2040).alignmentMs).toBeGreaterThan(0);
    expect(stageTime(2040).alignmentMs).toBeLessThan(ALIGN_MS);
    expect(after.alignmentMs).toBe(ALIGN_MS);
});

test.each([390 / 844, 16 / 9])(
    "the zoom leads into the clap, then the orbit carries through the bend at aspect %s",
    (aspect) => {
        const avatar = rig();
        const camera = new PerspectiveCamera();
        const sample = (ms: number) => {
            const step = stageTime(ms);
            frameStage(
                camera,
                avatar,
                { x: 0.75, y: 0.54, height: 0.52 },
                aspect,
                step.camera
            );
            camera.updateMatrixWorld();
            const top = new Vector3(0, avatar.height, 0).project(camera);
            const bottom = new Vector3().project(camera);
            return {
                height: (top.y - bottom.y) / 2,
                angle: Math.atan2(camera.position.x, camera.position.z),
                step,
            };
        };
        const arms = sample(520),
            clap = sample(1235),
            bend = sample(1840),
            landing = sample(2450);
        expect(arms.step.time).toBeGreaterThan(600);
        expect(clap.height).toBeGreaterThan(arms.height);
        expect(clap.angle).toBeGreaterThan(bend.angle);
        expect(bend.angle).toBeGreaterThan(0.08);
        expect(landing.angle).toBeCloseTo(0);
        expect(landing.step.settled).toBe(true);
        expect(camera.fov).toBeCloseTo(entryView(aspect).fov);
    }
);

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
function setup(startAt?: number) {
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
    const stage = liveStage(
        frame,
        canvas,
        rigged,
        Promise.resolve(pose),
        startAt
    ).mount(overlay);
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
        jest.advanceTimersByTime(1120);
        expect(draws).toHaveBeenCalledTimes(71);
        expect(wall.dispose).not.toHaveBeenCalled();
        jest.advanceTimersByTime(1600);
        expect(wall.dispose).toHaveBeenCalledTimes(1);
        draws.mockClear();
        jest.advanceTimersByTime(1000);
        expect(draws).not.toHaveBeenCalled();
        expect(rigged.resize).toHaveBeenCalledTimes(1);
        await stage.align();
        jest.advanceTimersByTime(500);
        expect(draws).not.toHaveBeenCalled();
        window.innerHeight = 1000;
        window.dispatchEvent(new Event("resize"));
        expect(draws).toHaveBeenCalledTimes(1);
        stage.dispose();
        owner.dispose();
        expect(wall.dispose).toHaveBeenCalledTimes(1);
    } finally {
        Object.assign(window, original);
    }
});

test.each([200, 400, 900])(
    "a party rig mounted %dms late recovers smoothly through the full sweep",
    async (delay) => {
        const { stage, owner, pose } = setup(performance.now() - delay);
        try {
            await Promise.resolve();
            jest.advanceTimersByTime(1008);
            const samples = pose.mock.calls.map(([time]) => time);
            expect(samples[0]).toBeLessThan(650);
            for (let i = 1; i < samples.length; i++) {
                expect(samples[i] - samples[i - 1]).toBeGreaterThan(0);
                expect(samples[i] - samples[i - 1]).toBeLessThan(50);
            }
            expect(samples.at(-1)).toBeCloseTo(
                stageTime(1008 + Math.min(delay, 400)).time
            );
        } finally {
            stage.dispose();
            owner.dispose();
        }
    }
);

test("a party recovers from a stalled frame without cutting straight to the clap", async () => {
    let draw: FrameRequestCallback;
    jest.mocked(window.requestAnimationFrame).mockImplementation((fn) => {
        draw = fn;
        return 0;
    });
    const start = performance.now();
    const { stage, owner, pose } = setup(start);
    try {
        await Promise.resolve();
        const paint = (t: number) => draw(start + t);
        for (let t = 16; t <= 512; t += 16) paint(t);
        paint(768);
        expect(pose.mock.calls.at(-1)[0]).toBeLessThan(stageTime(600).time);
        for (let t = 784; t <= 1728; t += 16) paint(t);
        expect(pose.mock.calls.at(-1)[0]).toBeCloseTo(stageTime(1728).time);
    } finally {
        stage.dispose();
        owner.dispose();
    }
});

test("the party holds the shared crouch until the game has painted, then the lens settles once", async () => {
    const draw = jest.fn(),
        restore = jest.fn();
    jest.spyOn(partyTravel, "takeParty").mockReturnValue({
        count: 1,
        feet: [new Vector3(-1.26, 0, -0.2)],
        draw,
        restore,
    });
    const { stage, owner, pose, rigged } = setup();
    await Promise.resolve();
    jest.advanceTimersByTime(3200);
    await stage.align();
    owner.dispose();
    const lens = jest.mocked(rigged.render).mock.lastCall[0];
    expect(lens.view.offsetX).not.toBe(0);
    expect(draw.mock.lastCall[5]).toBe(0);
    const count = draw.mock.calls.length;
    jest.advanceTimersByTime(7000);
    expect(draw.mock.calls).toHaveLength(count);
    expect(restore).not.toHaveBeenCalled();
    const finished = stage.reveal();
    jest.advanceTimersByTime(180);
    expect(draw.mock.lastCall[5]).toBeGreaterThan(0);
    expect(draw.mock.lastCall[5]).toBeLessThan(1);
    jest.advanceTimersByTime(300);
    await finished;
    expect(lens.view.offsetX).toBeCloseTo(0);
    expect(draw.mock.lastCall[5]).toBe(1);
    expect(
        pose.mock.calls.slice(-15).every(([, bend]) => bend === ALIGN_MS)
    ).toBe(true);
    stage.dispose();
    expect(restore).toHaveBeenCalledTimes(1);
});

test("a suspended tab cannot keep either side waiting for a frame", async () => {
    jest.mocked(window.requestAnimationFrame).mockReturnValue(0);
    const { stage, owner } = setup();
    const ready = jest.fn();
    const waiting = stage.align().then(ready);
    jest.advanceTimersByTime(3300);
    await waiting;
    expect(ready).toHaveBeenCalledTimes(1);
    await stage.align();
    stage.dispose();
    owner.dispose();
});

test("an interrupted animation cannot skip the bend or replay it on resize", async () => {
    let callback: FrameRequestCallback;
    jest.mocked(window.requestAnimationFrame).mockImplementation((fn) => {
        callback = fn;
        return 1;
    });
    const { stage, owner, pose } = setup();
    await Promise.resolve();
    for (let now = 16; now <= 1808; now += 16) callback(now);
    callback(2260);
    expect(pose.mock.calls.at(-1)[1]).toBeLessThan(ALIGN_MS / 3);
    for (let now = 2276; now <= 2900; now += 16) callback(now);
    await stage.align();
    window.dispatchEvent(new Event("resize"));
    expect(pose.mock.calls.at(-1)).toEqual([TRAVEL_DEPARTURE_MS, ALIGN_MS]);
    stage.dispose();
    owner.dispose();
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
            const ready = jest.fn();
            const aligned = stage.align().then(ready);
            jest.advanceTimersByTime(2050);
            await Promise.resolve();
            expect(ready).not.toHaveBeenCalled();
            expect(pose.mock.calls.at(-1)[1]).toBeGreaterThan(0);
            expect(pose.mock.calls.at(-1)[1]).toBeLessThan(ALIGN_MS);
            jest.advanceTimersByTime(400);
            await aligned;
            expect(pose.mock.calls.at(-1)).toEqual([
                TRAVEL_DEPARTURE_MS,
                ALIGN_MS,
            ]);
            const calls = pose.mock.calls.length;
            jest.advanceTimersByTime(3500);
            await stage.align();
            expect(ready).toHaveBeenCalledTimes(1);
            expect(pose).toHaveBeenCalledTimes(calls);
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
