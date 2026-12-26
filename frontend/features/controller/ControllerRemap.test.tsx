/** @jest-environment jsdom */
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { readPadState, resetPadState } from "../../../games/runtime/src/pad";
import { padMap } from "../../../games/runtime/src/padLayout";
import ControllerRemap from "./ControllerRemap";
import {
    clearGameButtons,
    controllerGameButtons,
    controllerRemapOpen,
    offerGameButtons,
    setControllerRemapOpen,
    worldButton,
} from "./controllerStore";
import { ownsPad, pressStart } from "./pagePad";
import { worldInput } from "./worldPad";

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
    jest.useFakeTimers();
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
    act(() => setControllerRemapOpen(false));
    act(() => clearGameButtons());
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.useRealTimers();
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
    // It fades, and the page doesn't hear Circle until it is gone.
    expect(document.querySelector("[data-leaving]")).not.toBeNull();
    expect(ownsPad()).toBe(false);
    act(() => void jest.runOnlyPendingTimers());
    expect(shadow()).toBeUndefined();
    expect(ownsPad()).toBe(true);
});

test("Done is top right with the button that does it, or a cross", () => {
    open("Xbox Wireless Controller");
    const done = () => shadow()!.querySelector<HTMLElement>("header .done")!;
    expect(done().textContent).toContain("Done");
    expect(done().querySelector("svg")!.getAttribute("aria-label")).toBe("B");
    // While a row is picked, B lets go of it first.
    press(CROSS);
    expect(shadow()!.querySelector("[data-picking]")).not.toBeNull();
    act(() => done().click());
    expect(controllerRemapOpen()).toBe(false);
});

test("the lobby and spaces have buttons to change with no game about", () => {
    pad.id = "Xbox Wireless Controller";
    act(() => setControllerRemapOpen(true, "world"));
    expect(on("Jump")).toBe("A");
    press(CROSS, R1);
    expect(on("Jump")).toBe("RB");
    expect([worldButton("button-a"), worldButton("right-bumper")]).toEqual([
        "right-bumper",
        "button-a",
    ]);
    const still = readPadState(pad as any);
    buttons[R1] = { pressed: true, value: 1 };
    expect(worldInput(readPadState(pad as any, still), 0.016).jump).toBe(true);
    buttons[R1] = { pressed: false, value: 0 };
    buttons[CROSS] = { pressed: true, value: 1 };
    expect(worldInput(readPadState(pad as any, still), 0.016).jump).toBe(false);
    buttons[CROSS] = { pressed: false, value: 0 };
    // Kept apart from any game's, and Back stays where every menu has it.
    expect(localStorage.getItem("oncyber:pad-layout:oncyber-world")).toContain(
        "right-bumper"
    );
    expect(row("Back").hasAttribute("data-fixed")).toBe(true);
    act(() => clearGameButtons());
    expect(controllerRemapOpen()).toBe(true);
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
