/** @jest-environment jsdom */
import React, { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { startScreen } from "@styles/tokens/startScreen";
import { useHoldBack } from "./useHoldBack";

let mockDown = false;
jest.mock("../../../games/runtime/src/pad", () => ({
    activePad: () => ({ buttons: [null, { pressed: mockDown }] }),
}));
const back = jest.fn();
const leave = jest.fn();
let root: Root;
let clock: number;
let frame: FrameRequestCallback;
const button = () =>
    document.querySelector<HTMLButtonElement>("[data-menu-back]");
const progress = () => Number(button().style.getPropertyValue("--held"));
const tick = (ms = 16) =>
    act(() => {
        clock += ms;
        frame(clock);
    });
const press = (down: boolean) =>
    act(() => {
        document.activeElement.dispatchEvent(
            new KeyboardEvent(down ? "keydown" : "keyup", {
                key: "Escape",
                bubbles: true,
            })
        );
    });
function Menu({ able = true }) {
    const ref = useRef<HTMLButtonElement>(null);
    const hold = useHoldBack(ref, { able, back, leave });
    return (
        <section
            data-oncyber-menu=""
            role="dialog"
            aria-modal="true"
            onKeyDown={() => hold.down(clock)}
            onKeyUp={() => hold.up(clock)}
        >
            <button data-menu-back="" autoFocus ref={ref}>
                Back
            </button>
        </section>
    );
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    mockDown = false;
    clock = 100;
    jest.spyOn(performance, "now").mockImplementation(() => clock);
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((next) => {
        frame = next;
        return 1;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 20,
        height: 20,
    } as DOMRect);
    root = createRoot(document.body.appendChild(document.createElement("div")));
    act(() => root.render(<Menu />));
    tick();
});
afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.restoreAllMocks();
    jest.clearAllMocks();
});
test("a tap goes back and a deliberate hold leaves only once", () => {
    press(true);
    tick(80);
    press(false);
    expect(back).toHaveBeenCalledTimes(1);
    mockDown = true;
    tick();
    tick(startScreen.holdMs / 2);
    expect(progress()).toBeGreaterThan(0);
    tick(startScreen.holdMs);
    tick(startScreen.holdMs);
    expect(leave).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
});
test("a sidebar owns B and closing it cannot pass a held button into Start", () => {
    const modal = document.body.appendChild(document.createElement("div"));
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.tabIndex = -1;
    modal.focus();
    tick();
    mockDown = true;
    tick();
    tick(startScreen.holdMs);
    expect(leave).not.toHaveBeenCalled();
    modal.remove();
    button().focus();
    tick();
    tick(startScreen.holdMs);
    mockDown = false;
    tick();
    expect(leave).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    mockDown = true;
    tick();
    mockDown = false;
    tick();
    expect(back).toHaveBeenCalledTimes(1);
});
test("a modal covering Start cancels Escape before the next animation frame", () => {
    press(true);
    const modal = document.body.appendChild(document.createElement("dialog"));
    modal.open = true;
    press(false);
    expect(back).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
});
test("the payment prompt blocks an ongoing hold before focus changes", () => {
    mockDown = true;
    tick();
    tick(startScreen.holdMs / 2);
    expect(progress()).toBeGreaterThan(0);
    const checkout = document.body.appendChild(document.createElement("div"));
    checkout.setAttribute("role", "dialog");
    checkout.dataset.gameOverlay = "purchase";
    tick(startScreen.holdMs);
    expect(progress()).toBe(0);
    checkout.remove();
    tick(startScreen.holdMs);
    mockDown = false;
    tick();
    expect(leave).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
});
test.each(["blur", "hidden"])(
    "%s cancels a partial hold even if no frame runs while away",
    (why) => {
        const state = jest.spyOn(document, "visibilityState", "get");
        const visibility = (value: "visible" | "hidden") => {
            state.mockReturnValue(value);
            document.dispatchEvent(new Event("visibilitychange"));
        };
        press(true);
        tick(startScreen.holdMs / 2);
        expect(progress()).toBeGreaterThan(0);
        if (why === "blur") window.dispatchEvent(new Event("blur"));
        else visibility("hidden");
        expect(progress()).toBe(0);
        clock += 2 * startScreen.holdMs;
        if (why === "blur") window.dispatchEvent(new Event("focus"));
        else visibility("visible");
        tick();
        press(false);
        expect(leave).not.toHaveBeenCalled();
        expect(back).not.toHaveBeenCalled();
        press(true);
        tick(startScreen.holdMs);
        press(false);
        expect(leave).toHaveBeenCalledTimes(1);
    }
);
test("turning off hold while a panel opens clears its progress and keeps tap-to-back", () => {
    press(true);
    tick(startScreen.holdMs / 2);
    act(() => root.render(<Menu able={false} />));
    expect(progress()).toBe(0);
    press(false);
    expect(back).not.toHaveBeenCalled();
    press(true);
    expect(back).toHaveBeenCalledTimes(1);
    expect(leave).not.toHaveBeenCalled();
});
