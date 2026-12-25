/** @jest-environment jsdom */
import React, { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { padBack, padPress } from "@features/controller/pagePad";
import { ObservationAction } from "./ObservationAction";

let mockPad: "playstation" | null;
jest.mock("@features/controller/PadGlyph", () => ({
    usePadInHand: () => mockPad,
    PadGlyph: ({ name }: { name: string }) => <i data-glyph={name} />,
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let choose: jest.Mock, leave: jest.Mock;
beforeEach(() => {
    jest.useFakeTimers();
    mockPad = null;
    choose = jest.fn();
    leave = jest.fn();
    root = createRoot(document.body.appendChild(document.createElement("div")));
    // jsdom lays nothing out: every element is a visible 10 px box.
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 10,
        height: 10,
    } as DOMRect);
});
afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.restoreAllMocks();
    jest.useRealTimers();
});

function render(change: Partial<Parameters<typeof ObservationAction>[0]> = {}) {
    act(() =>
        root.render(
            <ObservationAction
                dialog={createRef()}
                name="Ziggy"
                place="The Last Light"
                price="0.42"
                confirmed={false}
                swapping={false}
                label="Getting total…"
                disabled={false}
                choose={choose}
                leave={leave}
                {...change}
            />
        )
    );
    document.querySelector("dialog").setAttribute("open", "");
    observe().focus();
}
const observe = () =>
    document.querySelector<HTMLButtonElement>("[data-observe]");
const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

test("on a controller A observes, and only once the price has been up a moment", () => {
    mockPad = "playstation";
    render();
    expect(document.querySelectorAll("kbd")).toHaveLength(0);
    expect(observe().querySelector('[data-glyph="menu-select"]')).toBeTruthy();
    act(() => padPress(observe()));
    expect(choose).not.toHaveBeenCalled();
    wait(350);
    act(() => padPress(observe()));
    act(() => padPress(observe()));
    expect(choose).toHaveBeenCalledTimes(1);
});

test("a click made by a script never observes", () => {
    render();
    wait(350);
    act(() => observe().click());
    expect(choose).not.toHaveBeenCalled();
});

test("on a controller B stops watching, also while the wallet works", () => {
    mockPad = "playstation";
    render();
    act(() => padBack());
    expect(leave).toHaveBeenCalledTimes(1);
    render({ price: undefined, disabled: true, label: "Processing…" });
    expect(observe().querySelector("[data-glyph]")).toBeNull();
    act(() => padBack());
    expect(leave).toHaveBeenCalledTimes(2);
    expect(choose).not.toHaveBeenCalled();
    // A key made by a script is nobody's.
    act(
        () =>
            void observe().dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
            )
    );
    expect(leave).toHaveBeenCalledTimes(2);
});

test("on the keyboard the keys are drawn, also while the price renews", () => {
    const keys = () =>
        [...document.querySelectorAll("kbd")].map((key) => key.textContent);
    render();
    expect(keys()).toEqual(["E", "O"]);
    wait(350);
    render({ disabled: true });
    expect(keys()).toEqual(["E", "O"]);
    expect(observe().textContent).toBe("OObserve onchain · $0.42");
    expect(observe().hasAttribute("aria-keyshortcuts")).toBe(false);
    mockPad = "playstation";
    render({ disabled: true });
    act(() => padPress(observe()));
    expect(choose).not.toHaveBeenCalled();
    render({ price: undefined, disabled: true, label: "Paying…" });
    expect(observe().querySelector("[data-glyph]")).toBeNull();
});

test("once it is paid for, a visitor walks on instead of stopping it", () => {
    render({ price: undefined, disabled: true, label: "Paying…" });
    const away = () => document.querySelector("dialog button").textContent;
    expect(away()).toContain("Stop watching");
    render({
        price: undefined,
        disabled: true,
        label: "Confirming…",
        sent: true,
    });
    expect(away()).toContain("Walk on");
});
