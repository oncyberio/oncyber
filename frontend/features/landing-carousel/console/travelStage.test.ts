/** @jest-environment jsdom */
import {
    Object3D,
    PerspectiveCamera,
    Scene,
    Vector3,
    type Mesh,
    type MeshBasicMaterial,
} from "three";
import {
    entryView,
    gameEntryView,
    frameStage,
    liveStage,
    stageTime,
    warmTravelStage,
    pullBack,
} from "./travelStage";
import { arrivalLight } from "./arrivalLight";
import { ALIGN_MS } from "./gameCrouch";
import { partyStage, feetAt } from "./partyStage";
import type { LobbyAvatar } from "@features/lobby/webgpu/avatarAdapter";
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
    frameStage(
        camera,
        avatar,
        { x: 0.88, y: 0.39, height: 0.5 },
        16 / 9,
        1,
        0,
        1
    );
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
test("the authored wind-up starts on the push, with one clap cue and a moving crouch until reveal", () => {
    expect(stageTime(339).time).toBeLessThan(600);
    expect(stageTime(341).time).toBeGreaterThan(600);
    for (let ms = 0; ms < 3100; ms += 10)
        expect(stageTime(ms + 10).time).toBeGreaterThan(stageTime(ms).time);
    expect(stageTime(760).isolate).toBeLessThan(1);
    expect(stageTime(1717).time).toBeLessThan(TRAVEL_DISSOLVE_AT_MS);
    expect(stageTime(1717).halo).toBeLessThan(0);
    expect(stageTime(1717).dissolve).toBe(0);
    expect(stageTime(1719).halo).toBeGreaterThan(0);
    expect(stageTime(1719).dissolve).toBeGreaterThan(0);
    expect(stageTime(2150).dissolve).toBeLessThan(1);
    expect(stageTime(2240).dissolve).toBe(1);
    expect(stageTime(2960).settled).toBe(false);
    expect(stageTime(2980).settled).toBe(true);
    expect(stageTime(3200).time).toBeGreaterThan(TRAVEL_DEPARTURE_MS);
    expect(stageTime(4200).time - stageTime(3200).time).toBeCloseTo(1000);
    expect(stageTime(4200).halo - stageTime(3200).halo).toBeCloseTo(1000);
    expect(stageTime(4200).alignmentMs).toBe(0);
    expect(stageTime(4200, 0.5).alignmentMs).toBe(ALIGN_MS / 2);
    expect(stageTime(4200, 1).alignmentMs).toBe(ALIGN_MS);
});

test.each([390 / 844, 16 / 9])(
    "the same physical camera carries two visitors into the widening game view at %s",
    (aspect) => {
        const avatar = rig(),
            lens = new PerspectiveCamera();
        const framing = entryView(aspect, 1);
        frameStage(
            lens,
            avatar,
            { x: 0.8, y: 0.52, height: 0.68 },
            aspect,
            1,
            1,
            1,
            1200
        );
        const end = lens.position.clone();
        expect(lens.fov).toBeCloseTo(framing.fov);
        expect(end.x).toBeCloseTo(
            (framing.cameraOffset.x * avatar.height) / 1.8
        );
        pullBack(lens, avatar.height, aspect, 1, 0);
        expect(end.distanceTo(lens.position)).toBeLessThan(1e-6);
        const target = new Vector3(
            end.x,
            (framing.cameraTargetOffset.y * avatar.height) / 1.8,
            0
        );
        for (const ms of [70, 350, 525, 700]) {
            pullBack(lens, avatar.height, aspect, 1, ms);
            const u = ms / 700;
            expect(
                lens.position.distanceTo(target) / end.distanceTo(target)
            ).toBeCloseTo(1 + 0.32 * u * u * (3 - 2 * u), 6);
            expect(lens.position.y).toBeGreaterThan(end.y);
            expect(lens.fov).toBeCloseTo(framing.fov);
        }
    }
);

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
        const arms = sample(800),
            clap = sample(1718),
            bend = sample(2440),
            landing = sample(3320);
        expect(arms.step.time).toBeGreaterThan(600);
        expect(clap.height).toBeGreaterThan(arms.height);
        expect(clap.angle).toBeGreaterThan(bend.angle);
        expect(bend.angle).toBeGreaterThan(0.08);
        expect(landing.angle).toBeLessThan(bend.angle);
        expect(landing.angle).toBeGreaterThan(0);
        expect(landing.step.settled).toBe(true);
        expect(camera.fov).toBeCloseTo(entryView(aspect).fov, 4);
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
function setup(startAt?: number, together = false) {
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
    const light = arrivalLight(rigged.model);
    const stage = liveStage(
        frame,
        canvas,
        rigged,
        Promise.resolve(pose),
        startAt,
        together ? "hoop3000" : undefined
    ).mount(overlay);
    return {
        canvas,
        rigged,
        light,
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

test("bounded drawing buffer and live floor through a slower game load", async () => {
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
        jest.advanceTimersByTime(2400);
        expect(wall.update.mock.lastCall[0]).toBe(1);
        expect(wall.dispose).not.toHaveBeenCalled();
        draws.mockClear();
        jest.advanceTimersByTime(1000);
        expect(draws.mock.calls.length).toBeGreaterThan(20);
        expect(draws.mock.calls.length).toBeLessThan(34);
        expect(rigged.resize).toHaveBeenCalledTimes(1);
        await stage.align();
        window.innerHeight = 1000;
        jest.advanceTimersByTime(64);
        expect(rigged.resize).toHaveBeenCalledTimes(2);
        const opening = stage.reveal();
        jest.advanceTimersByTime(600);
        await opening;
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
        for (let t = 16; t <= 912; t += 16) paint(t);
        paint(1168);
        expect(pose.mock.calls.at(-1)[0]).toBeLessThan(stageTime(1000).time);
        for (let t = 1184; t <= 2128; t += 16) paint(t);
        expect(pose.mock.calls.at(-1)[0]).toBeCloseTo(stageTime(2128).time);
    } finally {
        stage.dispose();
        owner.dispose();
    }
});

test("a game without Home support never replaces the party crouch or pulls away from its fixed camera", async () => {
    const draw = jest.fn(),
        restore = jest.fn();
    jest.spyOn(partyTravel, "takeParty").mockReturnValue({
        count: 1,
        framing: undefined,
        feet: [new Vector3(-1.46, 0, 0.16)],
        roots: [],
        draw,
        restore,
    });
    const { stage, owner, pose, rigged } = setup(0, true);
    await Promise.resolve();
    jest.advanceTimersByTime(3200);
    await stage.align();
    owner.dispose();
    const lens = jest.mocked(rigged.render).mock.lastCall[0];
    const from = lens.position.clone();
    const count = draw.mock.calls.length;
    jest.advanceTimersByTime(7000);
    expect(draw.mock.calls.length).toBeGreaterThan(count + 100);
    expect(from.distanceTo(lens.position)).toBeGreaterThan(0.1);
    expect(pose.mock.lastCall[1]).toBe(0);
    expect(restore).not.toHaveBeenCalled();
    const finished = stage.reveal();
    expect(stage.reveal()).toBe(finished);
    jest.advanceTimersByTime(200);
    expect(draw.mock.lastCall[3]).toBe(0);
    jest.advanceTimersByTime(400);
    await finished;
    expect(draw.mock.lastCall[5]).toBe(0);
    expect(pose.mock.lastCall[1]).toBe(0);
    const z = lens.position.z;
    const lifted = stage.rise();
    expect(rigged.model.visible).toBe(true);
    const last = pose.mock.lastCall[0];
    jest.advanceTimersByTime(350);
    expect(draw.mock.lastCall[3]).toBeLessThan(-300);
    expect(draw.mock.lastCall[3]).toBe(pose.mock.lastCall[1]);
    expect(draw.mock.lastCall[5]).toBe(0);
    expect(pose.mock.lastCall[0]).toBe(last);
    expect(lens.position.z).toBeCloseTo(z, 6);
    jest.advanceTimersByTime(400);
    expect(pose.mock.lastCall[1]).toBe(-700);
    expect(draw.mock.lastCall[3]).toBe(-700);
    expect(draw.mock.lastCall[5]).toBe(0);
    expect(rigged.model.visible).toBe(true);
    expect(pose.mock.calls.every(([, a]) => a <= 0)).toBe(true);
    expect(draw.mock.calls.every((call) => call[3] <= 0)).toBe(true);
    jest.advanceTimersByTime(300);
    await lifted;
    stage.dispose();
    expect(rigged.model.visible).toBe(true);
    expect(restore).toHaveBeenCalledTimes(1);
});

// The cover color uses an alpha channel while the live game comes into focus.
function coverAlpha(overlay: HTMLElement) {
    const color = overlay.style.backgroundColor;
    expect(color).toMatch(/^rgba?\(/);
    return Number(color.slice(0, -1).split(",")[3] ?? 1);
}

test("older sports reveal the live world during the single Home rise and uncover the native rig at standing", async () => {
    const { stage, overlay, pose, rigged, light, owner } = setup(
        undefined,
        true
    );
    await Promise.resolve();
    jest.advanceTimersByTime(4100);
    const focused = stage.reveal();
    jest.advanceTimersByTime(550);
    await focused;
    const shade = overlay.querySelector("div");
    expect(shade).not.toBeNull();
    expect(coverAlpha(overlay)).toBeGreaterThan(0.8);
    expect(coverAlpha(overlay)).toBeLessThan(1);
    const lifted = stage.rise();
    const last = pose.mock.lastCall[0];
    const allowInput = jest.fn();
    void stage.standing.then(allowInput);
    jest.advanceTimersByTime(375);
    await Promise.resolve();
    expect(allowInput).not.toHaveBeenCalled();
    expect(coverAlpha(overlay)).toBeGreaterThan(0);
    expect(coverAlpha(overlay)).toBeLessThan(0.2);
    expect(shade.style.opacity).toBe("");
    expect(pose.mock.lastCall[0]).toBe(last);
    expect(pose.mock.lastCall[1]).toBeLessThan(-340);
    expect(pose.mock.lastCall[1]).toBeGreaterThan(-380);
    expect(rigged.model.visible).toBe(true);
    expect(light.beam.w).toBeGreaterThan(0);
    jest.advanceTimersByTime(220);
    expect(coverAlpha(overlay)).toBe(0);
    expect(pose.mock.lastCall[1]).toBeGreaterThan(-700);
    expect(rigged.scene.getObjectByName("home-travel-floor")?.visible).toBe(
        false
    );
    jest.advanceTimersByTime(150);
    await Promise.resolve();
    expect(allowInput).toHaveBeenCalledTimes(1);
    expect(shade.style.opacity).toBe("");
    expect(pose.mock.lastCall[1]).toBe(-700);
    expect(light.beam.w).toBe(1);
    jest.advanceTimersByTime(100);
    expect(Number(shade.style.opacity)).toBeGreaterThan(0);
    expect(Number(shade.style.opacity)).toBeLessThan(1);
    jest.advanceTimersByTime(195);
    await lifted;
    expect(shade.style.opacity).toBe("0");
    expect(pose.mock.calls.every(([, a]) => a <= 0)).toBe(true);
    stage.dispose();
    owner.dispose();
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
    const finish = stage.reveal();
    for (let now = 2916; now < 4800; now += 16) callback(now);
    await finish;
    const times = pose.mock.calls.map(([t]) => t);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(pose.mock.lastCall[1]).toBe(ALIGN_MS);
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
            expect(pose.mock.lastCall[1]).toBe(0);
            jest.advanceTimersByTime(400);
            await aligned;
            expect(pose.mock.lastCall[0]).toBeLessThan(TRAVEL_DEPARTURE_MS);
            const finished = stage.reveal();
            jest.advanceTimersByTime(1600);
            await finished;
            expect(pose.mock.lastCall[1]).toBe(ALIGN_MS);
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

test.each([390 / 844, 16 / 9])(
    "a fuller party keeps its front and back rows inside the game view at %s",
    (aspect) => {
        const avatar = rig();
        const lens = new PerspectiveCamera();
        const portrait = { x: 0.8, y: 0.5, height: 0.6 };
        for (const count of [2, 3, 4, 7, 10]) {
            frameStage(lens, avatar, portrait, aspect, 1, count, 1);
            lens.updateMatrixWorld(true);
            const positions = new Set<string>();
            for (let i = 0; i < count; i++) {
                const { across, back } = partyTravel.partyMark(i, count);
                positions.add([across, back].join(","));
                for (const side of [-0.2, 0.2]) {
                    for (const y of [0, 1]) {
                        const p = new Vector3(side - across, y, -back)
                            .multiplyScalar(avatar.height)
                            .project(lens);
                        expect(Math.abs(p.x)).toBeLessThan(1);
                        expect(Math.abs(p.y)).toBeLessThan(1);
                    }
                }
            }
            expect(positions.size).toBe(count);
        }
    }
);

test("other destinations return to the solo camera as companions fade", () => {
    const avatar = rig();
    const lens = new PerspectiveCamera();
    frameStage(
        lens,
        avatar,
        { x: 0.8, y: 0.5, height: 0.6 },
        16 / 9,
        1,
        1,
        1,
        50,
        0
    );
    expect(lens.position.x).toBeCloseTo(0);
    expect(lens.fov).toBeCloseTo(entryView().fov);
});

test.each([false, true])(
    "a confirmed Home arrival keeps one pose through reveal and rise (party=%s)",
    async (party) => {
        const draw = jest.fn();
        if (party)
            jest.spyOn(partyTravel, "takeParty").mockReturnValue({
                count: 1,
                framing: undefined,
                feet: [new Vector3(-1.46, 0, 0.16)],
                roots: [],
                draw,
                restore: jest.fn(),
            });
        const { stage, owner, rigged, pose, overlay, light } = setup(0, true);
        await Promise.resolve();
        jest.advanceTimersByTime(4180);
        await stage.align();
        const hold = stage.keepAvatar();
        const floor = rigged.scene.getObjectByName("home-travel-floor") as Mesh;
        const surface = floor.material as MeshBasicMaterial;
        const aligned = stage.reveal();
        jest.advanceTimersByTime(275);
        expect(surface.opacity).toBeCloseTo(1);
        expect(overlay.querySelector("div")).toBeNull();
        expect(light.beam.w).toBe(0);
        jest.advanceTimersByTime(175);
        expect(surface.opacity).toBeLessThan(0.98);
        expect(surface.opacity).toBeGreaterThan(0.88);
        const shade = overlay.querySelector("div");
        expect(shade).not.toBeNull();
        jest.advanceTimersByTime(100);
        await aligned;
        expect(pose.mock.calls.every(([, a]) => a === 0)).toBe(true);
        const last = pose.mock.lastCall[0];
        const settled = jest.fn();

        const rings = rigged.scene.children.filter(
            (node): node is Mesh =>
                (node as Mesh).geometry?.type === "RingGeometry"
        );
        expect(rings).toHaveLength(party ? 2 : 1);
        const strength = (node: Mesh) =>
            (node.material as MeshBasicMaterial).opacity;
        const beforeRise = surface.opacity;
        expect(light.beam.w).toBeGreaterThan(0);
        expect(light.beam.w).toBeLessThan(0.2);
        expect(beforeRise).toBeGreaterThan(0.8);
        expect(beforeRise).toBeLessThan(0.9);
        const rising = hold.rise().then(settled);
        expect(overlay.querySelectorAll("div")).toHaveLength(1);
        expect(overlay.querySelector("div")).toBe(shade);
        expect(surface.opacity).toBeCloseTo(beforeRise);
        for (const ring of rings)
            expect(strength(ring)).toBeCloseTo(0.34 * beforeRise);
        expect(rigged.model.visible).toBe(true);
        jest.advanceTimersByTime(330);
        expect(surface.opacity).toBeGreaterThan(0.2);
        expect(light.beam.w).toBeGreaterThan(0.58);
        expect(light.beam.w).toBeLessThan(0.8);
        expect(surface.opacity).toBeLessThan(0.32);
        for (const ring of rings) {
            expect(ring.visible).toBe(true);
            expect(strength(ring)).toBeCloseTo(0.34 * surface.opacity);
            for (const child of ring.children)
                expect(strength(child as Mesh)).toBeCloseTo(surface.opacity);
        }
        expect(pose.mock.lastCall[0]).toBe(last);
        expect(pose.mock.lastCall[1]).toBeLessThan(-300);
        expect(pose.mock.lastCall[1]).toBeGreaterThan(-350);
        expect(coverAlpha(overlay)).toBeGreaterThan(0);
        expect(coverAlpha(overlay)).toBeLessThan(0.25);
        if (party) {
            expect(draw.mock.lastCall[2]).toBe(last);
            expect(draw.mock.lastCall[3]).toBe(pose.mock.lastCall[1]);
        }
        jest.advanceTimersByTime(260);
        expect(coverAlpha(overlay)).toBe(0);
        expect(floor.visible).toBe(false);
        expect(pose.mock.lastCall[1]).toBeGreaterThan(-700);
        jest.advanceTimersByTime(170);
        await Promise.resolve();
        expect(settled).not.toHaveBeenCalled();
        expect(surface.opacity).toBe(0);
        expect(floor.visible).toBe(false);
        for (const ring of rings) expect(ring.visible).toBe(false);
        expect(pose.mock.lastCall[1]).toBe(-700);
        const lens = jest.mocked(rigged.render).mock.lastCall[0];
        const view = gameEntryView(innerWidth / innerHeight, party ? 1 : 0);
        const height =
            (rigged.height * view.cameraTargetOffset.y) / view.avatarHeight;
        const direction = lens.getWorldDirection(new Vector3());
        expect(
            lens.position.y - (lens.position.z * direction.y) / direction.z
        ).toBeCloseTo(height, 6);
        expect(pose.mock.calls.every(([, a]) => a <= 0)).toBe(true);
        if (party)
            expect(draw.mock.calls.every((call) => call[5] === 0)).toBe(true);
        expect(light.beam.w).toBe(1);
        hold.standing();
        await rising;
        expect(settled).toHaveBeenCalledTimes(1);
        stage.dispose();
        expect(light.beam.w).toBe(0);
        owner.dispose();
    }
);

test.each([
    [1280, 720],
    [390, 844],
    [1024, 768],
    [896, 414],
])(
    "a pair stays on its original marks as the lens approaches from Home at %i by %i",
    (width, height) => {
        const screen = { innerWidth, innerHeight };
        Object.assign(window, { innerWidth: width, innerHeight: height });
        const host = document.createElement("div"),
            overlay = document.createElement("div");
        host.innerHTML = "<canvas data-party-figures></canvas><div></div>";
        const node = host.querySelector("div")!;
        const canvas = host.querySelector("canvas")!;
        const [lead, friend] = partyStage({
            width,
            height,
            people: 2,
            marker: true,
        }).people;
        function rect(p: typeof lead) {
            return {
                left: p.x - 0.29 * p.body,
                top: p.feet - feetAt * p.body,
                width: 0.58 * p.body,
                height: p.body,
            } as DOMRect;
        }
        node.getBoundingClientRect = () => rect(friend);
        const root = new Object3D();
        const avatar = rig(),
            eye = new PerspectiveCamera();
        avatar.height = 2.02;
        partyTravel.partyPreviews.set(canvas, () => ({
            members: [
                {
                    actor: {
                        root,
                        height: 1.8,
                        update: jest.fn(),
                    } as unknown as LobbyAvatar,
                    node,
                    pose: jest.fn(),
                },
            ],
            restore: jest.fn(),
            render: jest.fn(),
        }));
        const portrait = {
            x: lead.x / width,
            y: (lead.feet - lead.body * (feetAt - 0.5)) / height,
            height: lead.body / height,
        };
        try {
            const party = partyTravel.takeParty(
                host,
                overlay,
                rect(lead),
                avatar.height,
                avatar.camera
            )!;
            const mark = new Vector3(
                -partyTravel.PAIR_GAP * avatar.height,
                0,
                partyTravel.PAIR_Z * avatar.height
            );

            let lastHeading = Math.PI;
            const checkHeading = () => {
                const look = eye.getWorldDirection(new Vector3());
                const heading = Math.atan2(-look.x, -look.z);
                expect(heading).toBeGreaterThanOrEqual(-1e-6);
                expect(heading).toBeLessThanOrEqual(lastHeading + 1e-6);
                lastHeading = heading;
            };
            let maxPitch = 0,
                lastHeadingSpeed = 0;
            for (let ms = 0; ms <= 3340; ms += 40) {
                const step = stageTime(ms);
                frameStage(
                    eye,
                    avatar,
                    portrait,
                    width / height,
                    step.camera,
                    1,
                    0,
                    0,
                    1,
                    party.framing
                );
                eye.updateMatrixWorld();

                const visible =
                    (new Vector3(0, avatar.height, 0).project(eye).y -
                        new Vector3().project(eye).y) /
                    2;
                const other = party.draw(
                    eye,
                    entryView().avatarRotation,
                    step.time,
                    0,
                    ms / 1480,
                    0,
                    16,
                    width,
                    height
                )!;
                expect(root.position.distanceTo(mark)).toBeLessThan(1e-6);
                expect(root.scale.x).toBeCloseTo(avatar.height / 1.8, 6);
                if (ms === 0) {
                    const origin = new Vector3().project(eye);
                    expect(((origin.x + 1) * width) / 2).toBeCloseTo(lead.x, 3);
                    expect(((1 - origin.y) * height) / 2).toBeCloseTo(
                        lead.feet,
                        3
                    );
                    expect(visible).toBeCloseTo(
                        (lead.body * 0.8855) / height,
                        5
                    );
                    // Rebuilding the projection must also work on WebGPU.
                    other.updateProjectionMatrix();
                    const foot = mark.clone().project(other);
                    expect(((foot.x + 1) * width) / 2).toBeCloseTo(friend.x, 3);
                    expect(((1 - foot.y) * height) / 2).toBeCloseTo(
                        friend.feet,
                        3
                    );
                    // A shared horizontal bearing supplies the separation.
                    expect(
                        (Math.abs(foot.x - mark.clone().project(eye).x) *
                            width) /
                            2
                    ).toBeLessThan(2);
                }
                // The camera is free to sweep across the screen. The shoes
                // and floor must project together throughout the whole move.
                expect(other).toBe(eye);
                expect(root.rotation.y).toBeCloseTo(
                    entryView().avatarRotation + 0.14,
                    6
                );
                const feet = root.position.clone().project(other);
                const floor = mark.clone().project(eye);
                expect(feet.distanceTo(floor)).toBeLessThan(1e-6);
                const before = lastHeading;
                checkHeading();
                if (ms) {
                    const speed = (before - lastHeading) * 25;
                    expect(speed).toBeLessThan(0.85);
                    expect(Math.abs(speed - lastHeadingSpeed)).toBeLessThan(
                        0.065
                    );
                    lastHeadingSpeed = speed;
                }
                const elevation = -Math.asin(
                    eye.getWorldDirection(new Vector3()).y
                );
                maxPitch = Math.max(maxPitch, elevation);
                for (const p of [mark, new Vector3()]) {
                    const foot = p.clone().project(eye);
                    const top = p
                        .clone()
                        .add(new Vector3(0, avatar.height, 0))
                        .project(eye);
                    expect(Math.abs(foot.x)).toBeLessThan(1);
                    expect(Math.abs(foot.y)).toBeLessThan(1);
                    expect(Math.abs(top.x)).toBeLessThan(1);
                    expect(Math.abs(top.y)).toBeLessThan(1);
                }
            }
            // Even a late game load mustn't push the lens past straight ahead.
            for (let elapsed = 0; elapsed <= 3500; elapsed += 50) {
                frameStage(
                    eye,
                    avatar,
                    portrait,
                    width / height,
                    1,
                    1,
                    Math.max(0, (elapsed - 3000) / 500),
                    Math.min(elapsed, 3000),
                    1,
                    party.framing
                );
                checkHeading();
                expect(eye.fov).toBeCloseTo(
                    entryView(width / height, 1).fov,
                    5
                );
                expect(eye.position.y).toBeCloseTo(
                    (1.39 * avatar.height) / 1.8,
                    5
                );
            }
            expect(lastHeading).toBeCloseTo(0, 6);
            // A shallow lift and one push. No last-minute lens reset.
            expect((maxPitch * 180) / Math.PI).toBeGreaterThan(9);
            expect((maxPitch * 180) / Math.PI).toBeLessThan(11);
            party.restore();
            expect(root.position.length()).toBe(0);
            expect(root.scale.x).toBe(1);
        } finally {
            partyTravel.partyPreviews.delete(canvas);
            Object.assign(window, screen);
        }
    }
);
