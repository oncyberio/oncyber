/** @jest-environment jsdom */
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { LocalPlayersProvider, type LocalSession } from "./LocalPlayers";
import PlayersButton from "./PlayersButton";
import { Tools } from "@features/landing-carousel/console/Chrome";
import useController from "@features/landing-carousel/console/useController";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ isSignedIn: false }),
}));
jest.mock("next/dynamic", () => () => require("./PlayerSetup").default);
jest.mock("@components/InAppLink", () => "a");
jest.mock("qrcode", () => ({
    __esModule: true,
    default: { toString: jest.fn(async () => "<svg/>") },
}));

let root: ReturnType<typeof createRoot>;
const container = document.createElement("div");
const button = (name: string) =>
    [...container.querySelectorAll("button")].find(
        (b) => b.textContent === name || b.getAttribute("aria-label") === name
    );
const click = async (name: string) => act(async () => button(name).click());
const setup = () => container.querySelector("dialog");
const original = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
const originalShow = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;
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
function render(session?: LocalSession) {
    act(() =>
        root.render(
            <LocalPlayersProvider enabled session={session}>
                <Tools
                    search={jest.fn()}
                    party={jest.fn()}
                    partyOpen={false}
                    enter={jest.fn()}
                    warm={jest.fn()}
                />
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
    HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
    };
});
beforeEach(() => {
    devices();
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    jest.clearAllMocks();
});
afterAll(() => {
    HTMLDialogElement.prototype.showModal = originalShow;
    HTMLDialogElement.prototype.close = originalClose;
    if (original) Object.defineProperty(navigator, "getGamepads", original);
    else Reflect.deleteProperty(navigator, "getGamepads");
    container.remove();
});

test("a second pad opens setup without launching, and a held A never confirms", async () => {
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
        expect(button("Play as guest")).toBeTruthy();
        await frame(false);
        await frame(true);
        expect(setup().textContent).toContain("2 players on this screen");
        await frame(false);
        await frame(true);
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

test("a detected second controller is an offer until the player chooses a guest", async () => {
    render();
    await launch();
    expect(setup().textContent).toContain("Waiting");
    expect(setup().querySelector("[data-controller-guide]")).toBeTruthy();
    devices(2, 3);
    expect(setup().querySelector("[data-controller-guide]")).toBeNull();
    expect(
        container.querySelector("[data-console-party] .local-count")
    ).toBeNull();
    expect(button("Sign in with phone")).toBeUndefined();
    await click("Play as guest");
    expect(
        container.querySelector("[data-console-party] .local-count").textContent
    ).toBe("2");
    expect(setup().textContent).toContain("Guest");
    await click("Done");
    devices(2);
    await launch();
    expect(setup().textContent).toContain("Disconnected");
    devices(2, 3);
    expect(setup().textContent).not.toContain("Disconnected");
    await act(async () =>
        container.querySelector<HTMLButtonElement>("button.seat").click()
    );
    await act(async () =>
        [...setup().querySelectorAll("button")]
            .find((el) => el.textContent.startsWith("Remove "))
            .click()
    );
    expect(
        container.querySelector("[data-console-party] .local-count")
    ).toBeNull();
});

test("one controller is shared only after the host explicitly takes the keyboard", async () => {
    devices(1);
    const session = { players: [], guest: jest.fn(), remove: jest.fn() };
    render(session);
    await launch();
    expect(button("Play as guest")).toBeUndefined();
    await click("Use keyboard + controller");
    expect(setup().textContent).toContain("Keyboard");
    await click("Play as guest");
    expect(session.guest).toHaveBeenCalledWith(1);
    expect(
        container.querySelector("[data-console-party] .local-count")
    ).toBeNull();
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
    await click("Get a new code");
    await act(async () =>
        pair.mock.calls[1][1]({
            url: "https://unrelated.invalid/",
            expiresAt: Date.now() + 30000,
        })
    );
    expect(container.querySelector(".scan img")).toBeNull();
    await click("Get a new code");
    await act(async () =>
        pair.mock.calls[2][1]({ url, expiresAt: Date.now() + 30000 })
    );
    expect(container.querySelector(".scan img")).not.toBeNull();
    await click("Back");
    expect(pair.mock.calls[2][2].aborted).toBe(true);
    expect(container.querySelector(".scan img")).toBeNull();
});
