/** @jest-environment jsdom */
import React, { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { padJumps, padWalks } from "@features/controller/pagePad";
import { resetPadState } from "../../../games/runtime/src/pad";
import { useTellWorldPad, useWorldMenu } from "./worldMenu";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/** The world's hold on its page, in place of a real frame. */
let mockPage: any = null;
jest.mock("@features/worlds/worldDocument", () => ({
    worldDocument: () => mockPage,
}));

let root: Root;
let heard: ((kind: string, data: any) => void) | null;
let said: unknown[][];
beforeEach(() => {
    heard = null;
    said = [];
    mockPage = {
        send: (...message: unknown[]) => void said.push(message),
        listen: (listener: typeof heard) => {
            heard = listener;
            return () => (heard = null);
        },
    };
    root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    delete (document as any).exitPointerLock;
    delete (navigator as any).getGamepads;
    resetPadState();
    jest.restoreAllMocks();
});

const key = (init: KeyboardEventInit, target: EventTarget = document.body) => {
    const event = new KeyboardEvent("keydown", {
        code: "KeyO",
        bubbles: true,
        cancelable: true,
        ...init,
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
};

describe("the world's side", () => {
    const World = ({ framed = true }) => (useWorldMenu(framed), null);

    test("O is handed to the page, and the mouse let go", () => {
        const exit = jest.fn();
        (document as any).exitPointerLock = exit;
        act(() => root.render(<World />));
        expect(key({})).toBe(true);
        expect(said).toEqual([["menu"]]);
        expect(exit).toHaveBeenCalledTimes(1);
        // Typed, held or with a modifier, it is only an O.
        const field = document.body.appendChild(
            document.createElement("input")
        );
        expect(key({}, field)).toBe(false);
        expect(key({ repeat: true })).toBe(false);
        expect(key({ ctrlKey: true })).toBe(false);
        expect(said).toHaveLength(1);
        act(() => root.unmount());
        expect(key({})).toBe(false);
        root = createRoot(document.createElement("div"));
    });

    test("a world that isn't framed listens to nobody", () => {
        act(() => root.render(<World framed={false} />));
        expect(key({})).toBe(false);
        expect(heard).toBeNull();
    });

    test("the page can navigate the chat but hears only whether it has the focus", async () => {
        jest.spyOn(
            Element.prototype,
            "getBoundingClientRect"
        ).mockImplementation(function (this: Element) {
            return {
                width: 10,
                height: 10,
                left: this.id === "message" ? 100 : 0,
                top: 0,
            } as DOMRect;
        });
        // The chat's button is the page's own, so a closed chat only has
        // what it asks: here, whether to come along on a trip.
        document.body.insertAdjacentHTML(
            "beforeend",
            `
            <section class="lobby-chat" data-chat-place="world">
                <button id="go">Go too</button>
                <div class="chat-input-bar" hidden><input id="message" value="private"></div>
            </section>
            <button id="outside"></button>
        `
        );
        const chat = document.querySelector("section");
        const go = document.getElementById("go");
        const input = chat.querySelector("input");
        input.disabled = true;
        const open = (on: boolean) => {
            chat.toggleAttribute("data-open", on);
            chat.toggleAttribute("data-controller-panel", on);
            input.disabled = !on;
        };
        go.onclick = jest.fn();
        chat.onkeydown = (event) => {
            if (event.key !== "Escape") return;
            input.blur();
            open(false);
        };
        act(() => root.render(<World />));
        const pad = async (action: string) => {
            heard("chat-pad", { action });
            await Promise.resolve();
        };
        const outside = document.getElementById("outside");
        outside.onclick = jest.fn();
        outside.focus();
        await pad("press");
        expect(outside.onclick).not.toHaveBeenCalled();
        outside.setAttribute("aria-modal", "true");
        await pad("focus");
        expect(document.activeElement).toBe(outside);
        outside.removeAttribute("aria-modal");
        await pad("focus");
        expect(document.activeElement).toBe(go);
        await pad("click");
        expect(go.onclick).not.toHaveBeenCalled();
        await pad("press");
        expect(go.onclick).toHaveBeenCalledTimes(1);
        // Past its end: the page has the controller again.
        await pad("down");
        expect(document.activeElement).toBe(document.body);
        // Open, it is a panel: only B leaves it.
        open(true);
        input.focus();
        await pad("right");
        expect(document.activeElement).toBe(input);
        await pad("left");
        expect(document.activeElement).toBe(go);
        await pad("right");
        expect(document.activeElement).toBe(input);
        await pad("back");
        expect(document.activeElement).toBe(document.body);
        expect(chat.hasAttribute("data-open")).toBe(false);
        expect(said).toEqual(
            [true, false, true, false].map((focused) => [
                "chat-focus",
                { focused },
            ])
        );
    });

    test("the controller rests while the page's interface has it", () => {
        act(() => root.render(<World />));
        expect(padWalks()).toBe(true);
        heard("pad", { walks: true, jumps: false });
        expect([padWalks(), padJumps()]).toEqual([true, false]);
        heard("pad", { walks: false, jumps: false });
        expect(padWalks()).toBe(false);
        heard("dock-press", { walks: true });
        expect(padWalks()).toBe(false);
        // Gone, it leaves nothing behind for the next world.
        act(() => root.render(null));
        expect([padWalks(), padJumps()]).toEqual([true, true]);
    });
});

describe("the page's side", () => {
    let frames: FrameRequestCallback[];
    let now: number;
    const step = (ms = 16) => {
        now += ms;
        act(() => frames.splice(0).forEach((frame) => frame(now)));
    };
    const send = jest.fn();
    function Page() {
        useTellWorldPad(useRef({ send }));
        return null;
    }
    beforeEach(() => {
        send.mockClear();
        frames = [];
        now = 0;
        jest.spyOn(window, "requestAnimationFrame").mockImplementation(
            (frame) => frames.push(frame)
        );
        // jsdom lays nothing out: every element is a visible 10 px box.
        jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
            width: 10,
            height: 10,
        } as DOMRect);
    });

    test("says so while a panel is open, again and again, then once more", () => {
        (navigator as any).getGamepads = () => [
            {
                id: "Pad",
                index: 0,
                mapping: "standard",
                connected: true,
                axes: [0, 0, 0, 0],
                buttons: [],
            },
        ];
        act(() => root.render(<Page />));
        act(() => void window.dispatchEvent(new Event("gamepadconnected")));
        step();
        expect(send).not.toHaveBeenCalled();
        const panel = document.body.appendChild(document.createElement("div"));
        panel.setAttribute("role", "dialog");
        step();
        expect(send).toHaveBeenLastCalledWith("pad", {
            walks: false,
            jumps: false,
        });
        step();
        expect(send).toHaveBeenCalledTimes(1);
        // For a world that started meanwhile.
        step(500);
        expect(send).toHaveBeenCalledTimes(2);
        panel.remove();
        step();
        expect(send).toHaveBeenLastCalledWith("pad", {
            walks: true,
            jumps: true,
        });
        step(2000);
        expect(send).toHaveBeenCalledTimes(3);
    });

    test("looks at nothing without a controller", () => {
        act(() => root.render(<Page />));
        expect(frames).toHaveLength(0);
    });
});
