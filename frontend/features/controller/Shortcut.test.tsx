/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { resetPadState } from "../../../games/runtime/src/pad";
import Shortcut, { keyText } from "./Shortcut";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const XBOX = "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)";
const PS5 = "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c)";
type FakePad = ReturnType<typeof fakePad>;
const fakePad = (id: string, index = 0) => ({
    id,
    index,
    mapping: "standard",
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
});

let root: Root;
let box: HTMLElement;
let frames: Map<number, FrameRequestCallback>;
let pads: FakePad[];
let coarse: boolean;

const render = (children: React.ReactNode) => act(() => root.render(children));
const step = () =>
    act(() => {
        const due = [...frames.values()];
        frames.clear();
        due.forEach((frame) => frame(0));
    });
const press = (pad: FakePad, button = 0) => {
    pad.buttons[button] = { pressed: true, value: 1 };
    step();
    pad.buttons[button] = { pressed: false, value: 0 };
    step();
};
const connect = (...next: FakePad[]) => {
    pads = next;
    act(() => void window.dispatchEvent(new Event("gamepadconnected")));
};
const key = () =>
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown")));
const touch = () =>
    act(() => {
        const event = new Event("pointerdown") as any;
        event.pointerType = "touch";
        window.dispatchEvent(event);
    });
const cap = () => box.querySelector<HTMLElement>("[data-shortcut]");
const glyph = () =>
    cap()?.querySelector("svg")?.getAttribute("aria-label") ?? null;

beforeEach(() => {
    resetPadState();
    frames = new Map();
    pads = [];
    coarse = false;
    let id = 0;
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => {
        frames.set(++id, frame);
        return id;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation((one) => {
        frames.delete(one);
    });
    (navigator as any).getGamepads = () => pads;
    (window as any).matchMedia = (query: string) => ({
        matches: query.includes("coarse") ? coarse : !coarse,
        addEventListener: () => {},
        removeEventListener: () => {},
    });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    jest.restoreAllMocks();
    delete (navigator as any).getGamepads;
    delete (window as any).matchMedia;
});

test("a key cap for the keyboard, and nothing polls without a controller", () => {
    render(<Shortcut keyboard="M" pad="button-start" />);
    expect(cap().textContent).toBe("M");
    expect(cap().tagName).toBe("KBD");
    // The control says it with aria-keyshortcuts; this is the picture.
    expect(cap().getAttribute("aria-hidden")).toBe("true");
    expect(frames.size).toBe(0);
});

test("keys read as this computer writes them", () => {
    expect(keyText("Control+M", false)).toBe("Ctrl+M");
    expect(keyText("Control+M", true)).toBe("⌃M");
    expect(keyText("Escape", false)).toBe("Esc");
    expect(keyText("Enter", true)).toBe("↵");
    expect(keyText("O", true)).toBe("O");
});

test.each([
    [XBOX, "Menu", "A"],
    [PS5, "Options", "Cross"],
])("the controller's own picture: %s", (id, start, select) => {
    const pad = fakePad(id);
    render(<Shortcut keyboard="O" pad="button-start" />);
    connect(pad);
    // Plugged in is not in use.
    expect(cap().textContent).toBe("O");
    press(pad);
    expect(cap().dataset.shortcut).toBe("pad");
    expect(glyph()).toBe(start);
    render(<Shortcut keyboard="Enter" pad="menu-select" />);
    expect(glyph()).toBe(select);
});

test("it follows the device: controller, another controller, keyboard, unplugged", () => {
    const xbox = fakePad(XBOX, 0);
    const ps5 = fakePad(PS5, 1);
    render(<Shortcut keyboard="O" pad="button-start" />);
    connect(xbox, ps5);
    press(xbox);
    expect(glyph()).toBe("Menu");
    press(ps5);
    expect(glyph()).toBe("Options");
    key();
    expect(cap().textContent).toBe("O");
    press(xbox);
    expect(glyph()).toBe("Menu");
    pads = [];
    act(() => void window.dispatchEvent(new Event("gamepaddisconnected")));
    expect(cap().textContent).toBe("O");
    expect(frames.size).toBe(0);
});

test("nothing on a screen that is only touched, until it gets keys or a controller", () => {
    coarse = true;
    // As the page opens, before anything is touched.
    jest.isolateModules(() => {
        expect(require("./shortcutDevice").shortcutDevice()).toBeNull();
    });
    const pad = fakePad(PS5);
    touch();
    render(<Shortcut keyboard="O" pad="button-start" />);
    expect(box.innerHTML).toBe("");
    // A keyboard of its own for a tablet.
    key();
    expect(cap().textContent).toBe("O");
    touch();
    expect(cap()).toBeNull();
    connect(pad);
    press(pad);
    expect(glyph()).toBe("Options");
    touch();
    expect(cap()).toBeNull();
});

test("a laptop keeps its keys while its screen is touched", () => {
    render(<Shortcut keyboard="O" pad="button-start" />);
    touch();
    expect(cap().textContent).toBe("O");
});

test("no label where the action has no shortcut on the device in use", () => {
    const pad = fakePad(XBOX);
    render(<Shortcut keyboard="M" />);
    expect(cap().textContent).toBe("M");
    connect(pad);
    press(pad);
    expect(cap()).toBeNull();
    render(<Shortcut pad="button-y" />);
    expect(glyph()).toBe("Y");
    key();
    expect(cap()).toBeNull();
});

test("Enter and A show only on the control that has the focus", () => {
    const pad = fakePad(PS5);
    render(
        <>
            <button>
                Rematch
                <Shortcut keyboard="Enter" pad="menu-select" focused />
            </button>
            <button>Next game</button>
        </>
    );
    const [rematch, next] = box.querySelectorAll("button");
    const drawn = () => getComputedStyle(cap()).display !== "none";
    // As ControllerHost marks the page while a controller is in use.
    document.documentElement.dataset.input = "gamepad";
    connect(pad);
    press(pad);
    next.focus();
    expect(drawn()).toBe(false);
    rematch.focus();
    expect(drawn()).toBe(true);
    expect(glyph()).toBe("Cross");
    delete document.documentElement.dataset.input;
});

test("the server draws none, so a phone never sees a key flash by", () => {
    expect(renderToString(<Shortcut keyboard="O" pad="button-start" />)).toBe(
        ""
    );
});
