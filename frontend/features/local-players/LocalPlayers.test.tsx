/** @jest-environment jsdom */
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { LocalPlayersProvider, type LocalSession } from "./LocalPlayers";
import {
    localPlayers,
    resetLocalPlayers,
} from "@features/controller/localPlayers";
import PlayersButton from "./PlayersButton";
import { Footer, PartyButton } from "@features/landing-carousel/console/Chrome";
import { HintProvider } from "@features/landing-carousel/console/Hint";
import useController from "@features/landing-carousel/console/useController";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ isSignedIn: false }),
}));
jest.mock("next/dynamic", () => () => require("./PlayerSetup").default);
jest.mock("@components/InAppLink", () => ({
    __esModule: true,
    default: ({ spaceEntrance, ...props }) => <a {...props} />,
}));
jest.mock("qrcode", () => ({
    __esModule: true,
    default: { toString: jest.fn(async () => "<svg/>") },
}));

let root: ReturnType<typeof createRoot>;
const container = document.createElement("div");
// With a controller in hand its own button comes before the words.
const button = (name: string) =>
    [...document.querySelectorAll("button")].find(
        (b) =>
            b.textContent.endsWith(name) ||
            b.getAttribute("aria-label") === name
    );
const click = async (name: string) => act(async () => button(name).click());
const setup = () => document.querySelector<HTMLElement>("[data-player-setup]");
const seats = () =>
    container.querySelector("[data-console-party] .local-count")?.textContent;
const original = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
const originalMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
/** Media queries that hold, such as a phone's width. */
let media: RegExp;
function devices(...indexes: number[]) {
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () =>
            indexes.map((index) => ({
                mapping: "standard",
                index,
                connected: true,
                buttons: [],
                axes: [],
            })),
    });
    act(() => {
        window.dispatchEvent(new Event("gamepadconnected"));
    });
}
function render(session?: LocalSession, onOpen?: () => () => void) {
    act(() =>
        root.render(
            <LocalPlayersProvider enabled session={session} onOpen={onOpen}>
                <PartyButton party={jest.fn()} partyOpen={false} />
                <PlayersButton />
            </LocalPlayersProvider>
        )
    );
}
const launch = () =>
    act(async () =>
        container
            .querySelector<HTMLButtonElement>("[data-local-launch]")
            .click()
    );
beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(container);
});
beforeEach(() => {
    // jsdom lays nothing out; only controls with a box take focus.
    jest.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
        {},
    ] as any);
    media = /reduced-motion/;
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: media.test(query),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
        }),
    });
    devices();
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    resetLocalPlayers();
    jest.restoreAllMocks();
});
afterAll(() => {
    if (originalMedia)
        Object.defineProperty(window, "matchMedia", originalMedia);
    else Reflect.deleteProperty(window, "matchMedia");
    if (original) Object.defineProperty(navigator, "getGamepads", original);
    else Reflect.deleteProperty(navigator, "getGamepads");
    container.remove();
});

test("a second pad opens its own page without launching, and a held A never confirms", async () => {
    jest.useFakeTimers();
    const launch = jest.fn();
    const noop = jest.fn();
    function Home() {
        const ref = useRef<HTMLDivElement>(null);
        useController(ref, {
            booting: false,
            editing: false,
            browsing: true,
            launch,
            search: noop,
            move: noop,
            cycle: noop,
            chat: noop,
            party: noop,
            back: noop,
            details: noop,
            sound: noop,
        });
        return <div ref={ref} />;
    }
    const buttons = [{ pressed: false }];
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => [
            null,
            { index: 1, mapping: "standard", buttons: [], axes: [] },
            null,
            { index: 3, mapping: "standard", buttons, axes: [] },
        ],
    });
    const frame = async (pressed: boolean) => {
        buttons[0].pressed = pressed;
        await act(async () => {
            jest.advanceTimersByTime(64);
        });
    };
    try {
        act(() =>
            root.render(
                <LocalPlayersProvider enabled>
                    <Home />
                </LocalPlayersProvider>
            )
        );
        const key = new KeyboardEvent("keydown", {
            key: "s",
            cancelable: true,
        });
        window.dispatchEvent(key);
        expect(key.defaultPrevented).toBe(false);
        await frame(false);
        await frame(true);
        await frame(true);
        expect(setup().textContent).toContain("Player 2");
        expect(button("Play as guest")).toBeTruthy();
        expect(localPlayers().players).toEqual([]);
        await frame(false);
        await frame(true);
        // In, and straight back to Home: there is nothing more to choose.
        expect(localPlayers().players).toMatchObject([{ slot: 2, pad: 3 }]);
        expect(setup()).toBeNull();
        await frame(false);
        await frame(true);
        expect(setup()).toBeNull();
        expect(launch).not.toHaveBeenCalled();
        expect(noop).not.toHaveBeenCalled();
    } finally {
        jest.useRealTimers();
    }
});

test("keyboard arrows browse the selected shelf from its tab without taking Tab focus", () => {
    const move = jest.fn();
    const noop = jest.fn();
    function Home() {
        const ref = useRef<HTMLDivElement>(null);
        useController(ref, {
            booting: false,
            editing: false,
            browsing: true,
            launch: noop,
            search: noop,
            move,
            cycle: noop,
            chat: noop,
            party: noop,
            back: noop,
            details: noop,
            sound: noop,
        });
        return (
            <div ref={ref}>
                <header>
                    <nav>
                        <button>Games</button>
                        <button aria-pressed="true">Galleries</button>
                        <button>Create</button>
                    </nav>
                </header>
                <button data-tile="gallery" aria-pressed="true">
                    Gallery one
                </button>
            </div>
        );
    }
    act(() => root.render(<Home />));
    const galleryTab = button("Galleries");
    act(() => galleryTab.focus());
    const key = (name: string) => {
        const event = new KeyboardEvent("keydown", {
            key: name,
            bubbles: true,
            cancelable: true,
        });
        act(() => galleryTab.dispatchEvent(event));
        return event;
    };
    expect(key("ArrowRight").defaultPrevented).toBe(true);
    expect(key("ArrowLeft").defaultPrevented).toBe(true);
    expect(move.mock.calls).toEqual([
        [1, true],
        [-1, true],
    ]);
    expect(key("Tab").defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(galleryTab);
    expect(noop).not.toHaveBeenCalled();
});

test("the landing hints follow the host PS5 pad, not the second Xbox pad", async () => {
    jest.useFakeTimers();
    const launch = jest.fn();
    const noop = jest.fn();
    function Home() {
        const ref = useRef<HTMLDivElement>(null);
        const { hints, family } = useController(ref, {
            booting: false,
            editing: false,
            browsing: true,
            launch,
            search: noop,
            move: noop,
            cycle: noop,
            chat: noop,
            party: noop,
            back: noop,
            details: noop,
            sound: noop,
        });
        return (
            <HintProvider value={{ controller: hints ? family : undefined }}>
                <div ref={ref}>
                    <Footer
                        current={
                            { title: "Hotfoot", href: "/games/hotfoot" } as any
                        }
                        plan={{
                            kind: "go",
                            label: "Play",
                            href: "/games/hotfoot",
                        }}
                        muted
                        toggle={noop}
                        details={noop}
                        action="Play"
                        launch={launch}
                        bring={noop}
                        trip={noop}
                        setReady={noop}
                        back={noop}
                        partyOpen={false}
                        party={noop}
                    />
                </div>
            </HintProvider>
        );
    }
    const pad = (index: number, id: string) => ({
        index,
        id,
        mapping: "standard",
        connected: true,
        buttons: Array.from({ length: 16 }, () => ({
            pressed: false,
            value: 0,
            touched: false,
        })),
        axes: [0, 0],
    });
    const ps = pad(
        1,
        "DualSense Wireless Controller (Vendor: 054c Product: 0ce6)"
    );
    const xbox = pad(3, "Xbox Wireless Controller");
    let attached = [null, ps, null, xbox];
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => attached,
    });
    const frame = () =>
        act(async () => {
            jest.advanceTimersByTime(64);
        });
    const hint = () =>
        container
            .querySelector("[data-launch] svg")
            ?.getAttribute("aria-label");
    try {
        act(() =>
            root.render(
                <LocalPlayersProvider enabled>
                    <Home />
                </LocalPlayersProvider>
            )
        );
        await frame();
        ps.buttons[0].pressed = true;
        await frame();
        expect(hint()).toBe("Cross");
        ps.buttons[0].pressed = false;
        await frame();
        attached = [null, null, null, xbox];
        act(() => window.dispatchEvent(new Event("gamepaddisconnected")));
        await frame();
        xbox.buttons[0].pressed = true;
        await frame();
        expect(hint()).toBe("A");
        act(() =>
            document.dispatchEvent(new Event("pointerdown", { bubbles: true }))
        );
        expect(hint()).toBeUndefined();
    } finally {
        jest.useRealTimers();
    }
});

test("without a controller the guide has the first step ready, at every width", async () => {
    media = /max-width|reduced-motion/;
    render();
    await launch();
    expect(setup().textContent).toContain("1 of 4");
    expect(setup().textContent).toContain("This device");
    expect(setup().textContent).toContain("No controller yet");
    expect(setup().querySelector("[data-controller-guide]")).toBeTruthy();
    expect(document.activeElement).toBe(button("PS5"));
    // The guide owns the next step. Leaving is up in the corner.
    expect(button("Done")).toBeUndefined();
    await click("Close sidebar");
    expect(setup()).toBeNull();
});

test("a detected second controller is an offer until the player chooses a guest", async () => {
    render();
    await launch();
    devices(2, 3);
    expect(setup().textContent).toContain("Player 2");
    expect(setup().querySelector("[data-controller-guide]")).toBeNull();
    expect(document.activeElement).toBe(button("Play as guest"));
    expect(seats()).toBeUndefined();
    expect(button("Sign in with phone")).toBeUndefined();
    await click("Play as guest");
    expect(localPlayers().players).toMatchObject([
        { slot: 2, pad: 3, avatar: "regulars-orbit" },
    ]);
    expect(seats()).toBe("2");
    expect(setup().textContent).toContain("2 of 4");
    expect(setup().textContent).toContain("Guest");
    expect(document.activeElement).toBe(button("Done"));
    await click("Done");
    expect(setup()).toBeNull();
    devices(2);
    await launch();
    expect(setup().textContent).toContain("Disconnected");
    devices(2, 3);
    expect(setup().textContent).not.toContain("Disconnected");
    await act(async () =>
        setup().querySelector<HTMLButtonElement>("button.seat").click()
    );
    // Nothing on this page is chosen for them but the way back.
    expect(document.activeElement).toBe(button("Back"));
    await act(async () =>
        [...setup().querySelectorAll("button")]
            .find((el) => el.textContent.startsWith("Remove "))
            .click()
    );
    expect(seats()).toBeUndefined();
    expect(setup().textContent).toContain("1 of 4");
});

test("left and right try on avatars nobody here wears, and the one shown joins", async () => {
    devices(0, 1);
    render();
    await launch();
    const shown = () => setup().querySelector(".looks img").getAttribute("src");
    const first = shown();
    const press = (key: string) =>
        act(async () =>
            button("Play as guest").dispatchEvent(
                new KeyboardEvent("keydown", {
                    key,
                    bubbles: true,
                    cancelable: true,
                })
            )
        );
    await press("ArrowRight");
    const second = shown();
    expect(second).not.toBe(first);
    expect(document.activeElement).toBe(button("Play as guest"));
    await press("ArrowLeft");
    expect(shown()).toBe(first);
    await click("Next avatar");
    expect(shown()).toBe(second);
    await click("Play as guest");
    const [{ avatar }] = localPlayers().players;
    expect(avatar).not.toBe("regulars-orbit");
    // Whoever comes next is offered another one.
    devices(0, 1, 2);
    const offers = new Set<string>();
    for (let i = 0; i < 12; i++) {
        offers.add(shown());
        await press("ArrowRight");
    }
    expect(offers.size).toBeGreaterThan(1);
    expect(offers).not.toContain(second);
});

test("one controller is shared only after the host explicitly takes the keyboard", async () => {
    devices(1);
    const session = { players: [], guest: jest.fn(), remove: jest.fn() };
    render(session);
    await launch();
    expect(button("Play as guest")).toBeUndefined();
    await act(async () =>
        setup().querySelector<HTMLButtonElement>("button.option").click()
    );
    expect(setup().textContent).toContain("You keep the keyboard");
    await click("Play as guest");
    expect(session.guest).toHaveBeenCalledWith(1, "regulars-orbit");
    expect(seats()).toBeUndefined();
});

test("Back returns to the panel it was opened from, and the cross closes it", async () => {
    const party = jest.fn();
    const makeRoom = jest.fn(() => party);
    render(undefined, makeRoom);
    await launch();
    expect(makeRoom).toHaveBeenCalledTimes(1);
    await click("Back");
    expect(setup()).toBeNull();
    expect(party).toHaveBeenCalledTimes(1);
    await launch();
    await click("Close sidebar");
    expect(setup()).toBeNull();
    expect(party).toHaveBeenCalledTimes(1);
    // Without one there is nothing to go back to.
    render();
    await launch();
    expect(button("Back")).toBeUndefined();
});

test("closing plays the way out first", async () => {
    media = /never/;
    jest.useFakeTimers();
    try {
        render();
        await launch();
        await click("Close sidebar");
        expect(setup().hasAttribute("data-closing")).toBe(true);
        act(() => jest.advanceTimersByTime(1000));
        expect(setup()).toBeNull();
    } finally {
        jest.useRealTimers();
    }
});

test("every controller can move and go back, but a guest's A never adds or removes anyone", async () => {
    jest.useFakeTimers();
    const pads = [0, 1].map((index) => ({
        index,
        mapping: "standard",
        connected: true,
        buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
        axes: [0, 0],
    }));
    const frame = () => act(async () => jest.advanceTimersByTime(64));
    async function tap(pad: number, index: number) {
        pads[pad].buttons[index].pressed = true;
        await frame();
        pads[pad].buttons[index].pressed = false;
        await frame();
    }
    const [A, B, DOWN] = [0, 1, 13];
    try {
        render();
        Object.defineProperty(navigator, "getGamepads", {
            configurable: true,
            value: () => pads,
        });
        act(() => {
            window.dispatchEvent(new Event("gamepadconnected"));
        });
        await launch();
        await frame();
        await tap(1, A);
        expect(localPlayers().players).toHaveLength(1);
        expect(document.activeElement).toBe(button("Done"));
        // Wrapping round from Done: the cross, then their own seat.
        await tap(1, DOWN);
        await tap(1, DOWN);
        expect(document.activeElement.className).toBe("seat");
        await tap(1, A);
        expect(setup().textContent).toContain("2 of 4");
        await tap(0, A);
        expect(setup().textContent).toContain("Remove Guest 2");
        await tap(1, B);
        expect(setup().textContent).toContain("2 of 4");
        // Anyone can say that everybody is in.
        await tap(1, A);
        expect(setup()).toBeNull();
        expect(localPlayers().players).toHaveLength(1);
    } finally {
        jest.useRealTimers();
    }
});

test("QR codes come only from the pairing adapter, expire and abort on back", async () => {
    devices(0, 2);
    const pair = jest.fn<
        ReturnType<LocalSession["pair"]>,
        Parameters<LocalSession["pair"]>
    >(() => new Promise<void>(() => {}));
    render({ players: [], pair, guest: jest.fn(), remove: jest.fn() });
    await launch();
    await click("Sign in with phone");
    expect(pair.mock.calls[0][0]).toBe(2);
    const url = location.origin + "/join/test";
    await act(async () =>
        pair.mock.calls[0][1]({ url, expiresAt: Date.now() - 1 })
    );
    expect(setup().textContent).toContain("Code expired");
    expect(pair.mock.calls[0][2].aborted).toBe(true);
    expect(document.activeElement).toBe(button("Get a new code"));
    await click("Get a new code");
    await act(async () =>
        pair.mock.calls[1][1]({
            url: "https://unrelated.invalid/",
            expiresAt: Date.now() + 30000,
        })
    );
    expect(setup().querySelector(".scan img")).toBeNull();
    await click("Get a new code");
    await act(async () =>
        pair.mock.calls[2][1]({ url, expiresAt: Date.now() + 30000 })
    );
    expect(setup().querySelector(".scan img")).not.toBeNull();
    await click("Back");
    expect(pair.mock.calls[2][2].aborted).toBe(true);
    expect(setup().querySelector(".scan img")).toBeNull();
    expect(button("Play as guest")).toBeTruthy();
});

test("keys show hints only for navigation, never capture chat typing or history scrolling", () => {
    const chat = jest.fn(),
        move = jest.fn(),
        noop = jest.fn();
    function Home() {
        const ref = useRef<HTMLDivElement>(null);
        const { keyboard } = useController(ref, {
            booting: false,
            editing: false,
            browsing: true,
            search: noop,
            cycle: noop,
            chat,
            party: noop,
            back: noop,
            launch: noop,
            details: noop,
            move,
            sound: noop,
        });
        return (
            <div ref={ref} data-hints={keyboard}>
                <button data-tile="">Test</button>
                <dialog data-console-dialog="chat">
                    <input />
                    <div tabIndex={0} role="log" />
                </dialog>
            </div>
        );
    }
    act(() => root.render(<Home />));
    const hints = () => container.firstElementChild.getAttribute("data-hints");
    const key = (code: string) => {
        const event = new KeyboardEvent("keydown", {
            key: code,
            bubbles: true,
            cancelable: true,
        });
        act(() => {
            document.activeElement.dispatchEvent(event);
        });
        return event.defaultPrevented;
    };
    button("Test").focus();
    expect(hints()).toBe("false");
    expect(key("ArrowRight")).toBe(true);
    expect(move).toHaveBeenCalledWith(1);
    expect(hints()).toBe("true");
    act(() => {
        document.dispatchEvent(new Event("pointerdown"));
    });
    expect(hints()).toBe("false");
    container.querySelector("dialog").open = true;
    container.querySelector("input").focus();
    for (const shortcut of [
        "ArrowDown",
        "ArrowUp",
        "t",
        "p",
        "i",
        "e",
        "/",
        "Enter",
    ])
        expect(key(shortcut)).toBe(false);
    const log = container.querySelector<HTMLElement>('[role="log"]');
    log.focus();
    expect(key("ArrowUp")).toBe(false);
    expect(document.activeElement).toBe(log);
    expect(chat).not.toHaveBeenCalled();
    expect(hints()).toBe("false");
});
