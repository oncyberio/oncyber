/** @jest-environment jsdom */
import "./menuVisitor.testSetup";
import React, { act } from "react";
import { Simulate } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import ExperienceShell, {
    ExperienceIcon,
    ExperienceShellChat,
} from "./ExperienceShell";

import { menuPlace } from "@features/oncyber-menu/menuPlace";
import { pressDock } from "@features/controller/pagePad";
import * as destination from "@utils/lobbyDestinationBridge";
import { trackExperienceNavigation } from "@utils/experienceNavigation";
import { setFramedWorldLock } from "@features/worlds/worldPointer";
import {
    heardSound,
    resetSoundHint,
    SOUND_STATE_MS,
    SOUND_HINT_STORAGE_KEY,
} from "@features/sound/soundHint";
import { soundStore } from "@features/games/contract/gameAudio";
import GameInputLayer from "@features/games/interface/GameInputLayer";
import { GAME_MIC_KEY } from "@features/games/contract/gameInput";
import {
    finishLobbyReturn,
    pendingLobbyReturn,
} from "@utils/lobbyReturnTransition";

jest.mock("@features/landing-carousel/components/Header", () => ({
    __esModule: true,
    default: ({ onHome }) => (
        <header>
            <button onClick={onHome}>Oncyber home</button>
        </header>
    ),
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const exit = jest.fn();
const render = (props = {}) =>
    act(() =>
        root.render(
            <ExperienceShell title="Example world" onExit={exit} {...props} />
        )
    );
const button = (label: string) =>
    container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const click = (element: Element) =>
    act(() =>
        element.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    );
const makeChat = (
    patch: Partial<ExperienceShellChat["social"]> = {}
): ExperienceShellChat => ({
    open: false,
    onOpenChange: jest.fn(),
    hidden: false,
    inputRef: React.createRef(),
    inputAttributes: { "data-game-chat": "" },
    spaceLabel: "game",
    social: {
        sessionId: "me",
        status: "connected",
        players: [{ id: "ada", name: "Ada", avatar: "/ada.png" }],
        messages: [],
        sendMessage: jest.fn(() => true),
        ...patch,
    },
});

function ChatShell({
    chat,
    actions = [],
}: {
    chat: ExperienceShellChat;
    actions?: React.ComponentProps<typeof ExperienceShell>["actions"];
}) {
    const [open, setOpen] = React.useState(false);
    return (
        <ExperienceShell
            title="World"
            onExit={exit}
            actions={actions}
            chat={{ ...chat, open, onOpenChange: setOpen }}
        />
    );
}

const type = (value: string) =>
    act(() => {
        const input = container.querySelector("input");
        input.value = value;
        Simulate.change(input);
    });
const submit = () =>
    act(() => {
        container
            .querySelector("form")
            .dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true })
            );
    });

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
});

test("guest sign in stays in the corner when the bottom tools step away", () => {
    render({ chat: makeChat() });
    const signIn = container.querySelector("[data-start-account][data-guest]");
    expect(signIn?.textContent).toBe("Sign in");
    expect(signIn.querySelector(".glass")).not.toBeNull();
    expect(signIn.querySelector("svg")).not.toBeNull();
    render({ dockAway: true });
    expect(container.querySelector("[data-start-account]")).toBe(signIn);
    expect(container.querySelector("[data-chat-piece]")).toBeNull();
});

test("exposes only supplied runtime actions and preserves disabled/active state", () => {
    const actOnWorld = jest.fn();
    render({
        actions: [
            {
                id: "voice",
                label: "Mute microphone",
                icon: "mic",
                active: true,
                onClick: actOnWorld,
            },
            { id: "save", label: "Save", disabled: true, onClick: actOnWorld },
        ],
    });
    expect(button("Avatars")).toBeNull();
    expect(button("Mute microphone").getAttribute("aria-pressed")).toBe("true");
    click(button("Mute microphone"));
    expect(button("Save")).toBeNull();
    expect(pressDock("save")).toBe(false);
    expect(actOnWorld).toHaveBeenCalledTimes(1);
    act(() => menuPlace().leave());
    expect(exit).toHaveBeenCalledTimes(1);
});

test("the microphone icon and accessible state agree through connection changes", () => {
    for (const micStatus of ["off", "pending", "live"] as const) {
        render({
            actions: [
                {
                    id: "voice",
                    label: "Microphone",
                    micStatus,
                    active: micStatus === "live",
                    onClick() {},
                },
            ],
        });
        const icon = button("Microphone").querySelector<HTMLElement>(
            ".experience-control-icon"
        );
        expect(icon.getAttribute("aria-hidden")).toBe("true");
        expect(icon.style.maskImage).toContain(
            micStatus === "live" ? "/mic.png" : "/mic-off.png"
        );
        expect(button("Microphone").getAttribute("aria-pressed")).toBe(
            String(micStatus === "live")
        );
    }
});

test("the name and loading status stay accessible before the controls appear", () => {
    render({ status: "Ready to enter" });
    const status = container.querySelector(".experience-state");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("Example world, Ready to enter");
    expect(menuPlace()).toMatchObject({
        title: "Example world",
        line: "Ready to enter",
    });
    expect(container.querySelector(".experience-dock")).toBeNull();
});

test("the menu shows connection changes while the world only shows an offline warning", () => {
    const actions = [{ id: "more", label: "More", onClick: jest.fn() }];
    const line = () => menuPlace().line;
    render({ actions, connection: { state: "connected", count: 1 } });
    expect(line()).toBeUndefined();
    render({ actions, connection: { state: "connected", count: 12 } });
    expect(line()).toBe("12 here");
    render({ actions, connection: { state: "connecting" } });
    expect(line()).toBe("Connecting…");
    expect(container.querySelector(".experience-offline")).toBeNull();
    render({
        actions,
        connection: { state: "offline", reason: "Connection lost." },
    });
    expect(line()).toBe("You’re offline");
    const warning = container.querySelector(".experience-offline");
    expect(warning.querySelector(".presence-reason").textContent).toBe(
        "Connection lost."
    );
    expect(warning.querySelector('[role="status"]').textContent).toBe(
        "You’re offline. Connection lost."
    );
});

test("an offline connection can carry the way back as a button under its reason", () => {
    const rejoin = jest.fn();
    render({
        actions: [{ id: "more", label: "More", onClick: jest.fn() }],
        connection: {
            state: "offline",
            reason: "You were away for a while.",
            action: { label: "Rejoin", onClick: rejoin },
        },
    });
    const title = container.querySelector(".experience-offline");
    const action = title.querySelector<HTMLButtonElement>(
        "button.presence-action"
    );
    expect(action.textContent).toBe("Rejoin");
    expect(action.previousElementSibling.textContent).toBe(
        "You were away for a while."
    );
    click(action);
    expect(rejoin).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();
});

test("a status about the place itself takes the line instead", () => {
    render({
        status: "Ready to enter",
        connection: { state: "connected", count: 3 },
    });
    expect(menuPlace().line).toBe("Ready to enter");
    expect(container.querySelector(".experience-state").textContent).toBe(
        "Example world, Ready to enter"
    );
    render({ connection: {} });
    expect(menuPlace().line).toBeUndefined();
    expect(container.querySelector(".experience-state").textContent).toBe(
        "Example world"
    );
});

test("the title carries the connection machine's state for tests to wait on", () => {
    render({ connectionState: "connecting" });
    const title = container.querySelector(".experience-state");
    expect(title.getAttribute("data-machine")).toBe("space-connection");
    expect(title.getAttribute("data-state")).toBe("connecting");
    render({});
    expect(title.hasAttribute("data-machine")).toBe(false);
    expect(title.hasAttribute("data-state")).toBe(false);
});

test("games mount the lobby globe, conversation picker and composer in one measured surface", () => {
    const chat = makeChat();
    act(() => root.render(<ChatShell chat={chat} />));
    const surface = container.querySelector('[data-game-overlay="chat"]');
    const composer = surface.querySelector(
        surface.getAttribute("data-game-overlay-box")
    );
    expect(composer).toBe(
        container.querySelector(".lobby-chat .chat-composer")
    );
    const toggle = container.querySelector<HTMLButtonElement>(
        '[data-chat-piece] [data-dock-action="chat"]'
    );
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(surface.getAttribute("data-game-overlay-box")).toBe(
        ".chat-composer"
    );
    const bar = container.querySelector(".lobby-chat .chat-composer");
    const globe = button("Current conversation: Global. Choose conversation");
    expect(globe.querySelector(".chat-input-glyph svg")).not.toBeNull();
    expect(
        bar.querySelector("input[data-game-chat]").getAttribute("placeholder")
    ).toBe("Message everyone…");
    expect(bar.querySelector("kbd").textContent).toBe("Tab");
    expect(button("Show chat history")).toBeNull();
    click(globe);
    click(button("Message Ada"));
    type("just Ada");
    submit();
    expect(chat.social.sendMessage).toHaveBeenCalledWith("just Ada", "ada");
    click(button("Back to Global chat"));
    type("everyone");
    submit();
    expect(chat.social.sendMessage).toHaveBeenLastCalledWith("everyone");
});

test("sending requires a nonempty enabled composer and keeps failed drafts", () => {
    const chat = makeChat();
    render({ chat });
    type("  ");
    submit();
    expect(chat.social.sendMessage).not.toHaveBeenCalled();
    type("hello");
    render({ chat: { ...chat, disabledReason: "Disabled" } });
    submit();
    expect(chat.social.sendMessage).not.toHaveBeenCalled();
    expect(chat.inputRef.current.value).toBe("hello");
    render({ chat });
    submit();
    expect(chat.social.sendMessage).toHaveBeenCalledWith("hello");
    expect(chat.inputRef.current.value).toBe("");
});

test("Escape gives the game focus without passing it the key", () => {
    const runtimeKey = jest.fn();
    const chat = makeChat();
    const frame = document.createElement("iframe");
    container.after(frame);
    window.addEventListener("keydown", runtimeKey);
    try {
        render({
            chat: { ...chat, open: true, returnFocusRef: { current: frame } },
        });
        act(() => {
            chat.inputRef.current.dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
            );
        });
        expect(chat.onOpenChange).toHaveBeenCalledWith(false);
        expect(runtimeKey).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(frame);
    } finally {
        window.removeEventListener("keydown", runtimeKey);
        frame.remove();
    }
});

test("closed chat shows public lines as text and only marks private ones unread", () => {
    const line = {
        id: "one",
        sessionId: "ada",
        sentAt: 100,
        name: "<img onerror=alert(1)>",
        text: "<script>alert(1)</script>",
    };
    const chat = makeChat({
        messages: [
            line,
            { ...line, id: "two", text: "private", recipientId: "me" },
        ],
    });
    render({ chat });
    expect(container.querySelector("script")).toBeNull();
    const log = container.querySelector('[role="log"]');
    expect(log.textContent).toContain("<script>alert(1)</script>");
    expect(log.textContent).not.toContain("private");
    expect(container.textContent).toContain("Unread messages");
    click(button("Current conversation: Global. Choose conversation"));
    click(button("Message Ada"));
    render({ chat: { ...chat, open: true } });
    expect(container.textContent).not.toContain("Unread messages");
});

test("native and embedded action names use shared masks without changing button behavior", () => {
    const activate = jest.fn();
    const icons = [
        "mic",
        "mic-off",
        "user",
        "smile",
        "users",
        "grid",
        "dashboard",
        "lock",
        "refresh-cw",
        "info",
    ];
    render({
        actions: icons.map((icon) => ({
            id: icon,
            label: icon,
            expanded: true,
            icon,
            onClick: activate,
            disabled: icon === "lock",
        })),
    });
    for (const icon of icons) {
        const action = button(icon);
        const artwork = action.querySelector<HTMLElement>(
            ".experience-control-icon"
        );
        expect(artwork.style.width).toBe("22px");
        expect(action.querySelector("img")).toBeNull();
        click(action);
    }
    expect(activate).toHaveBeenCalledTimes(9);
    expect(button("lock").disabled).toBe(true);
    expect(
        button("info").querySelector<HTMLElement>("span").style.maskImage
    ).toContain("/icons/generated-v2/info.png");
});

test("utility glyphs retain their established SVG source and explicit sizing", () => {
    act(() =>
        root.render(
            <>
                <ExperienceIcon name="send" size={16} />
                <ExperienceIcon name="x" />
                <ExperienceIcon name="info" />
            </>
        )
    );
    const send = container.querySelector<HTMLImageElement>(
        'img[src="/icons/send.svg"]'
    );
    expect(send.width).toBe(16);
    expect(
        container.querySelector<HTMLImageElement>('img[src="/icons/x.svg"]')
            .width
    ).toBe(18);
    expect(
        container.querySelector<HTMLElement>(".experience-control-icon").style
            .width
    ).toBe("22px");
});

test("first sound and M share one prompt over the world, pausing other hints", () => {
    jest.useFakeTimers();
    const place = "/games/guest-game";
    const actions = [
        { id: "voice", label: "Microphone", onClick: jest.fn() },
        { id: "sound", label: "Turn sound off", onClick: jest.fn() },
    ];
    const hint = () => container.querySelector("[data-sound-hint]");
    const pointer = () =>
        container.querySelector('[data-game-overlay="pointer-hint"]');
    try {
        resetSoundHint();
        soundStore().set({ muted: false });
        setFramedWorldLock(true);
        render({ actions });
        expect(pointer()).not.toBeNull();
        act(() => heardSound(place));
        const speaker = container.querySelector("[data-experience-chrome]");
        expect(button("Turn sound off")).toBeNull();
        expect(hint()?.parentElement).toBe(speaker);
        expect(hint()?.classList.contains("experience-tooltip")).toBe(true);
        expect(hint()?.firstElementChild?.tagName).toBe("KBD");
        expect(hint()?.firstElementChild?.textContent).toBe("M");
        expect(hint()?.lastElementChild?.textContent).toBe("Mute Sound");
        expect(pointer()).toBeNull();
        expect(speaker.querySelectorAll(".experience-tooltip")).toHaveLength(1);
        render({ actions, checkoutOpen: true });
        expect(hint()).toBeNull();
        render({ actions });
        act(() => {
            window.dispatchEvent(
                new KeyboardEvent("keydown", { code: "KeyM" })
            );
        });
        expect(hint()?.lastElementChild?.textContent).toBe("Sound off");
        expect(hint()?.querySelector("kbd")?.getAttribute("aria-hidden")).toBe(
            "true"
        );
        expect(hint()?.parentElement).toBe(speaker);
        act(() => jest.advanceTimersByTime(SOUND_STATE_MS));
        expect(hint()).toBeNull();
        expect(speaker.querySelector(".experience-tooltip")).toBeNull();
        expect(soundStore().get().muted).toBe(true);
        expect(pointer()).not.toBeNull();
        act(() => heardSound(place));
        expect(hint()).toBeNull();
    } finally {
        act(() => setFramedWorldLock(false));
        resetSoundHint();
        soundStore().set({ muted: false });
        localStorage.removeItem(SOUND_HINT_STORAGE_KEY);
        jest.useRealTimers();
    }
});

test("a framed gallery without a speaker puts its shortcut on the world only while it is visible", () => {
    const actions = [{ id: "more", label: "More", onClick: jest.fn() }];
    const framedSound = { kind: "hint" };
    render({ actions, framedSound });
    expect(
        container.querySelector("[data-experience-chrome] > [data-sound-hint]")
    ).not.toBeNull();
    render({ actions, framedSound, dockAway: true });
    expect(container.querySelector("[data-sound-hint]")).toBeNull();
    render({ framedSound });
    expect(container.querySelector("[data-sound-hint]")).toBeNull();
});

test("checkout keeps the navbar in view until the sheet closes even if the frame still holds the pointer", async () => {
    try {
        setFramedWorldLock(true);
        // Wait for the lazy account header on a cold mount.
        await act(async () => {
            render();
        });
        const header = container.querySelector("header");
        const hint = () =>
            container.querySelector('[data-game-overlay="pointer-hint"]');
        expect(getComputedStyle(header).visibility).toBe("hidden");
        expect(hint()).not.toBeNull();
        render({ checkoutOpen: true });
        expect(container.querySelector("header")).toBe(header);
        expect(getComputedStyle(header).visibility).toBe("visible");
        expect(hint()).toBeNull();
        render({ checkoutOpen: false });
        expect(getComputedStyle(header).visibility).toBe("hidden");
    } finally {
        act(() => setFramedWorldLock(false));
    }
});

test("the menu returns to the retained lobby when a world was opened there", async () => {
    const push = jest.fn().mockResolvedValue(true);
    const stop = trackExperienceNavigation({
        push,
        replace: jest.fn(),
        events: { on: jest.fn(), off: jest.fn() },
    });
    const lobby = jest
        .spyOn(destination, "isLobbyDestination")
        .mockReturnValue(true);
    try {
        render();
        act(() => menuPlace().leave());
        await act(async () => {
            await Promise.resolve();
        });
        expect(push).toHaveBeenCalledWith("/?lobby=1");
        expect(exit).not.toHaveBeenCalled();
    } finally {
        lobby.mockRestore();
        stop();
        const pending = pendingLobbyReturn();
        if (pending) finishLobbyReturn(pending);
    }
});

test("says a failed dock action above the dock, with Retry only when given", () => {
    const actions = [{ id: "voice", label: "Request to speak", onClick() {} }];
    render({ actions });
    expect(container.querySelector(".experience-notice")).toBeNull();

    render({ actions, notice: { message: "No moderator is here." } });
    const alert = container.querySelector('.experience-notice [role="alert"]');
    expect(alert.textContent).toBe("No moderator is here.");
    expect(alert.querySelector("button")).toBeNull();

    const retry = jest.fn();
    render({ actions, notice: { message: "Couldn't share.", onRetry: retry } });
    click(container.querySelector(".experience-notice button"));
    expect(retry).toHaveBeenCalledTimes(1);
});

test("on a phone the chat folds into a dock button beside the mic", () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = jest.fn().mockReturnValue({
        matches: true,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
    });
    try {
        const chat = makeChat({
            messages: [
                {
                    id: "one",
                    sessionId: "ada",
                    sentAt: 100,
                    name: "A visitor",
                    text: "Hello",
                },
            ],
        });
        const sound = { id: "sound", label: "Sound", onClick: jest.fn() };
        const voice = { id: "voice", label: "Microphone", onClick: jest.fn() };
        act(() =>
            root.render(<ChatShell chat={chat} actions={[voice, sound]} />)
        );
        const shell = container.querySelector("[data-experience-chrome]");
        const surface = shell.querySelector("[data-chat-piece]");
        expect(surface.hasAttribute("data-open")).toBe(false);
        const ids = [...surface.querySelectorAll("[data-dock-action]")].map(
            (item) => item.getAttribute("data-dock-action")
        );
        expect(ids).toEqual(["chat", "voice"]);
        expect(menuPlace().tools).toContain(sound);
        // Closed, the last lines still show above the dock.
        expect(container.querySelector('[role="log"]').textContent).toContain(
            "Hello"
        );
        click(button("Open chat, 2 here"));
        expect(surface.hasAttribute("data-open")).toBe(true);
        expect(shell.hasAttribute("data-chat-open")).toBe(true);
        expect(document.activeElement).toBe(container.querySelector("input"));
        expect(button("Sound")).toBeNull();
        expect(button("Microphone").disabled).toBe(false);
        click(button("Microphone"));
        expect(voice.onClick).toHaveBeenCalledTimes(1);
        expect(chat.social.sendMessage).not.toHaveBeenCalled();
        // Escape in the composer folds it away again.
        act(() =>
            container.querySelector("input").dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "Escape",
                    bubbles: true,
                })
            )
        );
        expect(surface.hasAttribute("data-open")).toBe(false);
        expect(shell.hasAttribute("data-chat-open")).toBe(false);
    } finally {
        window.matchMedia = matchMedia;
    }
});

test("game input yields Ctrl+M to the mic exactly once and keeps M for sound", async () => {
    const sound = soundStore(),
        toggle = jest.fn(),
        muteOnly = jest.fn();
    const frame = React.createRef<HTMLIFrameElement>();
    const voice = {
        id: "voice",
        label: "Mute microphone",
        active: true,
        shortcut: GAME_MIC_KEY,
        onClick: toggle,
    };
    const show = (room: boolean, disabled = false) =>
        act(() =>
            root.render(
                <>
                    <ExperienceShell
                        title="Park"
                        onExit={exit}
                        soundKey={false}
                        actions={room ? [{ ...voice, disabled }] : []}
                    />
                    <GameInputLayer
                        game="park"
                        send={jest.fn()}
                        frame={frame}
                        fromGame={() => true}
                        muteMicrophone={room ? muteOnly : undefined}
                    />
                </>
            )
        );
    const press = (
        init: KeyboardEventInit,
        target: EventTarget = document.body
    ) => {
        const event = new KeyboardEvent("keydown", {
            code: "KeyM",
            bubbles: true,
            cancelable: true,
            ...init,
        });
        act(() => {
            target.dispatchEvent(event);
        });
        return event.defaultPrevented;
    };
    sound.set({ muted: false });
    show(true);
    await act(async () => {});
    const chord = { ctrlKey: true };
    expect(press(chord)).toBe(true);
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(muteOnly).not.toHaveBeenCalled();
    expect(sound.get().muted).toBe(false);
    expect(press({})).toBe(true);
    expect(sound.get().muted).toBe(true);
    const input = document.createElement("input");
    container.append(input);
    expect(press(chord, input)).toBe(false);
    press({ ...chord, repeat: true });
    press({ ...chord, altKey: true });
    press({ ...chord, shiftKey: true });
    press({ ...chord, metaKey: true });
    show(true, true);
    press(chord);
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(sound.get().muted).toBe(true);
    show(false);
    expect(press(chord)).toBe(true);
    expect(sound.get().muted).toBe(false);
    expect(toggle).toHaveBeenCalledTimes(1);
    act(() => resetSoundHint());
});

test("an open party in the parent folds the room chat and preserves its draft", async () => {
    const chat = makeChat();
    act(() => root.render(<ChatShell chat={chat} />));
    const toggle = container.querySelector<HTMLButtonElement>(
        '[data-chat-piece] [data-dock-action="chat"]'
    );
    click(toggle);
    type("Room draft");
    try {
        await act(async () => {
            document.documentElement.setAttribute("data-party-chat-open", "");
        });
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
    } finally {
        document.documentElement.removeAttribute("data-party-chat-open");
    }
    click(toggle);
    expect(container.querySelector("input").value).toBe("Room draft");
    expect(chat.social.sendMessage).not.toHaveBeenCalled();
});
