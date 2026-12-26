/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { createLobbyScene, type LobbySceneBackend } from "./createLobbyScene";
import type { LobbySceneProps } from "./sceneTypes";

// The real scene on a stub backend: only the renderer and the avatar loader
// are faked, so these pin what the scene itself reports when one of them fails.
const DEFAULT_AVATAR = "/avatars/default.vrm";
const SAVED_AVATAR = "/avatars/saved.vrm";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let frames: FrameRequestCallback[];
let broken: Set<string>;
let createAvatar: jest.Mock;
let callbacks: {
    onError: jest.Mock;
    onReady: jest.Mock;
    onAvatarStatus: jest.Mock;
    onMove: jest.Mock;
};

function backend(overrides: Partial<LobbySceneBackend> = {}) {
    const floor = () => {
        const material = new THREE.MeshBasicMaterial();
        material.userData.lobbyBrightness = { value: 1 };
        return material;
    };
    return {
        three: THREE,
        createAvatar,
        defaultAvatarUrl: DEFAULT_AVATAR,
        createRenderer: () => ({
            setPixelRatio() {},
            setSize() {},
            dispose() {},
        }),
        createCrowd: () => ({
            create: jest.fn(),
            modelOf: (url: string) => url,
            flush() {},
            dispose() {},
            stats: {},
        }),
        createFloorMaterial: floor,
        lightScale: 1,
        name: () => "stub",
        render: jest.fn(),
        compile: () => undefined,
        stats: () => ({ draws: 0, triangles: 0 }),
        ...overrides,
    } as unknown as LobbySceneBackend;
}

async function mount(
    sceneBackend: LobbySceneBackend,
    props: Partial<LobbySceneProps> = {}
) {
    const Scene = createLobbyScene(sceneBackend);
    const render = (next: Partial<LobbySceneProps> = {}) =>
        act(async () =>
            root.render(
                <Scene
                    active
                    participants={[]}
                    avatarUrl={SAVED_AVATAR}
                    initialPosition={{ x: 0, z: 0 }}
                    {...callbacks}
                    {...props}
                    {...next}
                />
            )
        );
    await render();
    return render;
}
/** Runs the frames the scene has asked for, then lets avatar loads settle. */
async function frame(count = 1) {
    for (let index = 0; index < count; index++)
        await act(async () => {
            const pending = frames;
            frames = [];
            pending.forEach((callback) => callback(performance.now()));
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
}
const statuses = () =>
    callbacks.onAvatarStatus.mock.calls.map(([state]) => state);
const loads = () => createAvatar.mock.calls.map(([url]) => url);

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (window as any).ResizeObserver = class {
        observe() {}
        disconnect() {}
    };
    window.matchMedia = (() => ({
        matches: true,
        addEventListener() {},
        removeEventListener() {},
    })) as any;
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    jest.spyOn(console, "error").mockImplementation(() => {});
    frames = [];
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((callback) =>
        frames.push(callback)
    );
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {
        frames = [];
    });
    broken = new Set();
    createAvatar = jest.fn(async (url: string) => {
        if (broken.has(url)) throw new Error(`404 ${url}`);
        return {
            root: new THREE.Group(),
            height: 1.8,
            update: jest.fn(),
            dispose: jest.fn(),
        };
    });
    callbacks = {
        onError: jest.fn(),
        onReady: jest.fn(),
        onAvatarStatus: jest.fn(),
        onMove: jest.fn(),
    };
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.restoreAllMocks();
});

test("a renderer that cannot start is a renderer failure", async () => {
    await mount(
        backend({
            createRenderer: () => Promise.reject(new Error("no adapter")),
        })
    );
    expect(callbacks.onError).toHaveBeenCalledTimes(1);
    expect(callbacks.onError).toHaveBeenCalledWith(
        expect.stringContaining("could not open the 3D lobby"),
        "renderer"
    );
    expect(createAvatar).not.toHaveBeenCalled();
});

test("a lost graphics context is a renderer failure", async () => {
    await mount(backend());
    await frame(2);
    expect(callbacks.onReady).toHaveBeenCalledTimes(1);
    act(() => {
        container
            .querySelector("canvas")
            .dispatchEvent(new Event("webglcontextlost"));
    });
    expect(callbacks.onError).toHaveBeenCalledTimes(1);
    expect(callbacks.onError).toHaveBeenCalledWith(
        expect.stringContaining("lost its graphics connection"),
        "renderer"
    );
});

test("the visitor's own avatar failing shows the default avatar and reports no scene error", async () => {
    broken.add(SAVED_AVATAR);
    await mount(backend());
    await frame(4);
    expect(loads()).toEqual([SAVED_AVATAR, DEFAULT_AVATAR]);
    expect(statuses()).toEqual([
        { url: SAVED_AVATAR, status: "loading" },
        { url: SAVED_AVATAR, status: "error", fallbackUrl: DEFAULT_AVATAR },
        { url: DEFAULT_AVATAR, status: "loading" },
        { url: DEFAULT_AVATAR, status: "ready" },
    ]);
    expect(callbacks.onError).not.toHaveBeenCalled();
    expect(callbacks.onReady).toHaveBeenCalledTimes(1);
    // Still asked for the failed avatar: no retry storm, the default stays.
    await frame(6);
    expect(createAvatar).toHaveBeenCalledTimes(2);
});

test("when the default avatar fails too it is an asset failure, never a renderer one", async () => {
    broken.add(SAVED_AVATAR).add(DEFAULT_AVATAR);
    await mount(backend());
    await frame(6);
    expect(loads()).toEqual([SAVED_AVATAR, DEFAULT_AVATAR]);
    expect(callbacks.onError).toHaveBeenCalledTimes(1);
    expect(callbacks.onError).toHaveBeenCalledWith(
        expect.stringContaining("avatar couldn’t load"),
        "asset"
    );
    expect(callbacks.onReady).not.toHaveBeenCalled();
});

test("a failed change of avatar keeps the one on screen, and choosing the failed avatar again retries it", async () => {
    const render = await mount(backend(), { avatarUrl: DEFAULT_AVATAR });
    await frame(2);
    expect(callbacks.onReady).toHaveBeenCalledTimes(1);
    broken.add(SAVED_AVATAR);
    await render({ avatarUrl: SAVED_AVATAR });
    await frame(3);
    expect(statuses().at(-1)).toEqual({ url: SAVED_AVATAR, status: "error" });
    expect(callbacks.onError).not.toHaveBeenCalled();
    expect(loads()).toEqual([DEFAULT_AVATAR, SAVED_AVATAR]);
    // The parent follows the fallback, then the visitor picks the avatar again.
    await render({ avatarUrl: DEFAULT_AVATAR });
    await frame(2);
    broken.clear();
    await render({ avatarUrl: SAVED_AVATAR });
    await frame(3);
    expect(statuses().at(-1)).toEqual({ url: SAVED_AVATAR, status: "ready" });
    expect(callbacks.onError).not.toHaveBeenCalled();
});

describe("the screen-sized buffers", () => {
    // A trip's props, as the lobby passes them while a world arrives.
    const arriving = { phase: "reveal", startedAt: 1 } as any;
    let sizes: jest.Mock;
    let ratios: jest.Mock;
    let render: Awaited<ReturnType<typeof mount>>;

    beforeEach(async () => {
        sizes = jest.fn();
        ratios = jest.fn();
        window.devicePixelRatio = 3;
        const size = { clientWidth: 390, clientHeight: 844 };
        for (const side of ["clientWidth", "clientHeight"] as const)
            jest.spyOn(Element.prototype, side, "get").mockReturnValue(
                size[side]
            );
        render = await mount(
            backend({
                createRenderer: () =>
                    ({
                        setPixelRatio: ratios,
                        setSize: sizes,
                        dispose() {},
                    } as any),
            })
        );
        await frame(2);
    });
    afterEach(() => {
        window.devicePixelRatio = 1;
    });

    test("are given back under a world and return with the lobby", async () => {
        // A phone draws at its own ratio, capped at 2 (matchMedia is stubbed).
        expect(ratios).toHaveBeenLastCalledWith(2);
        expect(sizes).toHaveBeenLastCalledWith(390, 844, false);
        container.style.visibility = "hidden";
        // Not while the world is still arriving over the lobby.
        await render({ active: false, travel: arriving });
        expect(sizes).toHaveBeenLastCalledWith(390, 844, false);
        await render({ active: false });
        expect(ratios).toHaveBeenLastCalledWith(1);
        expect(sizes).toHaveBeenLastCalledWith(1, 1, false);
        await render({ active: true });
        expect(ratios).toHaveBeenLastCalledWith(2);
        expect(sizes).toHaveBeenLastCalledWith(390, 844, false);
    });

    test("stay with a paused lobby that is still on screen", async () => {
        await render({ active: false });
        expect(sizes).toHaveBeenLastCalledWith(390, 844, false);
    });
});

test("a click on a name tag opens that person, and only a click", async () => {
    const pick = jest.fn(() => "self" as string | null);
    const onPickNameTag = jest.fn();
    const onSelectAvatar = jest.fn();
    const render = await mount(
        backend({
            createNameTags: () =>
                ({
                    begin() {},
                    show() {},
                    end() {},
                    dispose() {},
                    count: 1,
                    pick,
                } as any),
        }),
        { onPickNameTag, onSelectAvatar }
    );
    await frame(2);
    const canvas = container.querySelector("canvas");
    Object.assign(canvas, {
        setPointerCapture() {},
        hasPointerCapture: () => false,
        getBoundingClientRect: () => ({
            left: 10,
            top: 20,
            width: 800,
            height: 600,
        }),
    });
    const pointer = (type: string, clientX: number, clientY: number) =>
        canvas.dispatchEvent(
            Object.assign(new MouseEvent(type, { clientX, clientY }), {
                pointerId: 1,
                pointerType: "touch",
            })
        );
    const click = () => {
        pointer("pointerdown", 110, 70);
        pointer("pointerup", 112, 70);
    };
    click();
    expect(pick).toHaveBeenLastCalledWith(
        expect.anything(),
        102,
        50,
        800,
        600,
        10
    );
    expect(onPickNameTag.mock.calls).toEqual([["self"]]);
    expect(onSelectAvatar).not.toHaveBeenCalled();
    // Looking around over a tag is not a click on it.
    pointer("pointerdown", 110, 70);
    pointer("pointermove", 160, 70);
    pointer("pointerup", 110, 70);
    expect(onPickNameTag).toHaveBeenCalledTimes(1);
    // The rest of the lobby still gets a click beside the tags.
    pick.mockReturnValue(null);
    click();
    expect(onPickNameTag).toHaveBeenCalledTimes(1);
    expect(pick).toHaveBeenCalledTimes(2);
    // Nobody is opened while the avatar picker is up.
    pick.mockReturnValue("self");
    await render({ avatarPreview: true });
    click();
    expect(onPickNameTag).toHaveBeenCalledTimes(1);
});
