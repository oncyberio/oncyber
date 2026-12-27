/** @jest-environment jsdom */
import React, { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import Router from "next/router";
import { seedRouteData } from "@features/lobby/routeDataSeed";
import { loadTravelAnimationPack } from "@features/lobby/travelAnimationPack";
import { warmGameMotion } from "@features/games/motion/useGameMotion";
import { registerConsoleTravel } from "@utils/consoleGameTravel";
import {
    requestGameFigure,
    shareGameFigure,
    type GameFigure,
} from "./gameFigure";
import { warmTravelStage, liveStage } from "./travelStage";
import { useWarmGame, useGameEntrance } from "./useGameEntrance";

jest.mock("next/router", () => ({ prefetch: jest.fn(async () => {}) }));
jest.mock("@features/lobby/routeDataSeed", () => ({
    seedRouteData: jest.fn(),
    offerRouteData: jest.fn(),
}));
jest.mock("@features/lobby/travelAnimationPack", () => ({
    ...jest.requireActual("@features/lobby/travelAnimationPack"),
    loadTravelAnimationPack: jest.fn(() => new Promise(() => {})),
}));
jest.mock("@utils/consoleGameTravel", () => ({
    registerConsoleTravel: jest.fn(),
}));
jest.mock("./travelStage", () => ({
    warmTravelStage: jest.fn(),
    liveStage: jest.fn(),
}));
jest.mock("@features/games/motion/useGameMotion", () => ({
    warmGameMotion: jest.fn(),
}));

const root = createRef<HTMLDivElement>();
const departing = jest.fn();
function Page({ href }: { href?: string }) {
    useWarmGame(root, href);
    useGameEntrance(root, true, departing);
    return (
        <div ref={root}>
            <div data-console-figure>
                <canvas />
            </div>
        </div>
    );
}
let app: Root;
const show = (href?: string) =>
    act(() => {
        app.render(<Page href={href} />);
    });
const tick = () =>
    act(async () => {
        jest.advanceTimersByTime(1800);
    });
const initialConnection = Object.getOwnPropertyDescriptor(
    navigator,
    "connection"
);
const originalWebGL = window.WebGL2RenderingContext;
const originalMatch = window.matchMedia;
beforeEach(() => {
    jest.useFakeTimers();
    window.WebGL2RenderingContext = jest.fn() as any;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    app = createRoot(document.createElement("div"));
});
afterEach(() => {
    act(() => app.unmount());
    jest.useRealTimers();
    jest.clearAllMocks();
    jest.restoreAllMocks();
    window.WebGL2RenderingContext = originalWebGL;
    window.matchMedia = originalMatch;
    if (initialConnection)
        Object.defineProperty(navigator, "connection", initialConnection);
    else delete (navigator as any).connection;
});
it("warms just the settled selection and reuses its animation without navigating", async () => {
    show("/games/hotfoot");
    jest.advanceTimersByTime(500);
    show("/games/hoop3000");
    const prepare = jest.fn(async () => jest.fn());
    const model = {};
    const canvas = root.current.querySelector("canvas");
    const figure = shareGameFigure(
        canvas,
        () => ({ model, prepare } as unknown as GameFigure),
        jest.fn(),
        jest.fn(),
        jest.fn()
    );
    await tick();
    expect(Router.prefetch).toHaveBeenCalledTimes(1);
    expect(Router.prefetch).toHaveBeenCalledWith("/games/hoop3000", undefined, {
        priority: true,
    });
    expect(warmGameMotion).toHaveBeenCalledTimes(1);
    expect(warmTravelStage).toHaveBeenCalledTimes(1);
    expect(seedRouteData).not.toHaveBeenCalled();
    expect(liveStage).not.toHaveBeenCalled();
    expect(prepare).toHaveBeenCalledTimes(1);
    const stage = jest.mocked(registerConsoleTravel).mock.calls[0][0];
    await stage.depart(
        "/games/hoop3000?join=party",
        new AbortController().signal
    );
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(liveStage).toHaveBeenCalledTimes(1);
    figure.dispose();
});
it("starts motion and route downloads while a cold portrait becomes live", async () => {
    show("/games/hotfoot");
    const stage = jest.mocked(registerConsoleTravel).mock.calls[0][0];
    const canvas = root.current.querySelector("canvas");
    canvas.style.opacity = "0";
    const requested = jest.fn();
    canvas.addEventListener(requestGameFigure, requested);
    const { signal } = new AbortController();
    const trip = stage.depart("/games/hotfoot", signal);
    expect(requested).toHaveBeenCalledWith(
        expect.objectContaining({ detail: signal })
    );
    expect(Router.prefetch).toHaveBeenCalledTimes(1);
    expect(loadTravelAnimationPack).toHaveBeenCalledTimes(1);
    const prepare = jest.fn(async () => jest.fn());
    const model = {};
    const owner = shareGameFigure(
        canvas,
        () => ({ model, prepare } as unknown as GameFigure),
        jest.fn(),
        jest.fn(),
        jest.fn()
    );
    jest.advanceTimersByTime(800);
    expect(departing).not.toHaveBeenCalled();
    canvas.style.opacity = "1";
    jest.advanceTimersByTime(20);
    await trip;
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(liveStage).toHaveBeenCalledWith(
        root.current,
        canvas,
        expect.objectContaining({ model }),
        expect.any(Promise),
        undefined,
        "hotfoot"
    );
    owner.dispose();
});
it("prepares a live rig before the shared party cue, without moving early", async () => {
    show();
    const stage = jest.mocked(registerConsoleTravel).mock.calls[0][0];
    const canvas = root.current.querySelector("canvas");
    const model = {};
    const prepare = jest.fn(async () => jest.fn());
    const owner = shareGameFigure(
        canvas,
        () => ({ model, prepare } as unknown as GameFigure),
        jest.fn(),
        jest.fn(),
        jest.fn()
    );
    let start: (time: number) => void;
    const cue = new Promise<number>((resolve) => {
        start = resolve;
    });
    const trip = stage.depart(
        "/games/hoop3000?join=room-987654321098",
        new AbortController().signal,
        cue
    );
    await act(async () => {
        jest.advanceTimersByTime(200);
    });
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(departing).not.toHaveBeenCalled();
    expect(liveStage).not.toHaveBeenCalled();
    start(500);
    await trip;
    expect(liveStage).toHaveBeenCalledTimes(1);
    expect(jest.mocked(liveStage).mock.calls[0].slice(4)).toEqual([
        500,
        "hoop3000",
    ]);
    owner.dispose();
});
it("uses the party cue to admit a late companion without waiting through a missing portrait", async () => {
    show();
    const stage = jest.mocked(registerConsoleTravel).mock.calls[0][0];
    const canvas = root.current.querySelector("canvas");
    const model = {};
    const prepare = jest.fn(async () => jest.fn());
    const owner = shareGameFigure(
        canvas,
        () => ({ model, prepare } as unknown as GameFigure),
        jest.fn(),
        jest.fn(),
        jest.fn()
    );
    const friend = document.createElement("div");
    friend.dataset.partyPresent = "true";
    root.current.append(friend);
    const trip = stage.depart("/games/hoop3000", new AbortController().signal);
    jest.advanceTimersByTime(180);
    expect(prepare).not.toHaveBeenCalled();
    friend.dataset.partyLive = "true";
    jest.advanceTimersByTime(20);
    await trip;
    expect(liveStage).toHaveBeenCalledTimes(1);
    delete friend.dataset.partyLive;
    const cold = stage.depart("/games/hoop3000", new AbortController().signal);
    jest.advanceTimersByTime(500);
    await cold;
    expect(liveStage).toHaveBeenCalledTimes(2);

    // A just-joined friend's rig can finish a few frames after the shared
    // cue. Travel still starts on the original timeline and catches up.
    const cue = performance.now() + 500;
    const shared = stage.depart(
        "/games/hoop3000?join=room-987654321098",
        new AbortController().signal,
        Promise.resolve(cue)
    );
    await act(async () => {
        jest.advanceTimersByTime(575);
    });
    expect(liveStage).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(165);
    friend.dataset.partyLive = "true";
    jest.advanceTimersByTime(24);
    await shared;
    expect(jest.mocked(liveStage).mock.calls[2][4]).toBe(cue);
    owner.dispose();
});

it("does not wait indefinitely for a missing rig", async () => {
    show();
    const stage = jest.mocked(registerConsoleTravel).mock.calls[0][0];
    root.current.querySelector("canvas").style.opacity = "0";
    const trip = stage.depart("/games/hotfoot", new AbortController().signal);
    await act(async () => {
        jest.advanceTimersByTime(1010);
    });
    expect(departing).toHaveBeenCalledWith(true);
    jest.advanceTimersByTime(1000);
    await trip;
    expect(liveStage).not.toHaveBeenCalled();
});
it("cancels an early Play while the selected rig is loading", async () => {
    show();
    const stage = jest.mocked(registerConsoleTravel).mock.calls[0][0];
    const controller = new AbortController();
    const trip = stage.depart("/games/hotfoot", controller.signal);
    controller.abort();
    await trip;
    expect(jest.getTimerCount()).toBe(0);
    expect(departing).not.toHaveBeenCalled();
    expect(liveStage).not.toHaveBeenCalled();
});
it("skips the entire motion setup for reduced motion", async () => {
    window.matchMedia = () => ({ matches: true } as MediaQueryList);
    show("/games/hotfoot");
    const stage = jest.mocked(registerConsoleTravel).mock.calls[0][0];
    await tick();
    await stage.depart("/games/hotfoot", new AbortController().signal);
    expect(loadTravelAnimationPack).not.toHaveBeenCalled();
    expect(warmTravelStage).not.toHaveBeenCalled();
    expect(departing).not.toHaveBeenCalled();
    expect(liveStage).not.toHaveBeenCalled();
});
it.each([
    { saveData: true },
    { effectiveType: "slow-2g" },
    { effectiveType: "3g" },
])(
    "skips optional downloads on constrained connections %p",
    async (connection) => {
        Object.defineProperty(navigator, "connection", {
            configurable: true,
            value: connection,
        });
        show("/games/hotfoot");
        await tick();
        expect(Router.prefetch).not.toHaveBeenCalled();
        expect(warmGameMotion).not.toHaveBeenCalled();
        expect(loadTravelAnimationPack).not.toHaveBeenCalled();
    }
);
it("cancels stale work on hide, drawer open or leaving the shelf", async () => {
    show("/games/hotfoot");
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await tick();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    show();
    await tick();
    show("/games/hotfoot?join=party");
    await tick();
    expect(Router.prefetch).not.toHaveBeenCalled();
    expect(warmGameMotion).not.toHaveBeenCalled();
});
