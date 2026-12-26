/** @jest-environment jsdom */
import type { UserContextState } from "@components/context/UserContext";
import { baseTokens } from "@styles/tokens/base";
import { claimConsoleReturn, prepareConsoleReturn } from "./consoleGameReturn";

const mockFigure = jest.fn();
jest.mock("@features/landing-carousel/console/returnFigure", () => ({
    prepareReturnFigure: (...args) => mockFigure(...args),
}));

const user = { user: { id: "guest" } } as UserContextState;
const view = {
    cameraOffset: { x: 0, y: 2, z: 4 },
    cameraTargetOffset: { x: 0, y: 1, z: 0 },
    avatarHeight: 1.72,
    avatarLift: 0,
    avatarRotation: 0,
    fov: 45,
};

beforeEach(() => {
    jest.useFakeTimers();
    mockFigure.mockReset();
});
afterEach(() => {
    jest.useRealTimers();
    expect(document.querySelector("[data-console-return]")).toBeNull();
});

test("the destination claims once and the four-second limit starts at navigation", async () => {
    const prepared = prepareConsoleReturn("hotfoot", view, user);
    await prepared.ready;
    expect(claimConsoleReturn()).toBeUndefined();
    jest.advanceTimersByTime(200);
    expect(prepared.route()).toBe(true);
    prepared.cancelPreparation(); // GamePage unmounts on successful navigation.
    const shot = claimConsoleReturn();
    expect(shot).toMatchObject({ view, game: "hotfoot" });
    expect(shot.overlay.isConnected).toBe(true);
    expect(shot.overlay.style.opacity).toBe("1");
    expect(claimConsoleReturn()).toBeUndefined();
    const [, , signal] = mockFigure.mock.calls[0];
    jest.advanceTimersByTime(3999);
    expect(signal.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    expect(shot.overlay.isConnected).toBe(false);
    shot.finish();
});

test("a replacement retires even a claimed shot, and its late finish is harmless", async () => {
    const previous = prepareConsoleReturn("hotfoot", view, user);
    await previous.ready;
    previous.route();
    const first = claimConsoleReturn();
    const next = prepareConsoleReturn("hoop3000", view, user);
    expect(first.overlay.isConnected).toBe(false);
    await next.ready;
    next.route();
    first.finish();
    const second = claimConsoleReturn();
    expect(second.game).toBe("hoop3000");
    second.finish();
    expect(jest.getTimerCount()).toBe(0);
});

test("a slow figure is aborted before the fallback fades and cannot repaint it", async () => {
    let done: () => void;
    const started = new Promise<void>((start) => {
        mockFigure.mockImplementation(() => {
            start();
            return new Promise<void>((resolve) => {
                done = resolve;
            });
        });
    });
    const pending = prepareConsoleReturn("hotfoot", view, user);
    await started;
    const [, overlay, signal] = mockFigure.mock.calls[0];
    overlay.animate = jest.fn();
    jest.advanceTimersByTime(799);
    expect(signal.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    expect(overlay.animate).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(baseTokens.motion.fast);
    await pending.ready;
    pending.route();
    const shot = claimConsoleReturn();
    expect(shot.overlay.style.opacity).toBe("1");
    done();
    await Promise.resolve();
    expect(overlay.animate).toHaveBeenCalledTimes(1);
    shot.finish();
});

test("a failed renderer or chunk does not prevent a return", async () => {
    mockFigure.mockRejectedValue(new Error("no context"));
    const failed = prepareConsoleReturn("hotfoot", view, user);
    await failed.ready;
    expect(mockFigure.mock.calls[0][2].aborted).toBe(true);
    expect(failed.route()).toBe(true);
    const missing = prepareConsoleReturn(
        "hotfoot",
        view,
        user,
        Promise.resolve(null)
    );
    await missing.ready;
    expect(missing.route()).toBe(true);
    expect(mockFigure).toHaveBeenCalledTimes(1);
    claimConsoleReturn().finish();
});
