/** @jest-environment jsdom */
import {
    BoxGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    SkinnedMesh,
    Skeleton,
    Texture,
} from "three";
import { characters, stageDefault } from "./AvatarLooks";
import { phoneHome } from "./display";
import { createAvatarRenderer } from "./AvatarRenderer";
import { createBriefCamera } from "./briefCamera";
import { orbitMs } from "./useJump";
import { readyAt } from "./briefMachine";
import { gridView } from "@features/world-builder/gridCamera";

// Exercise the real render loop and loading lifecycle with no GPU or network.
const mockRender = jest.fn();
const mockParse = jest.fn();
const mockRaster = jest.fn();
const mockPose = jest.fn();
jest.mock("./BuilderCap", () => ({ fitBuilderCap: () => mockPose }));
jest.mock("./AvatarSoftware", () => ({
    createSoftwareAvatar: () => mockRaster,
}));
jest.mock("three", () => ({
    ...jest.requireActual("three"),
    WebGLRenderer: jest.fn(() => ({
        debug: {},
        render: mockRender,
        setSize: jest.fn(),
        dispose: jest.fn(),
        forceContextLoss: jest.fn(),
    })),
}));
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
    GLTFLoader: jest.fn(() => ({ parseAsync: mockParse })),
}));
const mockIdle = jest.fn();
jest.mock("./idle", () => ({ makeIdle: () => mockIdle }));

const originalFetch = global.fetch;
const originalMatch = window.matchMedia;
const visible = jest.fn();
const load = jest.fn();
let stage: ReturnType<typeof createAvatarRenderer>;
let canvas: HTMLCanvasElement;
let model: Group;

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    canvas = document.createElement("canvas");
    Object.assign(canvas, {
        getContext: () => ({ isContextLost: () => false }),
    });
    window.matchMedia = jest.fn().mockReturnValue({
        matches: false,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
    });
    global.fetch = load.mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(1),
    });
    model = new Group();
    const mesh = new SkinnedMesh(
        new BoxGeometry(),
        new MeshBasicMaterial({ map: new Texture() })
    );
    mesh.skeleton = new Skeleton();
    model.add(mesh);
    mockParse.mockResolvedValue({ scene: model });
    stage = createAvatarRenderer(canvas, visible);
});
afterEach(() => {
    stage.dispose();
    global.fetch = originalFetch;
    window.matchMedia = originalMatch;
    jest.useRealTimers();
});

test("the home model falls back to the original VRM if its texture fails", async () => {
    mockParse.mockRejectedValueOnce(new Error("Preview texture unsupported"));
    await stage.change(stageDefault);
    expect(load.mock.calls.map(([url]) => url)).toEqual([
        stageDefault.urlCompressed,
        stageDefault.url,
    ]);
    expect(visible).toHaveBeenLastCalledWith(characters[0].id);
});

test("who is taller than the stage is drawn as tall as the others", async () => {
    await stage.change(characters[1]);
    expect(model.scale.y).toBe(1);
    const [mesh] = model.children as SkinnedMesh[];
    mesh.geometry = new BoxGeometry(1, 2 * 2.356, 1);
    await stage.change(characters[2]);
    expect(model.scale.y * 2.356).toBeCloseTo(2.034);
    expect(model.scale.x).toBe(model.scale.y);
});

test("Create loads one cap on demand and reverses the gesture at the current phase", async () => {
    jest.setSystemTime(0);
    await stage.change(stageDefault);
    const cap = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    mockParse.mockResolvedValueOnce({ scene: new Group().add(cap) });
    expect(load).toHaveBeenCalledTimes(1);
    await Promise.all([stage.builder(true), stage.builder(true)]);
    expect(load.mock.calls.map(([url]) => url)).toEqual([
        stageDefault.urlCompressed,
        "/console-home/builder.glb",
    ]);
    jest.advanceTimersByTime(660);
    const phase = () => mockPose.mock.calls.at(-1)[0];
    expect(phase()).toBeCloseTo(0.49, 1);
    await stage.builder(false);
    jest.advanceTimersByTime(160);
    expect(phase()).toBeCloseTo(0.3, 1);
    await stage.builder(true);
    jest.advanceTimersByTime(1500);
    expect(phase()).toBe(1);
    expect(load).toHaveBeenCalledTimes(2);
    stage.turnToLobby(true);
    jest.advanceTimersByTime(48);
    expect(phase()).toBe(0);
});

test("a missing cap leaves the avatar usable and retries on the next Create visit", async () => {
    await stage.change(stageDefault);
    load.mockResolvedValueOnce({ ok: false });
    await stage.builder(true);
    await stage.builder(false);
    expect(visible).toHaveBeenLastCalledWith(stageDefault.id);
    mockParse.mockResolvedValueOnce({ scene: new Group().add(new Mesh()) });
    Object.assign(window.matchMedia(""), { matches: true });
    await stage.builder(true);
    expect(mockPose).toHaveBeenLastCalledWith(1);
    await stage.builder(false);
    expect(mockPose).toHaveBeenLastCalledWith(0);
});

test("Game reverses a partial leap without loading assets and honors reduced motion", async () => {
    jest.setSystemTime(0);
    await stage.change(stageDefault);
    const weight = () => mockIdle.mock.calls.at(-1)[2];
    stage.gameFocus(true);
    jest.advanceTimersByTime(300);
    expect(weight()).toBeCloseTo(0.5, 1);
    stage.gameFocus(false);
    jest.advanceTimersByTime(64);
    expect(weight()).toBeGreaterThan(0);
    expect(weight()).toBeLessThan(0.5);
    jest.advanceTimersByTime(400);
    expect(weight()).toBe(0);
    Object.assign(window.matchMedia(""), { matches: true });
    stage.gameFocus(true);
    jest.advanceTimersByTime(800);
    expect(weight()).toBe(0);
    expect(load).toHaveBeenCalledTimes(1);
});

test("a covered stage keeps one pose without drawing unseen idle frames", async () => {
    stage.setCovered(true);
    await stage.change(characters[0]);
    expect(mockRender).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    expect(mockRender).toHaveBeenCalledTimes(1);
    stage.setCovered(false);
    mockRender.mockClear();
    jest.advanceTimersByTime(1000);
    expect(mockRender.mock.calls.length).toBeGreaterThan(25);
});

test("phone idle draws at a lower rate, while drag updates coalesce and the lobby turn stays smooth", async () => {
    // Jest 27 uses epoch values for rAF. Align those ticks with performance.now().
    jest.setSystemTime(0);
    stage.dispose();
    const media = window.matchMedia("");
    window.matchMedia = jest.fn((query) => ({
        ...media,
        matches: query === phoneHome,
    }));
    stage = createAvatarRenderer(canvas, visible);
    await stage.change(stageDefault);
    mockRender.mockClear();
    jest.advanceTimersByTime(1000);
    expect(mockRender.mock.calls.length).toBeGreaterThan(15);
    expect(mockRender.mock.calls.length).toBeLessThanOrEqual(24);
    mockRender.mockClear();
    for (let i = 0; i <= 80; i++) stage.turn(i / 80, true);
    expect(mockRender).not.toHaveBeenCalled();
    jest.advanceTimersByTime(16);
    expect(model.rotation.y).toBeCloseTo(Math.PI - 0.39 + 1);
    stage.turnToLobby(true);
    jest.advanceTimersByTime(orbitMs + 16);
    expect(mockRender.mock.calls.length).toBeGreaterThan(37);
    expect(model.rotation.y).toBeCloseTo(2 * Math.PI);
});

test("network recovery, graphics restoration and a page restored from history redraw the model", async () => {
    load.mockRejectedValueOnce(new Error("Offline"));
    await stage.change(characters[0]);
    expect(visible).toHaveBeenLastCalledWith(null);
    await new Promise<void>((resolve) => {
        visible.mockImplementationOnce(() => resolve());
        window.dispatchEvent(new Event("online"));
    });
    expect(visible).toHaveBeenLastCalledWith(characters[0].id);
    const lost = new Event("webglcontextlost", { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(visible).toHaveBeenLastCalledWith(null);
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(visible).toHaveBeenLastCalledWith(characters[0].id);
    mockRender.mockClear();
    window.dispatchEvent(new Event("pageshow"));
    expect(mockRender).toHaveBeenCalled();
    jest.advanceTimersByTime(2000);
    expect(load).toHaveBeenCalledTimes(2);
});

test("a late character catches up to the lobby turn, then returns to the front on cancellation", async () => {
    stage.turnToLobby(true);
    jest.advanceTimersByTime(180);
    await stage.change(characters[1]);
    expect(model.rotation.y).toBeGreaterThan(Math.PI - 0.39);
    expect(model.rotation.y).toBeLessThan(2 * Math.PI);
    jest.advanceTimersByTime(orbitMs - 180);
    expect(model.rotation.y).toBeCloseTo(2 * Math.PI);
    stage.turnToLobby(false);
    jest.advanceTimersByTime(orbitMs);
    expect(model.rotation.y).toBeCloseTo(Math.PI - 0.39);
});

test("reduced motion snaps directly to the back without scheduling idle frames", async () => {
    Object.assign(window.matchMedia(""), { matches: true });
    await stage.change(characters[0]);
    stage.turnToLobby(true);
    expect(model.rotation.y).toBeCloseTo(2 * Math.PI);
    mockRender.mockClear();
    jest.advanceTimersByTime(1000);
    expect(mockRender).not.toHaveBeenCalled();
});

test("blocked WebGL uses capped CPU frames, pauses in background and resumes after loss", async () => {
    stage.dispose();
    Object.assign(canvas, {
        getContext: (kind: string) => {
            if (kind === "webgl2") throw new Error("Blocked");
            return {};
        },
    });
    stage = createAvatarRenderer(canvas, visible);
    await stage.change(characters[0]);
    expect(canvas.dataset.avatarRenderer).toBe("software");
    expect(canvas.height).toBeLessThanOrEqual(540);
    mockRaster.mockClear();
    jest.advanceTimersByTime(1000);
    expect(mockRaster.mock.calls.length).toBeGreaterThan(8);
    expect(mockRaster.mock.calls.length).toBeLessThanOrEqual(12);
    expect(mockRender).not.toHaveBeenCalled();
    mockRaster.mockClear();
    for (let i = 0; i <= 80; i++) stage.turn(i / 80, true);
    expect(mockRaster).not.toHaveBeenCalled();
    jest.advanceTimersByTime(64);
    expect(model.rotation.y).toBeCloseTo(Math.PI - 0.39 + 1);
    stage.turnToLobby(true);
    jest.advanceTimersByTime(orbitMs + 16);
    expect(model.rotation.y).toBeCloseTo(2 * Math.PI);
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
        document.dispatchEvent(new Event("visibilitychange"));
        mockRaster.mockClear();
        jest.advanceTimersByTime(1000);
        expect(mockRaster).not.toHaveBeenCalled();
    } finally {
        hidden.mockRestore();
    }
    document.dispatchEvent(new Event("visibilitychange"));
    expect(mockRaster).toHaveBeenCalledTimes(1);
    canvas.dispatchEvent(new Event("contextlost"));
    expect(visible).toHaveBeenLastCalledWith(null);
    canvas.dispatchEvent(new Event("contextrestored"));
    expect(visible).toHaveBeenLastCalledWith(characters[0].id);
});

test("without any canvas API the stage keeps its static fallback", () => {
    Object.assign(canvas, { getContext: () => null });
    expect(createAvatarRenderer(canvas, visible)).toBeNull();
    expect(load).not.toHaveBeenCalled();
});

test("one avatar crosses the glass and pitches with the grid until departure", async () => {
    jest.setSystemTime(0);
    await stage.change(stageDefault);
    const brief = createBriefCamera();
    const camera = mockRender.mock.lastCall[1];
    const pitch = camera.rotation.x;
    const surfaces = jest.spyOn(document, "createElement");
    stage.setBrief(brief);
    const start = model.rotation.y;
    jest.advanceTimersByTime(1010);
    expect(model.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(mockIdle.mock.calls.at(-1)[3]).toBe(1);
    expect(camera.rotation.x).toBeCloseTo(pitch);
    mockRender.mockClear();
    jest.advanceTimersByTime(1200);
    expect(camera.rotation.x).toBeLessThan(pitch);
    expect(camera.rotation.x).toBeGreaterThan(-gridView.pitch);
    expect(mockRender.mock.calls.length).toBeGreaterThan(70);
    jest.advanceTimersByTime(readyAt - 2210 + 60);
    expect(model.rotation.y).toBeCloseTo(start);
    expect(camera.rotation.x).toBeCloseTo(-gridView.pitch);
    stage.setBrief(undefined);
    jest.advanceTimersByTime(500);
    expect(camera.rotation.x).toBeCloseTo(pitch);
    expect(surfaces).not.toHaveBeenCalledWith("canvas");
    surfaces.mockRestore();
    expect(load).toHaveBeenCalledTimes(1);
});
