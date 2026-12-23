/** @jest-environment jsdom */
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { resetPadState } from "../../../games/runtime/src/pad";
import ControllerHost from "./ControllerHost";
import { setControllerPanelOpen } from "./controllerStore";
import { claimPad } from "./pagePad";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const render = (children: React.ReactNode) => {
    const box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    act(() => root.render(children));
};
const panel = () => document.querySelector("[data-controller-panel]");

let frames: Map<number, FrameRequestCallback>;
let id = 0;
let now = 0;
const buttons = Array.from({ length: 17 }, () => ({
    pressed: false,
    value: 0,
}));
const playEffect = jest.fn(() => Promise.resolve());
const pad = {
    id: "Wireless Controller (Vendor: 054c)",
    index: 0,
    connected: true,
    axes: [0, 0, 0, 0],
    buttons,
    vibrationActuator: { playEffect },
};
const step = () =>
    act(() => {
        const due = [...frames.values()];
        frames.clear();
        now += 400;
        due.forEach((frame) => frame(now));
    });
const press = (index: number) => {
    buttons[index] = { pressed: true, value: 1 };
    step();
    buttons[index] = { pressed: false, value: 0 };
    step();
};
beforeEach(() => {
    frames = new Map();
    playEffect.mockClear();
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => {
        frames.set(++id, frame);
        return id;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation((one) => {
        frames.delete(one);
    });
    jest.spyOn(performance, "now").mockImplementation(() => now);
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 10,
        height: 10,
        left: 0,
        top: 0,
    } as DOMRect);
    (navigator as any).getGamepads = () => [pad];
});
afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.restoreAllMocks();
    delete (navigator as any).getGamepads;
    act(() => setControllerPanelOpen(false));
    resetPadState();
});

test("with no controller the page reads nothing", () => {
    (navigator as any).getGamepads = () => [null];
    render(<ControllerHost />);
    expect(frames.size).toBe(0);
});

test("in a world: Start opens the panel, B closes it, and moves are felt", () => {
    const leave = claimPad();
    render(<ControllerHost />);
    step();
    press(9);
    expect(panel()?.textContent).toContain("Cross");
    expect(playEffect).toHaveBeenCalled();
    press(1);
    expect(panel()).toBeNull();
    leave();
});

test("a game keeps every button but Start", () => {
    const leave = claimPad({ game: true });
    const emotes = jest.fn();
    render(
        <>
            <button data-dock-action="emotes" onClick={emotes} />
            <ControllerHost />
        </>
    );
    step();
    press(3);
    expect(emotes).not.toHaveBeenCalled();
    leave();
});
