/** @jest-environment jsdom */
import React, { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import Router from "next/router";
import { seedRouteData } from "@features/lobby/routeDataSeed";
import { warmGameMotion } from "@features/games/motion/useGameMotion";
import { registerConsoleTravel } from "@utils/consoleGameTravel";
import { shareGameFigure, type GameFigure } from "./gameFigure";
import { warmTravelStage, liveStage } from "./travelStage";
import { useWarmGame, useGameEntrance } from "./useGameEntrance";

jest.mock("next/router", () => ({ prefetch: jest.fn(async () => {}) }));
jest.mock("@features/lobby/routeDataSeed", () => ({
    seedRouteData: jest.fn(),
    offerRouteData: jest.fn(),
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
beforeEach(() => {
    jest.useFakeTimers();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    app = createRoot(document.createElement("div"));
});
afterEach(() => {
    act(() => app.unmount());
    jest.useRealTimers();
    jest.clearAllMocks();
    jest.restoreAllMocks();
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
