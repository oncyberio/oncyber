/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import Power, { shouldPlay } from "./Power";

const view = document.createElement("div");
const root = createRoot(view);
const play = jest.fn().mockResolvedValue(undefined);
const pause = jest.fn();
const advance = async () => {
    await act(async () => {
        jest.advanceTimersByTime(17);
    });
};

beforeAll(() => {
    jest.useFakeTimers();
    document.body.appendChild(view);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
    };
    HTMLMediaElement.prototype.play = play;
    HTMLMediaElement.prototype.pause = pause;
    HTMLMediaElement.prototype.load = jest.fn();
});
afterAll(() => {
    act(() => root.unmount());
    view.remove();
    jest.useRealTimers();
});
test.each([
    { saveData: true },
    { effectiveType: "4g", downlink: 1.6 },
    { effectiveType: "2g" },
    { effectiveType: "3g" },
])("skip automatic startup on %j but allow replay", (connection) => {
    Object.defineProperty(navigator, "connection", {
        configurable: true,
        value: connection,
    });
    try {
        expect(shouldPlay(false)).toBe(false);
        expect(shouldPlay(true)).toBe(true);
    } finally {
        Reflect.deleteProperty(navigator, "connection");
    }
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
    play.mockRejectedValueOnce(Error("Autoplay blocked"));
    await mount("first");
    expect(play).toHaveBeenCalledTimes(2);
    const clip = view.querySelector("video");
    expect(clip.getAttribute("src")).toBe("/console-home/startup.mp4");
    expect(clip?.muted).toBe(true);
    const audio = view.querySelector<HTMLButtonElement>(
        '[aria-label="Enable sound"]'
    );
    expect(audio).not.toBeNull();
    clip.currentTime = 0.65;
    act(() => {
        audio.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
        );
        audio.click();
    });
    expect(clip.muted).toBe(false);
    expect(clip.currentTime).toBe(0.65);
    expect(view.querySelector("dialog")?.open).toBe(true);
    expect(audio.getAttribute("aria-label")).toBe("Mute sound");
    act(() => audio.click());
    expect(clip.muted).toBe(true);
    expect(done).toHaveBeenCalledTimes(1);
    act(() => view.querySelector("button").click());
    await advance();
    expect(done).toHaveBeenCalledTimes(2);
    expect(clip.hasAttribute("src")).toBe(false);
    expect(view.querySelector("dialog")).toBeNull();
    await mount("second");
    expect(play).toHaveBeenCalledTimes(2);
    expect(done).toHaveBeenCalledTimes(3);
    const supportsWebM = jest
        .spyOn(HTMLMediaElement.prototype, "canPlayType")
        .mockReturnValue("probably");
    await mount("replay", true);
    supportsWebM.mockRestore();
    expect(view.querySelector("video").getAttribute("src")).toBe(
        "/console-home/startup.webm"
    );
    expect(play).toHaveBeenCalledTimes(3);
    expect(view.querySelector("video")?.muted).toBe(false);
    expect(view.querySelector("button.audio")).toBeNull();
    act(() => view.querySelector("video").dispatchEvent(new Event("error")));
    expect(done).toHaveBeenCalledTimes(4);
    expect(view.querySelector("dialog")).toBeNull();
    act(() => root.render(<Power key="silent" muted replay onDone={done} />));
    await advance();
    expect(view.querySelector("video")?.muted).toBe(true);
    expect(view.querySelector("button.audio")).toBeNull();
    act(() => view.querySelector("button").click());
    expect(done).toHaveBeenCalledTimes(5);
});

test.each(["input", "timeout", "failure"])(
    "phone playback stays nonblocking and cancels on %s",
    async (reason) => {
        const done = jest.fn();
        window.matchMedia = jest.fn().mockImplementation((query: string) => ({
            matches: query.includes("max-width"),
        }));
        let finish: () => void;
        const buffering = new Promise<void>((resolve) => (finish = resolve));
        play.mockReturnValueOnce(buffering);
        act(() =>
            root.render(<Power key={reason} muted replay onDone={done} />)
        );
        await advance();
        const clip = view.querySelector("video");
        expect(clip.getAttribute("src")).toBe(
            "/console-home/startup-mobile.mp4"
        );
        expect(view.querySelector("dialog").open).toBe(false);
        act(() => {
            if (reason === "input")
                window.dispatchEvent(new Event("pointerdown"));
            else if (reason === "timeout") jest.advanceTimersByTime(4000);
            else clip.dispatchEvent(new Event("error"));
        });
        expect(done).toHaveBeenCalledTimes(1);
        expect(clip.hasAttribute("src")).toBe(false);
        await act(async () => finish());
        expect(view.querySelector("dialog")).toBeNull();
        expect(done).toHaveBeenCalledTimes(1);
    }
);

test("navigation before the first frame skips even fetching the movie", async () => {
    const done = jest.fn();
    play.mockClear();
    act(() => root.render(<Power key="early" muted replay onDone={done} />));
    const key = new KeyboardEvent("keydown", { key: "e", cancelable: true });
    act(() => {
        window.dispatchEvent(key);
    });
    await advance();
    expect(key.defaultPrevented).toBe(false);
    expect(play).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledTimes(1);
});
