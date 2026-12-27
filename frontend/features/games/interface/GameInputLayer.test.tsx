/** @jest-environment jsdom */
import React, { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    closeOncyberMenu,
    controllerPanelShown,
    oncyberMenuOpen,
    openOncyberMenu,
    setControllerPanelOpen,
} from "@features/controller/controllerStore";
import OncyberMenu from "@features/oncyber-menu/OncyberMenu";
import { useMenuPlace } from "@features/oncyber-menu/menuPlace";
import { useGamePause } from "../contract/gamePause";
import GameInputLayer from "./GameInputLayer";
import { rumble, rumbleState } from "../../../../games/runtime/src/rumble";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("@features/party/partyLine", () => ({ usePartyLine: () => null }));
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ isSignedIn: false }),
}));
jest.mock("next/router", () => ({
    __esModule: true,
    default: { push: jest.fn(), events: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("@features/social/FriendsPanel", () => () => null);
jest.mock("@features/landing-carousel/data", () => ({
    fetchLandingFeed: async () => ({ cards: [] }),
}));

let root: Root;
let sent: any[];
let hands: readonly string[];
const send = (message: object) => void sent.push(message);

/** What GamePage puts around a game, and nothing else. */
function Page({ alone = true, more = false, game = "kites" }) {
    const frame = useRef<HTMLIFrameElement>(null);
    const [said, setSaid] = useState<readonly string[]>([]);
    hands = said;
    useGamePause("kites", frame, send);
    useMenuPlace({
        title: "Kites",
        leave() {},
        resume: () => frame.current?.focus(),
    });
    return (
        <>
            <iframe ref={frame} title="Kites" />
            <GameInputLayer
                game={game}
                frame={frame}
                send={send}
                fromGame={() => true}
                menuPauses={alone}
                panelOpen={more}
                onHands={setSaid}
            />
            <OncyberMenu />
        </>
    );
}
const show = (props = {}) => act(() => root.render(<Page {...props} />));
const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
/** The game says something to the page. */
const hear = (kind: string, data: object = {}) =>
    act(
        () =>
            void window.dispatchEvent(
                new MessageEvent("message", {
                    data: { type: `oncyber:game:${kind}`, ...data },
                })
            )
    );
const last = (kind: string) =>
    sent.filter((message) => message.type === `kites:${kind}`).at(-1);
/** Whether the game was last told to stop, or to go on. */
const paused = () =>
    sent.filter(({ type }) => /:(pause|resume)$/.test(type)).at(-1)?.type ===
    "kites:pause";

beforeEach(() => {
    jest.useFakeTimers();
    sent = [];
    hands = [];
    // jsdom lays nothing out: every element is a visible 10 px box.
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 10,
        height: 10,
    } as DOMRect);
    root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
    act(() => {
        closeOncyberMenu();
        setControllerPanelOpen(false);
    });
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.restoreAllMocks();
    jest.useRealTimers();
});

test("replacing a game stops a page motor before the next game", () => {
    const pad = {
        axes: [],
        buttons: [],
        vibrationActuator: { playEffect: jest.fn(), reset: jest.fn() },
    };
    show();
    void rumble("goal", { pad });
    expect(rumbleState({ pad })).toBe("playing");
    show({ game: "basketball" });
    expect(pad.vibrationActuator.reset).toHaveBeenCalled();
    expect(rumbleState({ pad })).toBe("still");
});

test.each([
    ["O", "key", { code: "KeyO" }],
    ["Start", "pad", { button: "button-start" }],
])(
    "%s in the game opens the menu, and never takes it away",
    (_, kind, data) => {
        show();
        document.querySelector("iframe").focus();
        hear(kind, data);
        expect(oncyberMenuOpen()).toBe(true);
        expect(document.activeElement.textContent).toContain("Resume");
        expect(last("input")).toMatchObject({ paused: true, reason: "menu" });
        wait(1000);
        hear(kind, data);
        expect(oncyberMenuOpen()).toBe(true);
        // Nor what it led to.
        act(() => setControllerPanelOpen(true, "menu"));
        wait(1000);
        hear(kind, data);
        expect(controllerPanelShown()).toBe(true);
        act(() => setControllerPanelOpen(false));
    }
);

test("a game played alone stops under the menu, and goes on after it", () => {
    show();
    expect(paused()).toBe(false);
    act(() => openOncyberMenu());
    expect(last("pause")).toEqual({ type: "kites:pause", reason: "menu" });
    act(() => (document.activeElement as HTMLElement).click());
    expect(oncyberMenuOpen()).toBe(false);
    // The keyboard is the game's again, and its input with it.
    expect(document.activeElement).toBe(document.querySelector("iframe"));
    expect(last("input")).toMatchObject({ paused: false });
    wait(120);
    expect(paused()).toBe(false);
});

test("it stays stopped under whatever the menu leads to", () => {
    show();
    act(() => openOncyberMenu());
    // More, as the menu makes way for it.
    act(() => closeOncyberMenu());
    show({ more: true });
    wait(1000);
    expect(paused()).toBe(true);
    // From there to the controller's settings, and out.
    act(() => setControllerPanelOpen(true, "more"));
    show();
    wait(1000);
    expect(paused()).toBe(true);
    act(() => setControllerPanelOpen(false));
    wait(120);
    expect(paused()).toBe(false);
});

test("a panel of the dock's own lets the world run", () => {
    show({ more: true });
    expect(last("input")).toMatchObject({ paused: true, reason: "menu" });
    wait(1000);
    expect(last("pause")).toBeUndefined();
});

test("a place others share goes on under the menu", async () => {
    show({ alone: false });
    await act(async () => {
        openOncyberMenu();
    });
    wait(1000);
    // Only this visitor's own controls let go.
    expect(last("input")).toMatchObject({ paused: true, reason: "menu" });
    expect(last("pause")).toBeUndefined();
});

test("leaving the page lets go of its pause", () => {
    show();
    act(() => openOncyberMenu());
    expect(paused()).toBe(true);
    act(() => root.render(null));
    show();
    wait(120);
    // The menu is still up over the next page: that one stops too.
    expect(paused()).toBe(true);
    act(() => closeOncyberMenu());
    wait(120);
    expect(paused()).toBe(false);
});

test("the page is told which of its shortcuts the game hands over", () => {
    show();
    hear("ready");
    expect(last("input")).toMatchObject({ ask: true });
    expect(hands).toEqual([]);
    hear("key", { hands: ["dpad-down", "KeyO", "KeyW"] });
    expect(hands).toEqual(["KeyO", "dpad-down"]);
    // A menu of the game's own has the d-pad.
    hear("key", { hands: ["KeyO"] });
    expect(hands).toEqual(["KeyO"]);
    // Loaded again, or another game: nothing is known until it says so.
    hear("ready");
    expect(hands).toEqual([]);
    hear("key", { hands: ["KeyO"] });
    show({ game: "chess" });
    expect(hands).toEqual([]);
});
