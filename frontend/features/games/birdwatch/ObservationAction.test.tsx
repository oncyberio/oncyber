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
    // The key itself is left to the browser, which cancels the dialog.
    act(
        () =>
            void observe().dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
            )
    );
    expect(leave).toHaveBeenCalledTimes(2);
});

test("on the keyboard the keys are drawn", () => {
    render();
    expect(
        [...document.querySelectorAll("kbd")].map((key) => key.textContent)
    ).toEqual(["E", "O"]);
});
