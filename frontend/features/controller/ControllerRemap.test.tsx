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
const [CROSS, CIRCLE, R1, L2, R2, UP, DOWN, LEFT, RIGHT] = [
    0, 1, 5, 6, 7, 12, 13, 14, 15,
];
const shadow = () => document.querySelector("[data-pad-remap]")?.shadowRoot;
const row = (name: string) =>
    [...shadow()!.querySelectorAll<HTMLElement>(".row")].find((one) =>
        one.querySelector(".what")!.textContent!.startsWith(name)
    )!;
const label = (one: Element | null) =>
    one!.querySelector("svg")!.getAttribute("aria-label");
const on = (name: string) => label(row(name));
/** The layout on top, and what is said to differ in it. */
const layout = () =>
    shadow()!.querySelector(".name span:not([data-gone])")!.textContent;
const differs = () =>
    [...shadow()!.querySelectorAll(".keys small span")].map(
        (one) => `${one.lastChild!.textContent} ${label(one)}`
    );
/** The side running is on. */
const runsOn = () => label(shadow()!.querySelector(".run [data-on]"));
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
    // Past the layout, running and what is on R2.
    press(DOWN, DOWN, DOWN, CROSS, DOWN, CROSS);
    expect(on("Shoot")).toBe("Cross");
    expect(on("Pass")).toBe("Circle");
    expect(row("Shoot").hasAttribute("data-at")).toBe(true);
    expect(localStorage.getItem("oncyber:pad-layout:ball")).toContain("attack");
    // The other group has its own.
    press(R1);
    expect(on("Tackle")).toBe("Circle");
    // The next visit starts with it.
    act(() => clearGameButtons());
    act(() => offerGameButtons("ball", map));
    expect(controllerGameButtons()!.layout.attack["button-b"]).toBe("button-a");
});

test("or press the button wanted; Circle first lets go, then closes", () => {
    open();
    press(DOWN, DOWN, DOWN, CROSS);
    expect(row("Shoot").hasAttribute("data-picked")).toBe(true);
    press(CIRCLE);
    expect(shadow()!.querySelector("[data-picked]")).toBeNull();
    expect(on("Shoot")).toBe("Circle");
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

test("the way back wears the button that does it", () => {
    open("Xbox Wireless Controller");
    const done = shadow()!.querySelector<HTMLElement>(".done")!;
    expect(done.getAttribute("aria-label")).toBe("Done");
    expect(label(done)).toBe("B");
    act(() => done.click());
    expect(controllerRemapOpen()).toBe(false);
});

test("the lobby and spaces have buttons to change with no game about", () => {
    pad.id = "Xbox Wireless Controller";
    act(() => setControllerRemapOpen(true, "world"));
    // Nothing to flip through: the one layout there is.
    expect(layout()).toBe("Default");
    expect(shadow()!.querySelector(".layout[data-one]")).not.toBeNull();
    expect(on("Jump")).toBe("A");
    act(() => row("Jump").click());
    press(R1);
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

test("L2 and R2 flip the layout, which is in use at once", () => {
    open();
    expect([layout(), ...differs()]).toEqual(["Default", "Shoot Circle"]);
    press(R2);
    expect([layout(), ...differs()]).toEqual(["Classic", "Shoot Square"]);
    expect(on("Shoot")).toBe("Square");
    expect(controllerGameButtons()!.layout.attack["button-b"]).toBe("button-x");
    // Round again, from anywhere on the screen.
    press(DOWN, DOWN, DOWN, R2);
    expect(layout()).toBe("Default");
    press(L2);
    expect(layout()).toBe("Classic");
    // On the name itself, left and right do the same.
    press(UP, UP, UP, LEFT);
    expect(layout()).toBe("Default");
    const next = () =>
        shadow()!.querySelector<HTMLElement>('[aria-label="Next layout"]')!;
    act(() => next().click());
    expect(layout()).toBe("Classic");
});

test("a picked action takes L2 and R2 like any other button", () => {
    open();
    press(DOWN, DOWN, DOWN, CROSS, L2);
    expect([layout(), on("Shoot")]).toEqual(["Custom", "L2"]);
});

test("the player's own layout stays to flip back to", () => {
    open();
    press(DOWN, DOWN, DOWN, CROSS, R1);
    expect([layout(), ...differs()]).toEqual(["Custom", "Shoot R1"]);
    press(R2);
    expect([layout(), on("Shoot")]).toEqual(["Default", "Circle"]);
    press(CIRCLE);
    act(() => void jest.runOnlyPendingTimers());
    act(() => clearGameButtons());
    open();
    expect(layout()).toBe("Default");
    press(L2);
    expect([layout(), on("Shoot")]).toEqual(["Custom", "R1"]);
});

test("running goes from R2 to R1 and back, in any layout", () => {
    open();
    expect(runsOn()).toBe("R2");
    press(DOWN, RIGHT);
    expect([runsOn(), on("Sprint")]).toEqual(["R1", "R1"]);
    expect(layout()).toBe("Default");
    press(R2);
    expect([layout(), runsOn()]).toEqual(["Classic", "R1"]);
    press(CROSS);
    expect([layout(), runsOn()]).toEqual(["Classic", "R2"]);
});

test("a fixed row stays, and notes draw the button of now", () => {
    open();
    act(() => row("Pause").click());
    expect(shadow()!.querySelector("[data-picked]")).toBeNull();
    expect(shadow()!.querySelector(".says")!.textContent).toContain("stays");
    act(() => row("Shoot").click());
    press(R1);
    // Down in the other column: what runs, with its note.
    act(() => row("Sprint").click());
    press(CIRCLE);
    const note = shadow()!.querySelector(".says > span")!;
    expect([note.textContent, label(note)]).toEqual([
        expect.stringContaining("a burst"),
        "R1",
    ]);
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
