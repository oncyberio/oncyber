/** @jest-environment jsdom */
import { act, useRef, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PAD_BUTTONS } from "../../../../games/runtime/src/devices";
import useController from "./useController";

jest.mock("@features/local-players/LocalPlayers", () => ({
    useLocalPlayers: () => null,
    controllers: () => mockPads,
}));
const buttons = PAD_BUTTONS.map(() => ({ pressed: false, value: 0 }));
const mockPads = [
    { id: "Xbox", index: 0, mapping: "standard", buttons, axes: [0, 0, 0, 0] },
];

const act$ = {
    cycle: jest.fn(),
    move: jest.fn(),
    launch: jest.fn(),
    search: jest.fn(),
    chat: jest.fn(),
    party: jest.fn(),
    details: jest.fn(),
    back: jest.fn(),
    sound: jest.fn(),
};
let root: Root;
const container = document.createElement("div");
const byId = (id: string) => document.getElementById(id);
function Home({
    page,
    over,
    editing = false,
}: {
    page?: ReactNode;
    over?: ReactNode;
    editing?: boolean;
}) {
    const ref = useRef<HTMLDivElement>(null);
    useController(ref, {
        ...act$,
        booting: false,
        editing,
        browsing: true,
    });
    return (
        <>
            <div ref={ref}>{page}</div>
            {over}
        </>
    );
}
const show = (page?: ReactNode, over?: ReactNode) =>
    act(() => root.render(<Home page={page} over={over} />));
/** One press of a button, by its name in the game runtime. */
function pad(name: string) {
    const button = buttons[PAD_BUTTONS.findIndex((id) => id === name)];
    act(() => {
        jest.advanceTimersByTime(40);
        button.pressed = true;
        button.value = 1;
        jest.advanceTimersByTime(40);
        button.pressed = false;
        button.value = 0;
        jest.advanceTimersByTime(40);
    });
}
function key(name: string) {
    const event = new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
    });
    act(() => {
        document.activeElement.dispatchEvent(event);
    });
    return event;
}
/** Lays something out where nothing is laid out: its left edge. */
function place(id: string, left: number) {
    byId(id).getBoundingClientRect = () =>
        ({ left, top: 0, width: 40, height: 100 } as DOMRect);
}

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(container);
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => mockPads,
    });
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
        configurable: true,
        value: 40,
    });
});
beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    jest.useRealTimers();
});
afterAll(() => {
    container.remove();
    Reflect.deleteProperty(navigator, "getGamepads");
    Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth");
});

test("P and the View button open the party, T and the left stick the chat", () => {
    show(<button data-tile="" aria-pressed="true" />);
    expect(key("p").defaultPrevented).toBe(true);
    expect(act$.party).toHaveBeenCalledTimes(1);
    pad("button-select");
    expect(act$.party).toHaveBeenCalledTimes(2);
    key("t");
    pad("left-stick-press");
    expect(act$.chat).toHaveBeenCalledTimes(2);
});

test("the d-pad and arrow keys skip the closed chat even during its exit", () => {
    show(
        <footer>
            <button id="chat" />
            <div data-home-chat="">
                <button id="switcher" />
                <input id="draft" />
            </div>
            <button id="party" />
        </footer>
    );
    byId("chat").focus();
    pad("dpad-right");
    expect(document.activeElement.id).toBe("party");
    key("ArrowLeft");
    expect(document.activeElement.id).toBe("chat");
    byId("switcher").parentElement.setAttribute("data-open", "");
    pad("dpad-right");
    expect(document.activeElement.id).toBe("switcher");
});

test("the arrows walk along everyone on the floor as they stand, and on to the games", () => {
    show(
        <>
            <button id="tile" data-tile="" aria-pressed="true" />
            {/* In the order in which they joined, not in which they stand. */}
            <button id="me" data-stage-spot="" />
            <button id="sam" data-stage-spot="" />
            <button id="plus" data-stage-spot="" />
            <a id="launch" data-launch="" href="#launch" />
        </>
    );
    place("me", 900);
    place("sam", 700);
    place("plus", 500);
    act(() => byId("me").focus());
    pad("dpad-left");
    expect(document.activeElement.id).toBe("sam");
    key("ArrowLeft");
    expect(document.activeElement.id).toBe("plus");
    key("ArrowRight");
    expect(document.activeElement.id).toBe("sam");
    pad("dpad-left");
    pad("dpad-left");
    expect(document.activeElement.id).toBe("tile");
    act(() => byId("me").focus());
    // Nobody stands further right. Down is where one plays.
    pad("dpad-right");
    expect(document.activeElement.id).toBe("me");
    pad("dpad-down");
    expect(document.activeElement.id).toBe("launch");
    expect(act$.move).not.toHaveBeenCalled();
    expect(act$.launch).not.toHaveBeenCalled();
});

test("up from the games are the seats of the one on show, then the tabs", () => {
    show(
        <>
            <header>
                <nav>
                    <button id="tab" aria-pressed="true" />
                </nav>
            </header>
            <button id="seats" data-play-seats="" />
            <button id="tile" data-tile="" aria-pressed="true" />
            <a id="launch" data-launch="" href="#launch" />
        </>
    );
    const at = () => document.activeElement.id;
    act(() => byId("tile").focus());
    pad("dpad-up");
    expect(at()).toBe("seats");
    pad("dpad-up");
    expect(at()).toBe("tab");
    pad("dpad-down");
    expect(at()).toBe("seats");
    key("ArrowDown");
    expect(at()).toBe("tile");
    const pressed = jest.fn();
    byId("seats").addEventListener("click", pressed);
    act(() => byId("seats").focus());
    pad("button-a");
    expect(pressed).toHaveBeenCalledTimes(1);
});

test("right from the seats reaches the floor invite, left returns and confirm opens it", () => {
    const invite = jest.fn();
    show(
        <>
            <button id="tile" data-tile="" aria-pressed="true" />
            <button id="seats" data-play-seats="" />
            <button
                id="plus"
                data-stage-spot=""
                data-console-invite=""
                onClick={invite}
            />
            <button id="sam" data-stage-spot="" />
            <button id="launch" data-launch="" />
        </>
    );
    place("seats", 120);
    place("tile", 160);
    place("plus", 80);
    place("sam", 340);
    byId("seats").focus();
    pad("dpad-right");
    expect(document.activeElement.id).toBe("plus");
    pad("dpad-left");
    expect(document.activeElement.id).toBe("seats");
    key("ArrowRight");
    expect(document.activeElement.id).toBe("plus");
    pad("button-a");
    expect(invite).toHaveBeenCalledTimes(1);
    expect(act$.launch).not.toHaveBeenCalled();
    pad("dpad-right");
    expect(document.activeElement.id).toBe("sam");
    pad("dpad-left");
    key("ArrowDown");
    expect(document.activeElement.id).toBe("launch");
});

test("a hidden invite and a full party keep their existing navigation", () => {
    show(
        <>
            <button id="seats" data-play-seats="" />
            <button
                id="plus"
                data-stage-spot=""
                data-console-invite=""
                style={{ visibility: "hidden" }}
            />
            <button id="sam" data-stage-spot="" />
        </>
    );
    place("seats", 0);
    place("plus", 70);
    place("sam", 110);
    byId("seats").focus();
    pad("dpad-right");
    expect(document.activeElement.id).toBe("sam");
    show(
        <>
            <span data-play-seats-full="" />
            <button id="tile" data-tile="" aria-pressed="true" />
            <button id="sam" data-stage-spot="" />
        </>
    );
    byId("sam").focus();
    pad("dpad-left");
    expect(document.activeElement.id).toBe("tile");
});

test("a controller presses whoever is focused on the floor", () => {
    const pressed = jest.fn();
    show(<button id="sam" data-stage-spot="" onClick={pressed} />);
    act(() => byId("sam").focus());
    pad("button-a");
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(act$.launch).not.toHaveBeenCalled();
});

test("Save has its own key in Details, where Search has nothing to look for", () => {
    const save = jest.fn();
    show(
        null,
        <dialog open data-console-dialog="details">
            <button id="play">Play</button>
            <button data-save="" onClick={save} />
        </dialog>
    );
    act(() => byId("play").focus());
    key("s");
    expect(save).toHaveBeenCalledTimes(1);
    pad("button-y");
    expect(save).toHaveBeenCalledTimes(2);
    expect(act$.search).not.toHaveBeenCalled();
});

test("on a controller the party's button closes it, and the chat's leads there", () => {
    const closed = jest.fn((event) => event.preventDefault());
    const page = (name: string) =>
        show(
            null,
            <dialog
                key={name}
                open
                data-console-dialog={name}
                onKeyDown={(event) => event.key === "Escape" && closed(event)}
            >
                <button id="inside" />
            </dialog>
        );
    page("party");
    act(() => byId("inside").focus());
    pad("button-select");
    expect(closed).toHaveBeenCalledTimes(1);
    pad("left-stick-press");
    expect(act$.chat).toHaveBeenCalledTimes(1);
    pad("right-bumper");
    expect(act$.cycle).toHaveBeenLastCalledWith(1);
});

test("the window that opened last has the controller, whatever their order", () => {
    const [setup, party] = [jest.fn(), jest.fn()];
    show(
        null,
        <>
            {/* The browser put this one over the page. */}
            <dialog open id="over">
                <button id="setup" onClick={setup} />
            </dialog>
            <dialog open data-console-dialog="party">
                <button id="party" onClick={party} />
            </dialog>
        </>
    );
    const matches = Element.prototype.matches;
    Element.prototype.matches = function (selector) {
        if (selector === ":modal") return this.id === "over";
        return matches.call(this, selector);
    };
    try {
        act(() => byId("setup").focus());
        pad("button-a");
        expect(setup).toHaveBeenCalledTimes(1);
        Element.prototype.matches = function (selector) {
            if (selector === ":modal") return false;
            return matches.call(this, selector);
        };
        act(() => byId("party").focus());
        pad("button-a");
        expect(party).toHaveBeenCalledTimes(1);
    } finally {
        Element.prototype.matches = matches;
    }
});

test("an invitation over the page leaves the page its keys", () => {
    const join = jest.fn();
    show(
        <button data-tile="" aria-pressed="true" />,
        <>
            <article data-party-card="">
                <button id="join" onClick={join} />
            </article>
            <button id="elsewhere" />
        </>
    );
    act(() => byId("join").focus());
    key("t");
    expect(act$.chat).toHaveBeenCalledTimes(1);
    pad("button-a");
    expect(join).toHaveBeenCalledTimes(1);
    act(() => byId("elsewhere").focus());
    key("t");
    expect(act$.chat).toHaveBeenCalledTimes(1);
});

test("controller Y saves an outfit but never activates it from an account dialog", () => {
    const save = jest.fn();
    const editor = (
        <section role="dialog" aria-modal="true" data-wardrobe="">
            <button data-save="" onClick={save}>
                Save
            </button>
        </section>
    );
    act(() => root.render(<Home page={editor} editing />));
    pad("button-y");
    expect(save).toHaveBeenCalledTimes(1);
    act(() =>
        root.render(
            <Home
                page={editor}
                editing
                over={
                    <dialog open>
                        <button>Close</button>
                    </dialog>
                }
            />
        )
    );
    pad("button-y");
    expect(save).toHaveBeenCalledTimes(1);
    expect(act$.search).not.toHaveBeenCalled();
});

test("typing a reply leaves hotkeys alone and the controller reaches that thread’s submit button", () => {
    const save = jest.fn();
    show(
        null,
        <dialog open data-console-dialog="details">
            <button data-save="" onClick={save} />
            <form>
                <button type="submit" />
            </form>
            <form>
                <textarea id="reply" />
                <button type="button" />
                <button id="post" type="submit" />
            </form>
        </dialog>
    );
    act(() => byId("reply").focus());
    expect(key("s").defaultPrevented).toBe(false);
    expect(key("Enter").defaultPrevented).toBe(false);
    expect(save).not.toHaveBeenCalled();
    pad("button-a");
    expect(document.activeElement.id).toBe("post");
});
