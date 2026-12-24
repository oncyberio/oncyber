/** @jest-environment jsdom */
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { resetPadState } from "../../../games/runtime/src/pad";
import { padMap } from "../../../games/runtime/src/padLayout";
import ControllerRemap from "./ControllerRemap";
import {
    clearGameButtons,
    controllerGameButtons,
    controllerRemapOpen,
    offerGameButtons,
    setControllerRemapOpen,
} from "./controllerStore";
import { ownsPad, pressStart } from "./pagePad";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const map = padMap(
    {
        shoot: { gamepad: "button-b", group: "attack" },
        pass: { gamepad: "button-a", group: "attack" },
        tackle: { gamepad: "button-b", group: "defence" },
        sprint: { gamepad: "right-trigger", note: "With {shoot}: a burst" },
        pause: { gamepad: "button-select", fixed: true },
    },
    [{ label: "Classic", buttons: { shoot: "button-x" } }]
);
let root: Root;
let frames: Map<number, FrameRequestCallback>;
let id = 0;
let now = 0;
const buttons = Array.from({ length: 17 }, () => ({
    pressed: false,
    value: 0,
}));
const pad = { id: "", index: 0, connected: true, axes: [0, 0, 0, 0], buttons };
const step = () => {
    const due = [...frames.values()];
    frames.clear();
    now += 400;
    due.forEach((frame) => frame(now));
};
const press = (...order: number[]) =>
    act(() => {
        for (const index of order) {
            buttons[index] = { pressed: true, value: 1 };
            step();
            buttons[index] = { pressed: false, value: 0 };
            step();
        }
    });
const [CROSS, CIRCLE, R1, UP, DOWN, RIGHT] = [0, 1, 5, 12, 13, 15];
const shadow = () => document.querySelector("[data-pad-remap]")?.shadowRoot;
const row = (name: string) =>
    [...shadow()!.querySelectorAll<HTMLElement>(".row")].find((one) =>
        one.querySelector(".what")!.textContent!.startsWith(name)
    )!;
const on = (name: string) =>
    row(name).querySelector("svg")!.getAttribute("aria-label");
const open = (id = "Wireless Controller (Vendor: 054c)") => {
    pad.id = id;
    act(() => {
        offerGameButtons("ball", map);
        setControllerRemapOpen(true);
    });
};

beforeEach(() => {
    localStorage.clear();
    frames = new Map();
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => {
        frames.set(++id, frame);
        return id;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation((one) => {
        frames.delete(one);
    });
    (navigator as any).getGamepads = () => [pad];
    root = createRoot(document.body.appendChild(document.createElement("div")));
    act(() => root.render(<ControllerRemap />));
});
afterEach(() => {
    act(() => clearGameButtons());
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.restoreAllMocks();
    delete (navigator as any).getGamepads;
    resetPadState();
});

test("nothing opens until a game says which buttons it uses", () => {
    act(() => setControllerRemapOpen(true));
    expect(controllerRemapOpen()).toBe(false);
    expect(shadow()).toBeUndefined();
});

test("pick a row, pick another: the two swap and are kept for the game", () => {
    open();
    expect(on("Shoot")).toBe("Circle");
    press(CROSS, DOWN, CROSS);
    expect(on("Shoot")).toBe("Cross");
    expect(on("Pass")).toBe("Circle");
    expect(row("Shoot").hasAttribute("data-at")).toBe(true);
    expect(localStorage.getItem("oncyber:pad-layout:ball")).toContain("attack");
    // The other group has its own.
    press(RIGHT);
    expect(on("Tackle")).toBe("Circle");
    // The next visit starts with it.
    act(() => clearGameButtons());
    act(() => offerGameButtons("ball", map));
    expect(controllerGameButtons()!.layout.attack["button-b"]).toBe("button-a");
});

test("or press the button wanted; Circle first cancels, then closes", () => {
    open();
    press(CROSS, CIRCLE);
    expect(controllerRemapOpen()).toBe(true);
    press(CROSS, R1);
    expect(on("Shoot")).toBe("R1");
    press(CIRCLE);
    expect(controllerRemapOpen()).toBe(false);
    expect(shadow()).toBeUndefined();
});

test("layouts: the game's own, the ones it offers, and the player's", () => {
    open();
    press(CROSS, R1, UP);
    const layout = () => shadow()!.querySelector(".preset b")!.textContent;
    expect(layout()).toBe("Custom");
    press(RIGHT);
    expect([layout(), on("Shoot")]).toEqual(["Default", "Circle"]);
    press(RIGHT);
    expect([layout(), on("Shoot")]).toEqual(["Classic", "Square"]);
    press(RIGHT);
    expect([layout(), on("Shoot")]).toEqual(["Custom", "R1"]);
});

test("a fixed row stays, and notes draw the button of now", () => {
    open();
    act(() => row("Pause").click());
    expect(shadow()!.querySelector("[data-picked]")).toBeNull();
    expect(shadow()!.querySelector(".says")!.textContent).toContain("stays");
    press(R1);
    act(() => row("Shoot").click());
    press(R1);
    expect(
        row("Sprint").querySelector("em svg")!.getAttribute("aria-label")
    ).toBe("R1");
});

test("an Xbox controller reads its own names; a mouse swaps too", () => {
    open("Xbox Wireless Controller");
    expect(on("Shoot")).toBe("B");
    act(() => row("Shoot").click());
    act(() => row("Pass").click());
    expect([on("Shoot"), on("Pass")]).toEqual(["A", "B"]);
});

test("the page leaves the controller to the screen, and Start closes it", () => {
    expect(ownsPad()).toBe(true);
    open();
    expect(ownsPad()).toBe(false);
    act(() => pressStart(document, 1e9));
    expect(controllerRemapOpen()).toBe(false);
});
