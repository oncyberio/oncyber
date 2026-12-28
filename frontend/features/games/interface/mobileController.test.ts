/** @jest-environment jsdom */
import { mountMobileController } from "../../../../games/runtime/src/mobileController";
import { bindMobileInput } from "../../../../games/runtime/src/mobileInput";
import { guardTouchPlay } from "../../../../games/runtime/src/touchPlay";

// The SDK's two-stick phone controller (games/runtime), as a page sees it.
// Its sums are tested in games/runtime/test/mobileController.test.mjs.

test("mobile keeps the sticks and only shows bound actions without a D-pad", () => {
    const pad = mountMobileController({ send: jest.fn() });
    const visible = () =>
        Array.from(
            pad.root.querySelectorAll<HTMLButtonElement>(
                "button:not([hidden])"
            ),
            (key) => key.dataset.padKey
        );
    try {
        pad.update({
            buttons: new Map([
                ["dpad-up", { label: "Forward" }],
                ["button-a", { label: "Jump" }],
                ["right-trigger", { label: "Sprint" }],
            ]),
        });
        expect(pad.root.querySelector('[data-key="dpad"]')).toBeNull();
        expect(visible()).toEqual([
            "left",
            "right",
            "button-a",
            "right-trigger",
        ]);
        const sprint = pad.root.querySelector('[data-pad-key="right-trigger"]');
        expect(sprint.getAttribute("aria-label")).toBe("R2, Sprint");
        // What the phone check reads (scripts/games/devices.mjs).
        const jump = pad.root.querySelector('[data-pad-key="button-a"]');
        expect(jump.getAttribute("aria-label")).toBe("Cross, Jump");
        expect(jump.querySelector("svg")).not.toBeNull();
        pad.update({
            buttons: new Map([
                ["left-bumper", { label: "Switch" }],
                ["right-trigger", { label: "Sprint" }],
            ]),
        });
        expect(visible()).toEqual([
            "left",
            "right",
            "left-bumper",
            "right-trigger",
        ]);
        expect(pad.root.querySelector('[data-pad-key="right-trigger"]')).toBe(
            sprint
        );
    } finally {
        pad.dispose();
    }
});

test("only shoulders show action names and update them in place on possession changes", () => {
    const pad = mountMobileController({ send: jest.fn() });
    const keys = [
        "left-trigger",
        "left-bumper",
        "right-bumper",
        "right-trigger",
    ];
    const set = (names: string[]) =>
        pad.update({
            buttons: new Map(
                [...keys, "button-a"].map((name, i) => [
                    name,
                    { label: names[i] },
                ])
            ),
        });
    try {
        set(["Shield", "Control", "Finesse", "Sprint", "Pass"]);
        const labels = Array.from(
            pad.root.querySelectorAll("[data-shoulder-action]")
        );
        const text = () => labels.map((node) => node.textContent);
        expect(text()).toEqual(["Shield", "Control", "Finesse", "Sprint"]);
        expect(
            labels.every((node) => node.closest("[data-key=shoulder]"))
        ).toBe(true);
        set(["Jockey", "Switch", "Help", "Sprint", "Press"]);
        expect(text()).toEqual(["Jockey", "Switch", "Help", "Sprint"]);
        const face = pad.root.querySelector("[data-pad-key=button-a]");
        expect(face.textContent).toBe("");
        expect(face.getAttribute("aria-label")).toContain("Press");
        // A name is text, never markup.
        pad.update({
            buttons: new Map([["left-trigger", { label: "<b>Slide</b>" }]]),
        });
        expect(text()).toEqual(["<b>Slide</b>", "", "", ""]);
        expect(labels[0].childElementCount).toBe(0);
    } finally {
        pad.dispose();
    }
});

test("touching just outside the left rim resumes the drag vector and sprint without clicking L3", () => {
    const { matchMedia } = window;
    const orientation = new EventTarget();
    window.matchMedia = () => orientation as MediaQueryList;
    const pad = mountMobileController({ send: jest.fn() });
    const left = pad.root.querySelector<HTMLButtonElement>(
        '[data-pad-key="left"]'
    );
    left.getBoundingClientRect = () =>
        ({ left: 40, top: 240, width: 120, height: 120 } as DOMRect);
    left.setPointerCapture = jest.fn();
    const point = (type: string, pointerId: number, x: number, y: number) =>
        left.dispatchEvent(
            Object.assign(
                new MouseEvent(type, {
                    bubbles: true,
                    cancelable: true,
                    clientX: x,
                    clientY: y,
                }),
                { pointerId }
            )
        );
    try {
        pad.update({
            sprint: "right-trigger",
            buttons: new Map([
                ["right-trigger", { label: "Sprint" }],
                ["left-stick-press", { label: "Power" }],
            ]),
        });
        point("pointerdown", 1, 100, 300);
        point("pointermove", 1, 142, 244);
        const drag = pad.snapshot();
        expect(drag.axes[0]).toBeCloseTo(0.6);
        expect(drag.axes[1]).toBeCloseTo(-0.8);
        expect(drag.buttons[7]).toBe(1);
        point("pointerup", 1, 142, 244);
        expect(pad.snapshot().buttons.every((value) => !value)).toBe(true);

        point("pointerdown", 2, 142, 244);
        expect(left.setPointerCapture).toHaveBeenCalledWith(2);
        expect(pad.snapshot()).toEqual(drag);
        point("pointermove", 2, 100, 270);
        expect(pad.snapshot().axes[1]).toBeLessThan(0);
        expect(pad.snapshot().axes[1]).toBeGreaterThan(-1);
        expect(pad.snapshot().buttons[7]).toBe(0);
        point("lostpointercapture", 2, 100, 270);
        expect(pad.snapshot().axes).toEqual([0, 0, 0, 0]);
        point("pointerdown", 3, 142, 244);
        orientation.dispatchEvent(new Event("change"));
        point("pointermove", 3, 100, 270);
        expect(pad.snapshot().axes).toEqual([0, 0, 0, 0]);
        expect(pad.snapshot().buttons[7]).toBe(0);
        left.getBoundingClientRect = () =>
            ({ left: 80, top: 630, width: 100, height: 100 } as DOMRect);
        point("pointerdown", 4, 166, 632);
        const rotated = pad.snapshot();
        expect(rotated.buttons).toEqual(drag.buttons);
        expect(rotated.axes[0]).toBeCloseTo(drag.axes[0]);
        expect(rotated.axes[1]).toBeCloseTo(drag.axes[1]);
    } finally {
        pad.dispose();
        window.matchMedia = matchMedia;
    }
});

test("only the visible controller monitors frames and respects transparency changes", () => {
    const { matchMedia, CSS } = window;
    const media = Object.assign(new EventTarget(), { matches: true });
    const jobs = new Map<number, FrameRequestCallback>();
    let id = 0;
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
        jobs.set(++id, cb);
        return id;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation((token) => {
        jobs.delete(token);
    });
    Object.assign(window, {
        matchMedia: () => media,
        CSS: { supports: () => true },
    });
    const send = jest.fn();
    const pad = mountMobileController({ send });
    try {
        const tick = (time: number) => {
            expect(jobs.size).toBe(1);
            const [token, run] = jobs.entries().next().value;
            jobs.delete(token);
            run(time);
        };
        for (let i = 0; i <= 60; i++) tick(Math.round((i * 1000) / 30));
        expect(pad.root.hasAttribute("data-lean-ui")).toBe(true);
        expect(send).not.toHaveBeenCalled();
        pad.visible(false);
        expect(jobs.size).toBe(0);
        pad.visible(true);
        pad.visible(true);
        expect(jobs.size).toBe(1);
        media.matches = false;
        media.dispatchEvent(new Event("change"));
        expect(jobs.size).toBe(0);
        media.matches = true;
        media.dispatchEvent(new Event("change"));
        expect(jobs.size).toBe(1);
    } finally {
        pad.dispose();
        media.dispatchEvent(new Event("change"));
        Object.assign(window, { matchMedia, CSS });
        jest.restoreAllMocks();
    }
    expect(jobs.size).toBe(0);
});

function cancelled(node: Node, type: string) {
    return !node.dispatchEvent(
        new Event(type, { bubbles: true, cancelable: true })
    );
}

test("only active touch play protects the HUD and pad from browser selection", () => {
    const area = document.createElement("main");
    area.innerHTML = `
        <button>Set up match</button><div id="controls"></div>
        <input><textarea></textarea><div contenteditable><em>name</em></div>
        <div data-game-overlay="chat"><span>chat</span></div>
        <dialog><p>link</p></dialog><div data-oncyber-menu><i>Start</i></div>
    `;
    document.body.append(area);
    const hud = area.querySelector("button");
    const guard = guardTouchPlay(area);
    const pad = mountMobileController({
        root: area.querySelector<HTMLElement>("#controls"),
        send: jest.fn(),
    });
    const show = (playing: boolean) => {
        guard(playing);
        pad.visible(playing);
    };
    pad.update({
        buttons: new Map([
            ["button-a", { label: "Jump", action: "jump" }],
            ["left-trigger", { label: "Jockey", action: "jockey" }],
        ]),
    });
    try {
        show(false);
        expect(cancelled(hud, "selectstart")).toBe(false);
        show(true);
        const face = area.querySelector('[data-pad-key="button-a"]');
        const glyph = face.querySelector("[data-glyph] svg");
        const shoulder = area.querySelector('[data-pad-key="left-trigger"]');
        expect(glyph).not.toBeNull();
        expect(face.textContent).toBe("");
        expect(face.getAttribute("aria-label")).toContain("Jump");
        expect(shoulder.querySelector("[data-glyph]").textContent).toBe("L2");
        expect(
            shoulder.querySelector("[data-shoulder-action]").textContent
        ).toBe("Jockey");
        expect(shoulder.getAttribute("aria-label")).toBe("L2, Jockey");
        expect(area.hasAttribute("data-oncyber-touch-play")).toBe(true);
        expect(cancelled(glyph, "touchstart")).toBe(true);
        expect(cancelled(hud, "touchstart")).toBe(false);
        expect(cancelled(hud, "click")).toBe(false);
        for (const type of ["selectstart", "contextmenu", "dragstart"]) {
            expect(cancelled(glyph, type)).toBe(true);
            expect(cancelled(hud.firstChild, type)).toBe(true);
            for (const el of area.querySelectorAll(
                "input, textarea, em, [data-game-overlay] span, p, i"
            ))
                expect(cancelled(el, type)).toBe(false);
            expect(cancelled(document.body, type)).toBe(false);
        }
        show(false);
        expect(cancelled(hud, "selectstart")).toBe(false);
        expect(area.hasAttribute("data-oncyber-touch-play")).toBe(false);
    } finally {
        pad.dispose();
        area.remove();
    }
});

test("the SDK keeps its hosted pad through history navigation and disposes it on exit", () => {
    const port = {
        onmessage: null as ((event: { data: unknown }) => void) | null,
        postMessage: jest.fn(),
        close: jest.fn(),
    };
    const host = { postMessage: jest.fn() };
    const original = Object.getOwnPropertyDescriptor(window, "MessageChannel");
    jest.spyOn(window, "parent", "get").mockReturnValue(
        host as unknown as Window
    );
    Object.defineProperty(window, "MessageChannel", {
        configurable: true,
        value: class {
            port1 = port;
            port2 = {};
        },
    });
    jest.useFakeTimers();
    const send = jest.fn();
    const move = () =>
        port.onmessage({
            data: {
                sample: {
                    axes: [0, -1, 0, 0],
                    buttons: Array.from({ length: 16 }, (_, i) =>
                        Number(i === 7)
                    ),
                },
            },
        });
    const transition = (type: string, persisted: boolean) =>
        window.dispatchEvent(Object.assign(new Event(type), { persisted }));
    const controller = bindMobileInput(
        {
            up: { gamepad: "left-stick-up" },
            run: { gamepad: "right-trigger" },
        },
        { group: () => "court", sprint: "run" },
        document.body,
        () => true,
        send
    );
    try {
        port.onmessage({ data: "attached" });
        jest.advanceTimersByTime(20);
        move();
        expect(send).toHaveBeenLastCalledWith({ up: 1, run: 1 });
        transition("pagehide", true);
        expect(send).toHaveBeenLastCalledWith({ up: 0, run: 0 });
        expect(port.close).not.toHaveBeenCalled();
        expect(port.postMessage).toHaveBeenLastCalledWith(
            expect.objectContaining({ visible: false })
        );
        move();
        expect(send).toHaveBeenLastCalledWith({ up: 0, run: 0 });
        transition("pageshow", true);
        expect(host.postMessage).toHaveBeenCalledTimes(1);
        expect(port.postMessage).toHaveBeenLastCalledWith(
            expect.objectContaining({ visible: true, mode: "court" })
        );
        move();
        expect(send).toHaveBeenLastCalledWith({ up: 1, run: 1 });
        transition("pagehide", false);
        expect(port.postMessage).toHaveBeenLastCalledWith("dispose");
        expect(port.close).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[data-oncyber-mobile]")).toBeNull();
    } finally {
        controller.dispose();
        jest.useRealTimers();
        jest.restoreAllMocks();
        if (original) Object.defineProperty(window, "MessageChannel", original);
        else Reflect.deleteProperty(window, "MessageChannel");
    }
});
