/** @jest-environment jsdom */
import "./menuVisitor.testSetup";
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import NativeExperienceChrome from "./NativeExperienceChrome";
import { sharedRowQuery, nativePhoneControlsQuery } from "./experienceChrome";
import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import { usePanel } from "@components/_3DExhibit-v2/ui/ControlPanel/context/PanelProvider";
import {
    legacyPanelTab,
    spacePanelTransition,
    type SpacePanel,
} from "@components/_3DExhibit-v2/ui/ControlPanel/context/spacePanelMachine";
import { useWorld } from "@components/_3DExhibit-v2/hooks/useWorld";
import { showPrompt } from "@components/Dialogs";
import { useMediaQuery } from "@components/hooks/useMediaQuery";
import {
    closeOncyberMenu,
    openOncyberMenu,
    setControllerRemapOpen,
    setRemappedButtons,
} from "@features/controller/controllerStore";
import { pressDock } from "@features/controller/pagePad";
import { putOnScreen, forgetOnScreen } from "@features/oncyber-menu/onScreen";
import { menuPlace } from "@features/oncyber-menu/menuPlace";
import { resetPadState } from "../../../games/runtime/src/pad";

jest.mock("@components/_3DExhibit-v2/context/hooks/useVoice", () => ({
    AdminVoiceCommand: { MUTE_MIC: "mute" },
}));
jest.mock("@components/hooks/useMediaQuery", () => ({
    useMediaQuery: jest.fn(),
}));

const mockPush = jest.fn();
jest.mock("next/router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@features/lobby/LobbyExplorePanel", () => ({
    __esModule: true,
    default: ({ active, onClose, onSelect }: any) => (
        <section id="lobby-explore" data-active={active}>
            <button aria-label="Close search" onClick={onClose} />
            <button
                aria-label="Open Museum"
                onClick={() =>
                    onSelect({ id: "m", title: "Museum", href: "/museum" })
                }
            />
        </section>
    ),
}));
jest.mock("@features/landing-carousel/components/Header", () => ({
    __esModule: true,
    default: () => <header />,
}));
jest.mock("@components/_3DExhibit-v2/context/MultiplayerProvider", () => ({
    useMultiplayer: jest.fn(),
}));
// The space's avatar state: what it is asked to wear.
const mockWear = jest.fn();
jest.mock("@components/context/VrmContext", () => ({
    useVrm: () => ({ wearVrm: mockWear, activeVrm: { id: "square" } }),
}));
// The page around the space, when it runs in the site's frame; null when
// it does not.
let mockFramed: {
    send: jest.Mock;
    listen: (handler: (kind: string, data: any) => void) => () => void;
    say: (kind: string, data: any) => void;
} | null = null;
jest.mock("@features/worlds/worldDocument", () => ({
    ...jest.requireActual("@features/worlds/worldDocument"),
    worldDocument: () => mockFramed,
}));
jest.mock("@components/_3DExhibit-v2/hooks/useWorld", () => ({
    useWorld: jest.fn(),
}));
jest.mock(
    "@components/_3DExhibit-v2/ui/ControlPanel/context/PanelProvider",
    () => ({ usePanel: jest.fn(), Mode: { MULTIPLAYER: 0, SOLO: 1 } })
);
jest.mock(
    "@components/_3DExhibit-v2/three/factory/player/instanceavatarvrm/constants",
    () => ({ EMOTES: [{ name: "WAVING" }, { name: "HIPHOP" }] })
);
// Stands in for the voice level readout's lazy chunk, and keeps its loader.
jest.mock("next/dynamic", () => {
    const loaders: Array<() => Promise<any>> = [];
    const dynamic = (loader: () => Promise<any>) => {
        loaders.push(loader);
        // Other lazy parts (the site's header) are given no voice service
        // and draw nothing here.
        return (props: any) =>
            "voiceService" in props ? (
                <div
                    data-voice-debug=""
                    data-service={props.voiceService?.name}
                />
            ) : null;
    };
    return Object.assign(dynamic, { loaders });
});
const mockLoaders: Array<() => Promise<any>> =
    jest.requireMock("next/dynamic").loaders;
jest.mock("@components/Dialogs", () => ({
    showError: jest.fn(),
    showPrompt: jest.fn(),
}));
const { showError } = jest.requireMock("@components/Dialogs");

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let social: any;
let panel: any;
let world: any;
const mediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
const matchMedia = window.matchMedia;
type ChromeProps = Omit<
    React.ComponentProps<typeof NativeExperienceChrome>,
    "exhibit"
>;
// Holds the one open panel the way PanelProvider does.
function Harness(props: ChromeProps) {
    const [open, setOpen] = useState<SpacePanel>(panel.currentTab);
    panel.spacePanel = open;
    panel.currentTab = legacyPanelTab(open);
    panel.dispatchSpacePanel.mockImplementation((event) =>
        setOpen((current) => spacePanelTransition(current, event))
    );
    panel.setCurrentTab.mockImplementation((action) =>
        setOpen((current) =>
            spacePanelTransition(current, {
                type: "tab",
                tab:
                    typeof action === "function"
                        ? action(legacyPanelTab(current))
                        : action,
            })
        )
    );
    const [phoneOpen, setPhoneOpen] = useState(social.chat.isChatOpen);
    social.chat.isChatOpen = phoneOpen;
    social.chat.setIsChatOpen.mockImplementation(setPhoneOpen);
    return (
        <NativeExperienceChrome
            exhibit={{ info: { headline: "Gallery" } }}
            {...props}
        >
            <div data-testid="legacy-toolbar">Toolbar content</div>
        </NativeExperienceChrome>
    );
}
const render = (props: ChromeProps = {}) =>
    act(() => root.render(<Harness {...props} />));
const button = (label: string) =>
    container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const click = (label: string) => {
    expect(button(label)).not.toBeNull();
    act(() => button(label).click());
};
// Use the same tool dispatch as a controller when an action has moved
// into Start. Expanded and pinned actions also have a real button.
const tool = (id: string) => menuPlace()?.tools?.find((one) => one.id === id);
const activate = (id: string) => {
    act(() => {
        expect(pressDock(id)).toBe(true);
    });
};
const pin = (part: "emotes" | "people") => {
    act(() => putOnScreen(part, { place: "", kind: "gallery" }, true));
};
const more = () => container.querySelector('[aria-label="More options"]');
// What the notice slot above the dock says, if anything.
const notice = () =>
    container.querySelector('.experience-notice [role="alert"]')?.textContent;
const key = (
    value: string,
    options: KeyboardEventInit = {},
    target: EventTarget = window
) => {
    const event = new KeyboardEvent("keydown", {
        key: value,
        bubbles: true,
        cancelable: true,
        ...options,
    });
    act(() => target.dispatchEvent(event));
    return event;
};
const allowScreenCapture = () =>
    Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: { getDisplayMedia: jest.fn() },
    });
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    window.matchMedia = jest.fn().mockReturnValue({
        matches: true,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
    });
    (useMediaQuery as jest.Mock).mockReturnValue(false);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    social = {
        voice: {
            loading: false,
            voiceState: {
                type: "enabled",
                state: { isMuted: true, isPlaying: false },
            },
            toggleMuted: jest.fn(),
            togglePlaying: jest.fn(),
            requestVoicePermission: jest.fn(),
            cancelVoicePermissionRequest: jest.fn(),
        },
        room: { numOfUsers: 2, isMod: false },
        chat: {
            admins: ["admin"],
            isChatDisplayed: false,
            isChatOpen: false,
            setIsChatOpen: jest.fn(),
            setIsTyping: jest.fn(),
            setIsChatDisplayed: jest.fn(),
        },
        changeMode: jest.fn(),
    };
    panel = {
        currentTab: "",
        setCurrentTab: jest.fn(),
        spacePanel: "",
        dispatchSpacePanel: jest.fn(),
        selectedMode: 0,
        settings: { camera: "third_person" },
        handleSettings: jest.fn(),
        addTogglerRef: jest.fn(),
        setActiveProfileTab: jest.fn(),
    };
    world = { playEmote: jest.fn(), takeScreenshot: jest.fn() };
    (useMultiplayer as jest.Mock).mockReturnValue(social);
    (usePanel as jest.Mock).mockReturnValue(panel);
    (useWorld as jest.Mock).mockReturnValue({ current: world });
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.removeItem("oncyber:on-screen");
    forgetOnScreen();
    window.matchMedia = matchMedia;
    if (mediaDevices)
        Object.defineProperty(navigator, "mediaDevices", mediaDevices);
    else delete (navigator as any).mediaDevices;
    jest.clearAllMocks();
});

test("the Oncyber menu over a space: its settings, who is here, and nothing left open under it", () => {
    social.chat.admins = [];
    social.chat.users = ["me", "ada"].map((sessionId) => ({
        sessionId,
        userData: { username: sessionId },
    }));
    social.room.sessionId = "me";
    render();
    expect(menuPlace()).toMatchObject({ title: "Gallery", keyboard: true });
    expect(tool("people")).toMatchObject({ badge: 2, expanded: false });
    expect(container.querySelector("[data-people-on-screen]")).toBeNull();
    pin("people");
    expect(
        [
            ...container.querySelectorAll(
                "[data-people-on-screen] li .people-name"
            ),
        ].map((item) => item.textContent)
    ).toEqual(["You", "ada"]);
    expect(tool("settings").label).toBe("Space settings");
    activate("settings");
    expect(panel.spacePanel).toBe("settings");
    // The menu opened again: the panel makes way.
    act(() => openOncyberMenu());
    expect(panel.spacePanel).toBe("");
    act(() => closeOncyberMenu());
    act(() =>
        container
            .querySelector<HTMLButtonElement>(
                "[data-people-on-screen] h2 button"
            )
            .click()
    );
    expect(tool("people").expanded).toBe(true);
    expect(panel.spacePanel).toBe("people");
    // On your own there are no people to show, even if pinned.
    panel.selectedMode = 1;
    render();
    expect(container.querySelector("[data-people-on-screen]")).toBeNull();
    expect(tool("people")).toBeUndefined();
});

test("on a controller the dock says which button opens what, wherever the visitor moved it", () => {
    const pressed = { pressed: true, value: 1 };
    (navigator as any).getGamepads = () => [
        {
            id: "Xbox Wireless Controller (Vendor: 045e)",
            index: 0,
            mapping: "standard",
            connected: true,
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, () => pressed),
        },
    ];
    const label = (action: string) =>
        container
            .querySelector(
                `[data-experience-action="${action}"] [data-shortcut] svg`
            )
            ?.getAttribute("aria-label");
    try {
        render();
        act(() => void window.dispatchEvent(new Event("gamepadconnected")));
        expect(tool("search").keys.pad).toBe("button-select");
        expect(button("Emotes")).toBeNull();
        pin("emotes");
        activate("search");
        expect([label("emotes"), label("search"), label("more")]).toEqual([
            "Y",
            "View",
            undefined,
        ]);
        act(() => {
            setControllerRemapOpen(true, "world");
            setRemappedButtons({
                "": { "button-y": "button-x", "button-x": "button-y" },
            });
            setControllerRemapOpen(false);
        });
        expect(label("emotes")).toBe("X");
    } finally {
        act(() => {
            setControllerRemapOpen(true, "world");
            setRemappedButtons({});
            setControllerRemapOpen(false);
        });
        delete (navigator as any).getGamepads;
        resetPadState();
    }
});

test("microphone stays off until the visitor invokes the native voice action", () => {
    render();
    expect(social.voice.toggleMuted).not.toHaveBeenCalled();
    click("Enable microphone");
    expect(social.voice.toggleMuted).toHaveBeenCalledTimes(1);
    social.voice.voiceState.state.isMuted = false;
    render();
    expect(button("Mute microphone").getAttribute("aria-pressed")).toBe("true");
    click("Mute microphone");
    expect(social.voice.toggleMuted).toHaveBeenCalledTimes(2);
});

test("the microphone's shortcut is Ctrl with M (Control on a Mac); M on its own is the world's", () => {
    render();
    const m = (options: KeyboardEventInit = {}, target?: EventTarget) =>
        key("m", { code: "KeyM", ...options }, target);
    m();
    m({ shiftKey: true });
    // Command with M is the system's on a Mac (it minimizes the window).
    m({ metaKey: true });
    expect(social.voice.toggleMuted).not.toHaveBeenCalled();

    expect(m({ ctrlKey: true }).defaultPrevented).toBe(true);
    expect(social.voice.toggleMuted).toHaveBeenCalledTimes(1);

    // not a held key, not with Alt, and not while the visitor types
    m({ ctrlKey: true, repeat: true });
    m({ ctrlKey: true, altKey: true });
    const input = document.createElement("input");
    container.append(input);
    m({ ctrlKey: true }, input);
    expect(social.voice.toggleMuted).toHaveBeenCalledTimes(1);

    const voice = button("Enable microphone");
    expect(voice.getAttribute("aria-keyshortcuts")).toBe("Control+M");
});

test("restricted native voice preserves moderator permission and lets a pending request be cancelled", () => {
    social.voice.voiceState = { type: "disabled" };
    social.chat.admins = [];
    render();
    click("Request to speak");
    // Said above the dock, not in a dialog.
    expect(notice()).toBe(
        "No moderator is available to allow voice right now."
    );
    expect(showError).not.toHaveBeenCalled();
    expect(social.voice.requestVoicePermission).not.toHaveBeenCalled();
    social.chat.admins = ["admin"];
    click("Request to speak");
    expect(notice()).toBeUndefined();
    expect(social.voice.requestVoicePermission).toHaveBeenCalledWith("mic");
    expect(social.voice.toggleMuted).not.toHaveBeenCalled();
    social.voice.voiceState = { type: "pending", reason: "mic" };
    render();
    expect(button("Request sent · Cancel").disabled).toBe(false);
    expect(
        button("Request sent · Cancel").querySelector(
            ".chat-mic-mark .experience-control-icon"
        )
    ).not.toBeNull();
    click("Request sent · Cancel");
    expect(social.voice.cancelVoicePermissionRequest).toHaveBeenCalledTimes(1);
    expect(social.voice.requestVoicePermission).toHaveBeenCalledTimes(1);
    expect(social.voice.toggleMuted).not.toHaveBeenCalled();
});

test("the no-moderator notice leaves when a moderator arrives or after a while", () => {
    jest.useFakeTimers();
    try {
        social.voice.voiceState = { type: "disabled" };
        social.chat.admins = [];
        render();
        click("Request to speak");
        expect(notice()).toBeTruthy();
        social.chat.admins = ["admin"];
        render();
        expect(notice()).toBeUndefined();
        social.chat.admins = [];
        render();
        click("Request to speak");
        expect(notice()).toBeTruthy();
        act(() => {
            jest.advanceTimersByTime(8000);
        });
        expect(notice()).toBeUndefined();
    } finally {
        jest.useRealTimers();
    }
});

test("solo voice explains its availability without connecting or requesting a microphone", () => {
    panel.selectedMode = 1;
    render();
    expect(button("People")).toBeNull();
    const label = "Voice is available in Multiplayer mode";
    expect(button(label).disabled).toBe(true);
    click(label);
    key("m");
    expect(social.voice.toggleMuted).not.toHaveBeenCalled();
    expect(social.voice.requestVoicePermission).not.toHaveBeenCalled();
    expect(social.changeMode).not.toHaveBeenCalled();
    activate("avatar");
    expect(panel.spacePanel).toBe("avatars");
    activate("more");
    expect(button("Show chat")).toBeNull();
    expect(button("Explore spaces")).toBeNull();
    click("Settings");
    expect(panel.currentTab).toBe("settings");
});

describe("in the site's frame, the avatar picker is the page's", () => {
    beforeEach(() => {
        const heard = new Set<(kind: string, data: any) => void>();
        mockFramed = {
            send: jest.fn(),
            listen: (handler) => {
                heard.add(handler);
                return () => void heard.delete(handler);
            },
            say: (kind, data) =>
                heard.forEach((handler) => handler(kind, data)),
        };
        mockWear.mockClear();
    });
    afterEach(() => {
        mockFramed = null;
    });

    test("Avatars asks the page for its picker and draws none here", () => {
        render();
        activate("avatar");
        // ... saying what it has on, so the picker opens on it.
        expect(mockFramed.send).toHaveBeenCalledWith("avatar-picker", {
            avatarId: "square",
        });
        expect(tool("avatar").expanded).toBe(false);
    });

    test("the avatar chosen there is worn here; nothing else is", () => {
        render();
        act(() =>
            mockFramed.say("avatar", {
                avatarUrl: "https://cdn.example/robot.vrm",
                avatarId: "robot",
                avatarName: "Robot",
            })
        );
        expect(mockWear).toHaveBeenCalledWith({
            id: "robot",
            name: "Robot",
            url: "https://cdn.example/robot.vrm",
        });
        act(() => mockFramed.say("avatar", { avatarUrl: "javascript:1" }));
        act(() => mockFramed.say("identity", { avatarUrl: "/a.vrm" }));
        expect(mockWear).toHaveBeenCalledTimes(1);
    });
});

test("More keeps the full avatar settings: uploads, size and profile", () => {
    render();
    activate("more");
    click("Avatar settings");
    expect(panel.setActiveProfileTab).toHaveBeenCalledWith("profile");
    expect(panel.currentTab).toBe("profile");
    expect(more()).toBeNull();
});

test.each([false, true])(
    "discovery stays in the main search action, with no duplicate in More (mobile=%s)",
    (mobile) => {
        render({ mobile });
        expect(tool("search")).toMatchObject({
            label: "Search worlds",
            expanded: false,
        });
        activate("more");
        expect(more()).not.toBeNull();
        expect(button("More").getAttribute("aria-expanded")).toBe("true");
        expect(button("More").getAttribute("aria-controls")).toBe(more().id);
        expect(button("Explore spaces")).toBeNull();
        activate("search");
        expect(more()).toBeNull();
        expect(
            container
                .querySelector("#lobby-explore")
                .getAttribute("data-active")
        ).toBe("true");
    }
);

test.each([false, true])(
    "tablet controls leave actions in Start and keep pinned Emotes accessible (mobile=%s)",
    async (mobile) => {
        (useMediaQuery as jest.Mock).mockImplementation(
            (query) => query === sharedRowQuery
        );
        render({ mobile });
        expect(container.querySelector(".experience-dock")).toBeNull();
        expect(button("Enable microphone")).not.toBeNull();
        expect(tool("people")).toBeDefined();
        activate("more");
        expect(more().querySelector('[aria-label="Avatars"]')).toBeNull();
        expect(more().querySelector('[aria-label="Emotes"]')).toBeNull();
        activate("avatar");
        expect(panel.spacePanel).toBe("avatars");
        expect(more()).toBeNull();
        activate("emotes");
        expect(panel.currentTab).toBe("");
        click("Animations: Pin");
        await act(async () =>
            container
                .querySelector<HTMLButtonElement>(
                    '#native-emotes button[data-emote-name="HIPHOP"]'
                )
                .click()
        );
        expect(world.playEmote).toHaveBeenCalledWith(1);
        expect(container.querySelector("#native-emotes")).toBeNull();
        expect(document.activeElement).toBe(button("Emotes"));
    }
);

const phoneWidth = () =>
    (useMediaQuery as jest.Mock).mockImplementation(
        (query) =>
            query === nativePhoneControlsQuery || query === sharedRowQuery
    );

test.each([false, true])(
    "phone chat shares one control with the microphone, leaving tools in Start (mobile=%s)",
    (mobile) => {
        phoneWidth();
        render({ mobile });
        const piece = container.querySelector("[data-chat-piece]");
        const labels = () =>
            [...piece.querySelectorAll("button")].map((one) =>
                one.getAttribute("aria-label")
            );
        expect(labels()).toEqual(["Open chat, 2 here", "Enable microphone"]);
        click("Open chat, 2 here");
        expect(labels()).toEqual(["Close chat", "Enable microphone"]);
        expect(social.chat.setIsChatDisplayed).toHaveBeenCalledWith(true);
        expect(button("Avatars")).toBeNull();
        expect(button("More")).toBeNull();
        click("Enable microphone");
        expect(social.voice.toggleMuted).toHaveBeenCalledTimes(1);
        click("Close chat");
        expect(social.chat.isChatOpen).toBe(false);
        expect(social.chat.setIsTyping).toHaveBeenCalledWith(false);
        expect(labels()).toEqual(["Open chat, 2 here", "Enable microphone"]);
        activate("avatar");
        expect(panel.spacePanel).toBe("avatars");
        activate("emotes");
        expect(panel.currentTab).toBe("");
        key("Escape");
        expect(button("Close animations")).toBeNull();
        activate("more");
        expect(more()).not.toBeNull();
        expect(button("Avatars")).toBeNull();
        expect(button("Emotes")).toBeNull();
        expect(button("Show chat")).toBeNull();
        expect(tool("people").badge).toBe(2);
    }
);

test("resizing while animations are open restores focus to the pinned button", () => {
    render();
    pin("emotes");
    click("Emotes");
    phoneWidth();
    render();
    expect(button("Emotes")).toBeNull();
    expect(button("Close animations")).not.toBeNull();
    key("Escape");
    expect(container.querySelector("#native-emotes")).toBeNull();
    expect(document.activeElement).toBe(button("Emotes"));
});

test("Settings uses the shared utility panel and returns to More", () => {
    render();
    activate("more");
    click("Settings");
    expect(panel.currentTab).toBe("settings");
    expect(more()).toBeNull();
    const dialog = container.querySelector(
        '[role="dialog"][aria-label="Settings"]'
    );
    expect(
        dialog.querySelector('[data-testid="legacy-toolbar"]')
    ).not.toBeNull();
    expect(document.activeElement).toBe(dialog.querySelector("h2"));
    click("Back to More");
    expect(panel.currentTab).toBe("");
    expect(more()).not.toBeNull();
    click("Settings");
    key(
        "Escape",
        {},
        container.querySelector('[role="dialog"][aria-label="Settings"]')
    );
    expect(panel.currentTab).toBe("");
    expect(document.activeElement).toBe(button("Settings"));
    act(() => panel.setCurrentTab("help"));
    expect(container.querySelector(".visitor-native-panel")).toBeNull();
});

test("desktop Space controls retains the existing native dashboard", () => {
    render();
    activate("more");
    click("Space controls");
    expect(panel.currentTab).toBe("dashboard");
    expect(
        container.querySelector(
            '.visitor-native-panel [data-testid="legacy-toolbar"]'
        )
    ).not.toBeNull();
    expect(more()).toBeNull();
});

test("More Escape and close remove the temporary button while outside pointerdown preserves target focus", () => {
    render();
    activate("more");
    button("Settings").focus();
    expect(key("Escape", { isComposing: true }).defaultPrevented).toBe(false);
    expect(more()).not.toBeNull();
    expect(key("Escape").defaultPrevented).toBe(true);
    expect(more()).toBeNull();
    expect(button("More")).toBeNull();
    expect(tool("more").expanded).toBe(false);
    expect(document.activeElement).toBe(document.body);
    activate("more");
    click("Close options");
    expect(button("More")).toBeNull();
    expect(tool("more").expanded).toBe(false);
    expect(document.activeElement).toBe(document.body);
    activate("more");
    act(() =>
        more().dispatchEvent(new Event("pointerdown", { bubbles: true }))
    );
    expect(more()).not.toBeNull();
    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    act(() =>
        outside.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    );
    expect(more()).toBeNull();
    expect(document.activeElement).toBe(outside);
    outside.remove();
});

test("More and Emotes are mutually exclusive and emote Escape keeps its own focus target", () => {
    render();
    pin("emotes");
    click("Emotes");
    expect(
        container.querySelector('section[aria-label="Animations"]')
    ).not.toBeNull();
    activate("more");
    expect(
        container.querySelector('section[aria-label="Animations"]')
    ).toBeNull();
    activate("emotes");
    expect(more()).toBeNull();
    key("Escape");
    expect(document.activeElement).toBe(button("Emotes"));
});

test("photo, chat, feedback and moderator requests preserve their native actions", () => {
    social.room.isMod = true;
    render();
    activate("more");
    click("Take a photo");
    expect(world.takeScreenshot).toHaveBeenCalledWith({
        color: null,
        download: true,
    });
    expect(more()).toBeNull();
    click("Open chat, 2 here");
    expect(social.chat.setIsChatDisplayed).toHaveBeenCalledWith(true);
    expect(social.chat.isChatOpen).toBe(true);
    click("Close chat");
    expect(social.chat.isChatOpen).toBe(false);
    expect(social.chat.setIsTyping).toHaveBeenCalledWith(false);
    activate("more");
    click("Admin controls");
    click("Requests to speak");
    expect(panel.currentTab).toBe("voiceRequests");
    // Admin controls live in More, so a closed panel can be opened again.
    activate("more");
    click("Admin controls");
    click("Moderate people");
    expect(panel.currentTab).toBe("users");
    activate("more");
    click("Send feedback");
    expect(panel.currentTab).toBe("feedback");
});

test("moderator tools follow the live role and return focus as the queue changes", () => {
    social.room.isMod = true;
    social.voice.voiceRequests = [{}, {}];
    render();
    activate("more");
    expect(button("Moderate people")).toBeNull();
    expect(button("Requests to speak · 2")).toBeNull();
    click("Admin controls · 2");
    expect(more()).toBeNull();
    expect(panel.spacePanel).toBe("admin");
    expect(document.activeElement).toBe(button("Moderate people"));
    key("ArrowDown", {}, document.activeElement);
    expect(document.activeElement).toBe(button("Requests to speak · 2"));
    click("Requests to speak · 2");
    expect(panel.currentTab).toBe("voiceRequests");
    social.voice.voiceRequests = [];
    click("Back to Admin controls");
    expect(document.activeElement).toBe(button("Requests to speak"));
    click("Moderate people");
    expect(panel.currentTab).toBe("users");
    click("Back to Admin controls");
    expect(document.activeElement).toBe(button("Moderate people"));
    key("Escape", {}, document.activeElement);
    expect(document.activeElement).toBe(button("Admin controls"));
    click("Admin controls");
    click("Requests to speak");
    social.room.isMod = false;
    render();
    expect(panel.currentTab).toBe("");
    expect(container.querySelector("[data-native-utility-panel]")).toBeNull();
    activate("more");
    expect(button("Moderate people")).toBeNull();
    expect(button("Requests to speak")).toBeNull();
    expect(button("Admin controls")).toBeNull();
});

test("admin tools close on role loss, and U never adds a detour through the shield", () => {
    social.room.isMod = true;
    render({ mobile: true });
    act(() => panel.setCurrentTab("users"));
    expect(button("Back to Admin controls")).toBeNull();
    click("Back to More");
    click("Admin controls");
    expect(button("Moderate people")).not.toBeNull();
    social.room.isMod = false;
    render({ mobile: true });
    expect(panel.spacePanel).toBe("");
    expect(button("Moderate people")).toBeNull();
    activate("more");
    expect(button("Admin controls")).toBeNull();
});

test("screen sharing retains the host permission flow and refuses duplicate pending requests", () => {
    allowScreenCapture();
    social.voice.voiceState = { type: "disabled" };
    social.chat.admins = [];
    render();
    activate("more");
    click("Share screen or audio");
    // More closes and the dock says why, instead of a dialog.
    expect(more()).toBeNull();
    expect(notice()).toBe(
        "No moderator is available to allow sharing right now."
    );
    expect(showError).not.toHaveBeenCalled();
    expect(social.voice.requestVoicePermission).not.toHaveBeenCalled();
    social.chat.admins = ["admin"];
    activate("more");
    expect(notice()).toBeUndefined();
    click("Share screen or audio");
    expect(social.voice.requestVoicePermission).toHaveBeenCalledWith(
        "broadcast"
    );
    expect(more()).toBeNull();
    social.voice.voiceState = { type: "pending", reason: "broadcast" };
    activate("more");
    expect(button("Share screen or audio").disabled).toBe(true);
    click("Share screen or audio");
    expect(social.voice.requestVoicePermission).toHaveBeenCalledTimes(1);
});

test("enabled sharing opens native configuration, chooses its display, and can be stopped", () => {
    allowScreenCapture();
    render();
    activate("more");
    click("Share screen or audio");
    expect(panel.currentTab).toBe("audioSharing");
    social.voice.voiceState.state.isPlaying = true;
    social.voice.voiceState.state.videoStreamState = { hasVideo: true };
    activate("more");
    click("Choose screen display");
    expect(panel.currentTab).toBe("select-media-placeholder");
    activate("more");
    click("Stop sharing");
    expect(social.voice.togglePlaying).toHaveBeenCalledWith(false);
    expect(more()).toBeNull();
});

test("mobile keeps photo while omitting duplicate discovery and unavailable desktop utilities", () => {
    allowScreenCapture();
    render({ mobile: true });
    activate("more");
    expect(button("Explore spaces")).toBeNull();
    expect(button("Take a photo")).not.toBeNull();
    expect(button("Space controls")).toBeNull();
    expect(button("Share screen or audio")).toBeNull();
    expect(button("Requests to speak")).toBeNull();
});

test("animation cards preserve native indexes and return focus after selection", () => {
    render();
    pin("emotes");
    click("Emotes");
    expect(button("Emotes").getAttribute("aria-controls")).toBe(
        "native-emotes"
    );
    expect(button("Emotes").getAttribute("aria-expanded")).toBe("true");
    const emote = container.querySelector<HTMLButtonElement>(
        '#native-emotes button[data-emote-name="HIPHOP"]'
    );
    act(() => emote.click());
    expect(world.playEmote).toHaveBeenCalledWith(1);
    expect(container.querySelector("#native-emotes")).toBeNull();
    expect(button("Emotes").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button("Emotes"));
});

test("native animation waits for third-person camera before playing", async () => {
    let finishCamera: () => void;
    panel.settings.camera = "first_person";
    panel.handleSettings.mockImplementation(
        () =>
            new Promise<void>((resolve) => {
                finishCamera = resolve;
            })
    );
    render();
    activate("emotes");
    const emote = container.querySelector<HTMLButtonElement>(
        '#native-emotes button[data-emote-name="WAVING"]'
    );
    act(() => emote.click());
    expect(panel.handleSettings).toHaveBeenCalledWith("camera", "third_person");
    expect(world.playEmote).not.toHaveBeenCalled();
    await act(async () => finishCamera());
    expect(world.playEmote).toHaveBeenCalledWith(0);
    expect(container.querySelector("#native-emotes")).toBeNull();
});

test("host-owned animation callback retains its index and original clip name", async () => {
    const onEmote = jest.fn().mockResolvedValue(undefined);
    render({ onEmote });
    activate("emotes");
    await act(async () => {
        container
            .querySelector<HTMLButtonElement>(
                '#native-emotes button[data-emote-name="HIPHOP"]'
            )
            .click();
    });
    expect(onEmote).toHaveBeenCalledWith(1, "HIPHOP");
    expect(world.playEmote).not.toHaveBeenCalled();
    expect(panel.handleSettings).not.toHaveBeenCalled();
    expect(container.querySelector("#native-emotes")).toBeNull();
});

test("animation panel retains inside clicks and dismisses outside without stealing focus", () => {
    render();
    activate("emotes");
    const animations = container.querySelector("#native-emotes");
    act(() =>
        animations.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    );
    expect(container.querySelector("#native-emotes")).not.toBeNull();
    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    act(() =>
        outside.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    );
    expect(container.querySelector("#native-emotes")).toBeNull();
    expect(document.activeElement).toBe(outside);
    outside.remove();
});

test("Stop animation stops the native avatar without changing camera or routing through play analytics", () => {
    const onEmote = jest.fn();
    panel.settings.camera = "first_person";
    render({ onEmote });
    pin("emotes");
    click("Emotes");
    const stop = [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "Stop animation"
    );
    act(() => stop.click());
    expect(world.playEmote).toHaveBeenCalledWith(-1);
    expect(panel.handleSettings).not.toHaveBeenCalled();
    expect(onEmote).not.toHaveBeenCalled();
    expect(container.querySelector("#native-emotes")).toBeNull();
    expect(document.activeElement).toBe(button("Emotes"));
});

test("Search worlds opens the lobby search panel, keeps it between opens and routes to a picked world", () => {
    render();
    const search = () => container.querySelector("#lobby-explore");
    expect(search()).toBeNull();
    activate("search");
    expect(search().getAttribute("data-active")).toBe("true");
    expect(button("Search worlds").getAttribute("aria-expanded")).toBe("true");
    click("Close search");
    expect(search().getAttribute("data-active")).toBe("false");
    expect(button("Search worlds")).toBeNull();
    expect(document.activeElement).toBe(document.body);
    activate("emotes");
    activate("search");
    expect(container.querySelector("#native-emotes")).toBeNull();
    click("Open Museum");
    expect(mockPush).toHaveBeenCalledWith("/museum");
    expect(search().getAttribute("data-active")).toBe("false");
});

// Every panel the chrome can show, as the visitor would find it on screen.
const openPanels = () =>
    [
        panel.currentTab,
        ["avatars", "people"].includes(panel.spacePanel) && panel.spacePanel,
        container.querySelector("#native-emotes") && "emotes",
        more() && "more",
        container
            .querySelector("#lobby-explore")
            ?.getAttribute("data-active") === "true" && "search",
    ].filter(Boolean);

test("opening any panel closes whichever was open, so only one is ever open", () => {
    social.chat.isChatDisplayed = true;
    render();
    expect(openPanels()).toEqual([]);
    for (const [id, opened] of [
        ["avatar", "avatars"],
        ["emotes", "emotes"],
        ["people", "people"],
        ["more", "more"],
        ["search", "search"],
        ["emotes", "emotes"],
        ["more", "more"],
        ["avatar", "avatars"],
        ["search", "search"],
        ["people", "people"],
    ]) {
        activate(id);
        expect(openPanels()).toEqual([opened]);
    }
    activate("people");
    expect(openPanels()).toEqual([]);
    // Chat is not a panel: none of that hid it.
    expect(social.chat.setIsChatDisplayed).not.toHaveBeenCalled();
});

test("a panel opened from outside the dock also closes emotes, More and search", () => {
    render();
    activate("emotes");
    // The U shortcut and the older panels write the tab directly.
    act(() =>
        panel.setCurrentTab((tab: string) => (tab === "users" ? "" : "users"))
    );
    expect(openPanels()).toEqual(["users"]);
    activate("more");
    act(() => panel.setCurrentTab("profile"));
    expect(openPanels()).toEqual(["profile"]);
    activate("search");
    act(() => panel.setCurrentTab("feedback"));
    expect(openPanels()).toEqual(["feedback"]);
    expect(tool("search").expanded).toBe(false);
});

const corner = () => container.querySelector(".experience-corner");
const presence = () => menuPlace().line;
const reason = () => corner().querySelector(".presence-reason")?.textContent;
const peopleBadge = () => tool("people")?.badge;

test.each([
    ["connecting", "Connecting…", undefined, "—"],
    ["connected", "2 here", undefined, 2],
    ["failed", "You’re offline", "Couldn’t connect.", "—"],
    ["lost", "You’re offline", "Connection lost.", "—"],
])(
    "a multiplayer space that is %s reports its status to Start and keeps recovery visible",
    (connection, shown, why, badge) => {
        social.connection = connection;
        render();
        expect(menuPlace().title).toBe("Gallery");
        expect(corner().querySelector(".presence-status")?.textContent).toBe(
            why ? shown : undefined
        );
        expect(presence()).toBe(shown);
        expect(reason()).toBe(why);
        // The people button never shows a count the line does not.
        expect(peopleBadge()).toBe(badge);
    }
);

const wayBack = () =>
    corner().querySelector<HTMLButtonElement>("button.presence-action");

test.each([
    // [connection, panel mode, reason, the way back]
    ["failed", 0, "Couldn’t connect.", "Try again"],
    ["lost", 0, "Connection lost.", "Rejoin"],
    // Being away puts the panel in solo; the reason is still shown.
    ["inactive", 1, "You were away for a while.", "Rejoin"],
    ["inactive", 0, "You were away for a while.", "Rejoin"],
])(
    "a %s connection says why and offers to join again",
    (connection, mode, why, label) => {
        social.connection = connection;
        social.rejoin = jest.fn().mockResolvedValue(true);
        panel.selectedMode = mode;
        render();
        expect(presence()).toBe("You’re offline");
        expect(reason()).toBe(why);
        expect(wayBack().textContent).toBe(label);
        act(() => wayBack().click());
        expect(social.rejoin).toHaveBeenCalledTimes(1);
        expect(social.changeMode).not.toHaveBeenCalled();
    }
);

test("a visitor the owner removed is told so, with no way back offered", () => {
    social.connection = "removed";
    social.rejoin = jest.fn();
    render();
    expect(presence()).toBe("You’re offline");
    expect(reason()).toBe("The owner removed you from this world.");
    expect(wayBack()).toBeNull();
    expect(peopleBadge()).toBe("—");
    // In solo too: the panel may have been moved there.
    panel.selectedMode = 1;
    render();
    expect(reason()).toBe("The owner removed you from this world.");
    expect(wayBack()).toBeNull();
    expect(social.rejoin).not.toHaveBeenCalled();
});

test("a changed password asks for the new one, and says when it is wrong", async () => {
    social.connection = "password-changed";
    social.rejoin = jest.fn();
    social.enterPassword = jest.fn();
    render();
    expect(reason()).toBe("The password changed. Enter the new one.");
    expect(wayBack().textContent).toBe("Enter password");
    act(() => wayBack().click());
    expect(showPrompt).toHaveBeenCalledTimes(1);
    const prompt = (showPrompt as jest.Mock).mock.calls[0][0];
    expect(prompt).toEqual(
        expect.objectContaining({
            type: "password",
            message: "The password changed. Enter the new one.",
        })
    );
    // The prompt shows what onSubmit throws, and closes when it resolves.
    social.enterPassword.mockResolvedValueOnce("password-error");
    await expect(prompt.onSubmit("wrong")).rejects.toThrow(
        "Incorrect password"
    );
    social.enterPassword.mockResolvedValueOnce("other-error");
    await expect(prompt.onSubmit("new")).rejects.toThrow(
        "Couldn’t check the password. Try again."
    );
    social.enterPassword.mockResolvedValueOnce(null);
    await expect(prompt.onSubmit("new")).resolves.toBeUndefined();
    expect(social.enterPassword.mock.calls).toEqual([
        ["wrong"],
        ["new"],
        ["new"],
    ]);
    expect(social.rejoin).not.toHaveBeenCalled();
});

test("a solo space, or one that has not tried to connect, says nothing about a connection", () => {
    // Solo keeps whatever the last attempt left behind; none of it is shown.
    for (const connection of ["idle", "failed", "lost", "connected"]) {
        panel.selectedMode = 1;
        social.connection = connection;
        render();
        expect(menuPlace().title).toBe("Gallery");
        expect(presence()).toBeUndefined();
        expect(corner().querySelector(".experience-offline")).toBeNull();
    }
    panel.selectedMode = 0;
    social.connection = "idle";
    render();
    expect(menuPlace().title).toBe("Gallery");
    expect(presence()).toBeUndefined();
    expect(corner().querySelector(".experience-offline")).toBeNull();
    expect(peopleBadge()).toBe(2);
    delete social.connection;
    render();
    expect(menuPlace().title).toBe("Gallery");
    expect(presence()).toBeUndefined();
    expect(corner().querySelector(".experience-offline")).toBeNull();
});

test("the count follows the room without being announced, and is never below the visitor", () => {
    social.connection = "connected";
    social.room.numOfUsers = 0;
    render();
    // Alone, the line stays quiet while People still counts the visitor.
    expect(presence()).toBeUndefined();
    expect(peopleBadge()).toBe(1);
    const spoken = container.querySelector('.experience-state[role="status"]');
    const announced: MutationRecord[] = [];
    const observer = new MutationObserver((records) =>
        announced.push(...records)
    );
    observer.observe(spoken, {
        childList: true,
        characterData: true,
        subtree: true,
    });
    for (const count of [12, 13, 11]) {
        social.room.numOfUsers = count;
        render();
        expect(presence()).toBe(`${count} here`);
    }
    announced.push(...observer.takeRecords());
    expect(announced).toEqual([]);
    observer.disconnect();
    social.connection = "lost";
    render();
    expect(spoken.textContent).toBe("Gallery");
    expect(corner().querySelector('[role="status"]').textContent).toBe(
        "You’re offline. Connection lost."
    );
});

test("older code clearing its tab leaves the dock's own panel open", () => {
    render();
    activate("more");
    act(() => panel.setCurrentTab(""));
    expect(openPanels()).toEqual(["more"]);
    act(() => panel.setCurrentTab("users"));
    act(() => panel.setCurrentTab(""));
    expect(openPanels()).toEqual([]);
});

describe("the voice level readout", () => {
    const readout = () => document.querySelector("[data-voice-debug]");
    const visit = (search: string) =>
        window.history.replaceState(null, "", `/gallery${search}`);
    afterEach(() => visit(""));

    test("is absent from an ordinary visit", () => {
        social.voice.voiceService = { name: "voice" };
        for (const search of ["", "?voice=1", "?debug"]) {
            // Mounted afresh: the URL is read once, on mount.
            act(() => root.unmount());
            root = createRoot(container);
            visit(search);
            render();
            expect(readout()).toBeNull();
        }
        // Declared once, at module level: the chunk is only fetched when
        // the stand-in above would render. (The others are the avatar
        // picker, the people panel, and the shell's world info sidebar and
        // site header, plus the two pinnable Start panels.)
        expect(mockLoaders).toHaveLength(7);
    });

    test.each(["?voiceDebug", "?voiceDebug=0.42", "?x=1&voiceDebug=-58"])(
        "is mounted once, with the world's voice service, for %s",
        async (search) => {
            visit(search);
            social.voice.voiceService = { name: "voice" };
            render();
            expect(
                document.querySelectorAll("[data-voice-debug]")
            ).toHaveLength(1);
            expect(readout().getAttribute("data-service")).toBe("voice");
            // It is the readout from utils/voiceChat that gets loaded.
            // Declared after the shell's sidebar, so it is the last loader.
            const loaded = await mockLoaders.at(-1)();
            expect(loaded.default).toBe(
                jest.requireActual("@utils/voiceChat/VoiceLevelDebug").default
            );
        }
    );
});

test("phone panels are mutually exclusive with chat and keep their dock close toggle", () => {
    phoneWidth();
    render();
    activate("emotes");
    expect(
        button("Close animations").closest('[role="toolbar"]')
    ).not.toBeNull();
    expect(container.querySelector(".phone-animation-grid")).not.toBeNull();
    act(() => social.chat.setIsChatOpen(true));
    expect(container.querySelector("#native-emotes")).toBeNull();
    click("Close chat");
    activate("avatar");
    expect(button("Close avatars")).not.toBeNull();
    activate("chat");
    expect(panel.spacePanel).toBe("");
    click("Close chat");
    activate("more");
    expect(button("Close More")).not.toBeNull();
    click("Close More");
    expect(more()).toBeNull();
});
