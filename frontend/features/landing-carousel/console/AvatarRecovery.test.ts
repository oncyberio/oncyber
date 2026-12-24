/** @jest-environment jsdom */
import {
    BoxGeometry,
    Group,
    MeshBasicMaterial,
    SkinnedMesh,
    Skeleton,
    Texture,
} from "three";
import { characters } from "./AvatarLooks";
import { createAvatarRenderer } from "./AvatarRenderer";
import { orbitMs } from "./useJump";

// Exercise the real render loop and loading lifecycle with no GPU or network.
const mockRender = jest.fn();
const mockParse = jest.fn();
const mockRaster = jest.fn();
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
jest.mock("./idle", () => ({ makeIdle: () => jest.fn() }));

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
