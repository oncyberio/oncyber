/** @jest-environment jsdom */
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { resetPadState } from "../../../games/runtime/src/pad";
import ControllerHost from "./ControllerHost";
import {
    closeOncyberMenu,
    controllerPanelOpen,
    openOncyberMenu,
    setControllerPanelOpen,
    subscribeControllerSettings,
} from "./controllerStore";
import { claimPad } from "./pagePad";
import useController from "@features/landing-carousel/console/useController";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const render = (children: React.ReactNode) => {
    const box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    act(() => root.render(children));
};
const panel = () => document.querySelector("[data-controller-panel]");
const menu = () => document.querySelector<HTMLElement>("[data-oncyber-menu]");
const row = (label: string) =>
    [...menu().querySelectorAll<HTMLElement>("button, a")].find((one) =>
        one.textContent.startsWith(label)
    );

let frames: Map<number, FrameRequestCallback>;
let id = 0;
let now = 0;
const buttons = Array.from({ length: 17 }, () => ({
    pressed: false,
    value: 0,
}));
const playEffect = jest.fn(() => Promise.resolve());
const PS5 = "Wireless Controller (Vendor: 054c)";
const XBOX = "Xbox Wireless Controller (Vendor: 045e)";
const pad = {
    id: PS5,
    mapping: "standard",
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
    pad.id = PS5;
});

test("in full screen the menu goes where the screen is", async () => {
    const exit = jest.fn(async () => {});
    let element: Element | null = null;
    Object.defineProperties(document, {
        fullscreenElement: { configurable: true, get: () => element },
        exitFullscreen: { configurable: true, value: exit },
    });
    const fill = (next: Element | null) => {
        element = next;
        act(() => void document.dispatchEvent(new Event("fullscreenchange")));
    };
    try {
        render(<ControllerHost />);
        const space = document.body.appendChild(document.createElement("div"));
        // A space on a phone, alone on the screen with what is in it.
        fill(space);
        act(() => openOncyberMenu());
        expect(space.contains(menu())).toBe(true);
        expect(document.activeElement).toBe(row("Resume"));
        act(() => closeOncyberMenu());
        // A game's page fills the screen whole.
        fill(document.documentElement);
        act(() => openOncyberMenu());
        expect(space.contains(menu())).toBe(false);
        expect(menu()).toBeTruthy();
        act(() => closeOncyberMenu());
        expect(exit).not.toHaveBeenCalled();
        // Nothing can be drawn over a frame: it gives the screen back.
        fill(document.body.appendChild(document.createElement("iframe")));
        act(() => openOncyberMenu());
        expect(exit).toHaveBeenCalledTimes(1);
    } finally {
        act(() => closeOncyberMenu());
        fill(null);
        delete (document as any).fullscreenElement;
        delete (document as any).exitFullscreen;
    }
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

test.each([
    [PS5, "Cross", "Circle"],
    [XBOX, "A", "B"],
])("in a world: Start opens the menu, B closes it: %s", (id, select, back) => {
    pad.id = id;
    const leave = claimPad();
    render(<ControllerHost />);
    step();
    press(9);
    expect(document.activeElement).toBe(row("Resume"));
    // The buttons of this page, drawn as on the controller in hand.
    expect(
        row("Resume").querySelector(`[aria-label="${select}"]`)
    ).toBeTruthy();
    expect(menu().querySelector(`header [aria-label="${back}"]`)).toBeTruthy();
    expect(playEffect).toHaveBeenCalled();
    press(1);
    expect(menu()).toBeNull();
    // Start is the way out as well as in.
    press(9);
    expect(menu()).toBeTruthy();
    press(9);
    expect(menu()).toBeNull();
    leave();
});

test("the controller's settings are in the menu, with the way back", () => {
    const leave = claimPad();
    render(<ControllerHost />);
    step();
    press(9);
    // Its own button goes straight to a page of it.
    press(3);
    act(() => row("Controller").click());
    expect(menu()).toBeNull();
    expect(panel().textContent).toContain("Vibration");
    press(1);
    expect(panel()).toBeNull();
    expect(menu().dataset.state).toBe("settings");
    press(1);
    expect(menu().dataset.state).toBe("menu");
    expect(document.activeElement).toBe(row("Settings"));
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

test("the menu leads to the lobby's own where the dock has no More", () => {
    const more = jest.fn();
    const leave = claimPad({ menu: more });
    render(<ControllerHost />);
    step();
    press(9);
    expect(more).not.toHaveBeenCalled();
    act(() => row("More").click());
    expect(more).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
    leave();
});

test("More, opened from the menu, gives the world back when B closes it", () => {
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
    act(() => row("More").click());
    expect(menu()).toBeNull();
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

/** Home as it is on the page: its own input loop, and its account button. */
function Home({ account }: { account(): void }) {
    const root = React.useRef<HTMLDivElement>(null);
    const paused = React.useSyncExternalStore(
        subscribeControllerSettings,
        controllerPanelOpen
    );
    useController(root, {
        paused,
        browsing: true,
        sound() {},
        back() {},
        launch() {},
    } as any);
    return (
        <div
            ref={root}
            data-machine="home-console"
            data-console-input={!paused || undefined}
        >
            <button className="account-profile" onClick={account} />
        </div>
    );
}
test.each([true, false])(
    "Start is the menu on Home too, whoever hears it first (Home first: %s)",
    (first) => {
        const account = jest.fn();
        const home = <Home account={account} />;
        render(
            <>
                {first && home}
                <ControllerHost />
                {!first && home}
            </>
        );
        step();
        press(9);
        expect(menu()).toBeTruthy();
        expect(account).not.toHaveBeenCalled();
        // Nothing is behind Home, so there is nowhere to go back to.
        expect(row("Back to")).toBeUndefined();
        press(1);
        expect(menu()).toBeNull();
        press(9);
        press(9);
        expect(menu()).toBeNull();
        // The account itself still opens for a hand on the page.
        act(() =>
            document.querySelector<HTMLElement>(".account-profile").click()
        );
        expect(account).toHaveBeenCalledTimes(1);
    }
);

test("the d-pad crosses between a world's dock and chat, A opens and B returns", () => {
    const leave = claimPad();
    function Room() {
        const [open, setOpen] = React.useState(false);
        const toggle = React.useRef<HTMLButtonElement>(null);
        return (
            <>
                <div className="experience-dock">
                    <button id="mic" />
                </div>
                <section
                    className="lobby-chat"
                    data-chat-place="world"
                    data-controller-panel={open || undefined}
                    onKeyDown={(event) => {
                        if (event.key !== "Escape") return;
                        event.preventDefault();
                        setOpen(false);
                        toggle.current.focus();
                    }}
                >
                    <button
                        id="chat"
                        data-chat-toggle=""
                        ref={toggle}
                        aria-expanded={open}
                        onClick={() => setOpen(true)}
                    />
                    {open && <input autoFocus id="composer" />}
                </section>
            </>
        );
    }
    try {
        render(
            <>
                <Room />
                <ControllerHost />
            </>
        );
        step();
        press(13);
        expect(document.activeElement.id).toBe("mic");
        press(14);
        expect(document.activeElement.id).toBe("chat");
        press(0);
        expect(document.activeElement.id).toBe("composer");
        press(1);
        expect(document.activeElement.id).toBe("chat");
        press(15);
        expect(document.activeElement.id).toBe("mic");
    } finally {
        leave();
    }
});

test("the page routes d-pad, A and B into a framed chat and keeps Start and its own menu", () => {
    const chat = jest.fn((action: string) => {
        const frame = document.querySelector("iframe");
        if (action === "focus") frame.focus();
        return document.activeElement === frame;
    });
    const leave = claimPad({ chat });
    try {
        render(
            <>
                <div className="experience-dock">
                    <button id="mic" />
                </div>
                <iframe title="world" />
                <ControllerHost />
            </>
        );
        step();
        press(13);
        expect(document.activeElement.id).toBe("mic");
        chat.mockClear();
        press(14);
        press(12);
        press(0);
        press(1);
        expect(chat.mock.calls).toEqual([
            ["focus"],
            ["up"],
            ["press"],
            ["back"],
        ]);
        press(9);
        expect(menu()).toBeTruthy();
        press(13);
        press(1);
        expect(menu()).toBeNull();
        expect(chat).toHaveBeenCalledTimes(4);
    } finally {
        leave();
    }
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
