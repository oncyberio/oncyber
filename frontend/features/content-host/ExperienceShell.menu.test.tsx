/** @jest-environment jsdom */
import "./menuVisitor.testSetup";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import ControllerHost from "@features/controller/ControllerHost";
import {
    closeOncyberMenu,
    oncyberMenuOpen,
} from "@features/controller/controllerStore";
import { soundStore } from "@features/games/contract/gameAudio";
import { heardSound, resetSoundHint } from "@features/sound/soundHint";
import { resetPadState } from "../../../games/runtime/src/pad";
import ExperienceShell from "./ExperienceShell";
import { returnWithParty } from "@features/party/partyLine";

// The shell's side of the Oncyber menu, and the shortcuts on its dock. The
// menu itself has tests of its own (features/oncyber-menu).
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// These checks exercise the active place, independent of the recommendations feed.
jest.mock("@features/oncyber-menu/StartPlaces", () => () => null);
jest.mock("@features/landing-carousel/components/Header", () => ({
    __esModule: true,
    default: () => <header />,
}));
jest.mock("@features/party/partyLine", () => ({
    usePartyLine: () => null,
    returnWithParty: jest.fn(),
}));

const PS5 = "Wireless Controller (Vendor: 054c)";
const XBOX = "Xbox Wireless Controller (Vendor: 045e)";
let root: Root;
let touch: boolean;
let frames: FrameRequestCallback[];
let pads: any[];
const exit = jest.fn();
const actions = [
    { id: "emotes", label: "Emotes", keys: { pad: "button-y" }, onClick() {} },
    {
        id: "sound",
        label: "Turn sound off",
        keys: { keyboard: "M" },
        onClick() {},
    },
    { id: "voice", label: "Microphone", shortcut: "KeyM", onClick() {} },
    { id: "more", label: "More", onClick() {} },
];
const show = (props = {}, hosted = true) =>
    act(() =>
        root.render(
            <>
                {hosted && <ControllerHost />}
                <ExperienceShell
                    title="Glass Garden"
                    onExit={exit}
                    actions={actions}
                    {...props}
                />
            </>
        )
    );
const button = (name: string) =>
    document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const press = (name: string) => act(() => button(name).click());
/** The shortcut drawn beside a button's label, or null for none. */
const drawn = (name: string) => {
    const cap = button(name).parentElement.querySelector("[data-shortcut]");
    return (
        cap?.querySelector("svg")?.getAttribute("aria-label") ??
        cap?.textContent ??
        null
    );
};
const step = () => act(() => frames.splice(0).forEach((frame) => frame(0)));
const hold = (id: string) => {
    pads = [
        {
            id,
            index: 0,
            mapping: "standard",
            connected: true,
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, () => ({
                pressed: true,
                value: 1,
            })),
        },
    ];
    act(() => void window.dispatchEvent(new Event("gamepadconnected")));
    step();
};

beforeEach(() => {
    touch = false;
    frames = [];
    pads = [];
    (navigator as any).getGamepads = () => pads;
    (window as any).matchMedia = (query: string) => ({
        matches: query.includes("coarse")
            ? touch
            : query.includes("fine")
            ? !touch
            : false,
        addEventListener() {},
        removeEventListener() {},
    });
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((frame) =>
        frames.push(frame)
    );
    // jsdom lays nothing out: every element is a visible 10 px box.
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 10,
        height: 10,
    } as DOMRect);
    root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
    act(closeOncyberMenu);
    act(() => root.unmount());
    document.body.innerHTML = "";
    act(resetSoundHint);
    soundStore().set({ muted: false });
    jest.restoreAllMocks();
    jest.clearAllMocks();
    delete (navigator as any).getGamepads;
    delete (window as any).matchMedia;
    resetPadState();
});

describe("the menu's button", () => {
    test("opens this place’s menu from the corner without a second Back button", () => {
        show();
        const menu = button("Menu");
        expect(button("Back to previous world")).toBeNull();
        expect(menu.closest(".experience-corner")).not.toBeNull();
        expect(menu.getAttribute("aria-expanded")).toBe("false");
        press("Menu");
        expect(menu.getAttribute("aria-expanded")).toBe("true");
        expect(
            document.querySelector("[data-oncyber-menu] .status").textContent
        ).toBe("Glass Garden");
    });

    test("isn't there on a page that has no menu", () => {
        show({}, false);
        expect(document.querySelector(".experience-state").textContent).toBe(
            "Glass Garden"
        );
        expect(button("Menu")).toBeNull();
    });

    test("opens it with a finger, with no shortcut anywhere", () => {
        touch = true;
        show();
        act(() => {
            const down = new Event("pointerdown", { bubbles: true }) as any;
            down.pointerType = "touch";
            document.body.dispatchEvent(down);
        });
        expect(document.querySelector("[data-shortcut]")).toBeNull();
        press("Menu");
        expect(oncyberMenuOpen()).toBe(true);
        expect(document.querySelector("[data-shortcut]")).toBeNull();
    });

    test("says its key only where the key reaches the page", () => {
        show();
        expect(drawn("Menu")).toBe("O");
        expect(button("Menu").getAttribute("aria-keyshortcuts")).toBe("O");
        // A game that keeps O, or a build that doesn't hand it over.
        show({ menu: { keyboard: false } });
        expect(drawn("Menu")).toBeNull();
        expect(button("Menu").hasAttribute("aria-keyshortcuts")).toBe(false);
    });

    test("O reopens the current game menu with fresh actions after returning focus", () => {
        const game = document.body.appendChild(
            document.createElement("iframe")
        );
        const resume = jest.fn(() => game.focus());
        const pick = jest.fn();
        const restart = jest.fn();
        const visit = (id: string, label: string, run: () => void) => {
            show({
                menu: {
                    game: true,
                    keyboard: true,
                    resume,
                    rows: [{ id, label, run }],
                },
            });
        };
        const key = (repeat = false) =>
            act(() => {
                document.activeElement.dispatchEvent(
                    new KeyboardEvent("keydown", {
                        code: "KeyO",
                        key: "o",
                        bubbles: true,
                        cancelable: true,
                        repeat,
                    })
                );
            });
        const row = (id: string) =>
            document.querySelector<HTMLButtonElement>(
                `[data-oncyber-menu] [data-menu-row="row:${id}"]`
            );
        visit("crew", "Pick a crew", pick);
        key();
        expect(row("crew").textContent).toBe("Pick a crew");
        act(() => row("crew").click());
        expect(pick).toHaveBeenCalledTimes(1);
        expect(oncyberMenuOpen()).toBe(false);
        expect(document.activeElement).toBe(game);
        key(true);
        expect(oncyberMenuOpen()).toBe(false);
        visit("restart", "Start the match again", restart);
        key();
        expect(row("crew")).toBeNull();
        expect(row("restart").textContent).toBe("Start the match again");
        key();
        expect(oncyberMenuOpen()).toBe(false);
        expect(document.activeElement).toBe(game);
        expect(resume).toHaveBeenCalledTimes(2);
        expect(restart).not.toHaveBeenCalled();
    });

    test.each([
        [PS5, "Options"],
        [XBOX, "Menu"],
    ])("is the controller's own Start button in hand: %s", (id, name) => {
        show();
        hold(id);
        expect(drawn("Menu")).toBe(name);
        expect(button("Menu").querySelector("img").getAttribute("src")).toBe(
            "/brand/oncyber-original.svg"
        );
    });
});

describe("the way out of the menu", () => {
    const leave = () => {
        press("Menu");
        const row = document.querySelector<HTMLButtonElement>(
            '[data-oncyber-menu] [data-menu-row="leave"]'
        );
        expect(row.textContent).toMatch(/^Leave/);
        act(() => row.click());
        expect(oncyberMenuOpen()).toBe(false);
    };

    test("is the one the place already has", () => {
        const back = jest.fn();
        show({ onBack: back });
        leave();
        expect(back).toHaveBeenCalledTimes(1);
        expect(returnWithParty).not.toHaveBeenCalled();
        expect(exit).not.toHaveBeenCalled();
        const home = jest.fn();
        show({ onHome: home });
        leave();
        expect(home).toHaveBeenCalledTimes(1);
        expect(returnWithParty).toHaveBeenCalledWith("home");
        show();
        leave();
        expect(exit).toHaveBeenCalledTimes(1);
    });
});

describe("the dock's labels", () => {
    test("draw the shortcut that works on the device in hand", () => {
        show({ menu: { kind: "hangout" } });
        expect(["Emotes", "Microphone"].map(drawn)).toEqual([null, "Ctrl+M"]);
        expect(button("Microphone").getAttribute("aria-keyshortcuts")).toBe(
            "Control+M"
        );
        press("Menu");
        const sound = document.querySelector('[data-tool="sound"]');
        expect(sound.getAttribute("aria-keyshortcuts")).toBe("M");
        expect(sound.getAttribute("aria-checked")).toBe("true");
        act(() => closeOncyberMenu());
        hold(XBOX);
        expect(["Emotes", "Microphone"].map(drawn)).toEqual(["Y", null]);
    });

    test("the first hint about M is for whoever has keys", () => {
        const hint = () => document.querySelector("[data-sound-hint]");
        show();
        act(() => heardSound("/games/one"));
        expect(hint().textContent).toContain("Mute Sound");
        hold(PS5);
        expect(hint()).toBeNull();
        expect(drawn("Menu")).toBe("Options");
        expect(button("Turn sound off")).toBeNull();
        localStorage.clear();
    });

    test("on a phone, the chat button says Enter once a key is used", () => {
        (window as any).matchMedia = (query: string) => ({
            // A phone's layout, with a keyboard beside it.
            matches: !/hover|pointer/.test(query),
            addEventListener() {},
            removeEventListener() {},
        });
        act(
            () =>
                void window.dispatchEvent(
                    new KeyboardEvent("keydown", { code: "KeyW" })
                )
        );
        show({
            chat: {
                open: false,
                onOpenChange() {},
                hidden: false,
                inputRef: React.createRef(),
                inputAttributes: {},
                spaceLabel: "space",
                social: {
                    sessionId: "me",
                    status: "connected",
                    players: [],
                    messages: [],
                    sendMessage: () => true,
                },
            },
        });
        expect(drawn("Open chat")).toBe("↵");
        expect(button("Open chat").getAttribute("aria-keyshortcuts")).toBe(
            "Enter"
        );
    });
});
