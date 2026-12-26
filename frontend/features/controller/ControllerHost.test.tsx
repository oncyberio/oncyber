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

test("setup shows physical buttons, hands off on connection and returns on unplug", () => {
    let online = false;
    (navigator as any).getGamepads = () => [online ? pad : null];
    render(<ControllerHost />);
    act(() => setControllerPanelOpen(true, "more"));
    const guide = () => panel()?.querySelector("[data-controller-guide]");
    const choose = (label: string) =>
        act(() =>
            [...panel().querySelectorAll("button")]
                .find((btn) => btn.textContent.trim() === label)
                .click()
        );
    expect(guide().textContent).toContain("Create + PS");
    choose("Xbox");
    choose("Next");
    expect(guide().textContent).toContain("Xbox Wireless Controller");
    expect(guide().querySelector(".power")).toBeTruthy();
    choose("I’ve paired it");
    expect(guide().textContent).toContain("Waiting for controller");
    expect(document.activeElement.getAttribute("aria-label")).toBe(
        "Previous step"
    );
    choose("Switch Pro");
    expect(guide().textContent).toContain("USB-C");
    choose("Joy-Con");
    expect(guide().textContent).toContain("inner rail");
    choose("Controller settings");
    expect(guide()).toBeNull();
    act(() =>
        panel()
            .querySelector<HTMLButtonElement>(
                '[aria-label="Back to controller setup"]'
            )
            .click()
    );
    expect(guide()).toBeTruthy();
    online = true;
    buttons[0] = { pressed: true, value: 1 };
    act(() => {
        window.dispatchEvent(new Event("gamepadconnected"));
    });
    expect(guide()).toBeNull();
    expect(panel().textContent).toContain("Controller connected");
    const setting = panel().querySelector('[role="switch"]');
    const checked = setting.getAttribute("aria-checked");
    step();
    buttons[0] = { pressed: false, value: 0 };
    step();
    expect(setting.getAttribute("aria-checked")).toBe(checked);
    online = false;
    act(() => {
        window.dispatchEvent(new Event("gamepaddisconnected"));
    });
    expect(guide()).toBeTruthy();
});

test("in a world: Start opens the panel, B closes it, and moves are felt", () => {
    const leave = claimPad();
    render(<ControllerHost />);
    step();
    press(9);
    // The buttons of this page, drawn as on the controller in hand.
    expect(panel()?.querySelector('[aria-label="Cross"]')).not.toBeNull();
    expect(playEffect).toHaveBeenCalled();
    press(1);
    expect(panel()).toBeNull();
    leave();
});

test("B returns to More when it opened the controller settings", () => {
    const more = jest.fn();
    render(
        <>
            <button data-dock-action="more" onClick={more} />
            <ControllerHost />
        </>
    );
    act(() => setControllerPanelOpen(true, "more"));
    step();
    expect(panel().querySelector('[aria-label="Back to More"]')).not.toBeNull();
    press(1);
    expect(panel()).toBeNull();
    expect(more).toHaveBeenCalledTimes(1);
});

test("Start opens the lobby's menu where the dock has no More", () => {
    const menu = jest.fn();
    const leave = claimPad({ menu });
    render(<ControllerHost />);
    step();
    press(9);
    expect(menu).toHaveBeenCalledTimes(1);
    expect(panel()).toBeNull();
    leave();
});

test("a menu opened with Start gives the world back when B closes it", () => {
    const leave = claimPad();
    function Dock() {
        const [open, setOpen] = React.useState(false);
        const more = React.useRef<HTMLButtonElement>(null);
        return (
            <>
                <div className="experience-dock">
                    <button
                        ref={more}
                        data-dock-action="more"
                        onClick={() => setOpen(true)}
                    />
                </div>
                {open && (
                    <div
                        className="experience-panel"
                        role="dialog"
                        onKeyDown={(event) => {
                            if (event.key !== "Escape") return;
                            setOpen(false);
                            more.current.focus();
                        }}
                    >
                        <button id="inside" />
                    </div>
                )}
            </>
        );
    }
    render(
        <>
            <Dock />
            <ControllerHost />
        </>
    );
    step();
    press(9);
    const inside = document.getElementById("inside");
    expect(inside).not.toBeNull();
    act(() => inside.focus());
    press(1);
    expect(document.getElementById("inside")).toBeNull();
    // Not left on the bottom bar, where Cross would open the menu again.
    expect(document.activeElement).toBe(document.body);
    // From the bar itself, the bar keeps it.
    press(13);
    const more = document.activeElement as HTMLElement;
    expect(more.dataset.dockAction).toBe("more");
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
