/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import Power from "./Power";

const view = document.createElement("div");
const root = createRoot(view);
const play = jest
    .fn()
    .mockRejectedValueOnce(Error("Autoplay blocked"))
    .mockResolvedValue(undefined);
const pause = jest.fn();
let frames: Map<number, FrameRequestCallback>;
let id = 0;
const advance = async () => {
    await act(async () => {
        const next = Array.from(frames.values());
        frames.clear();
        next.forEach((f) => f(0));
    });
};

beforeAll(() => {
    document.body.appendChild(view);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    frames = new Map();
    window.requestAnimationFrame = (f) => {
        frames.set(++id, f);
        return id;
    };
    window.cancelAnimationFrame = (k) => {
        frames.delete(k);
    };
    HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
    };
    HTMLMediaElement.prototype.play = play;
    HTMLMediaElement.prototype.pause = pause;
});
afterAll(() => {
    act(() => root.unmount());
    view.remove();
});
test("reduced motion, autoplay fallback, skip, repeat visits and deliberate replay", async () => {
    const done = jest.fn();
    const mount = async (key: string, replay = false) => {
        act(() =>
            root.render(
                <Power key={key} muted={false} onDone={done} replay={replay} />
            )
        );
        await advance();
    };
    let reduced = true;
    window.matchMedia = jest
        .fn()
        .mockImplementation(() => ({ matches: reduced }));
    await mount("reduced");
    expect(play).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledTimes(1);
    reduced = false;
    await mount("first");
    expect(play).toHaveBeenCalledTimes(2);
    expect(view.querySelector("video")?.muted).toBe(true);
    act(() => view.querySelector("button").click());
    await advance();
    expect(done).toHaveBeenCalledTimes(2);
    expect(view.querySelector("dialog")).toBeNull();
    await mount("second");
    expect(play).toHaveBeenCalledTimes(2);
    expect(done).toHaveBeenCalledTimes(3);
    await mount("replay", true);
    expect(play).toHaveBeenCalledTimes(3);
    act(() => view.querySelector("video").dispatchEvent(new Event("error")));
    expect(done).toHaveBeenCalledTimes(4);
    expect(view.querySelector("dialog")).toBeNull();
});
