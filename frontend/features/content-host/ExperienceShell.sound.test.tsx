/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ExperienceShell, {
    type ExperienceShellAction,
    type ExperienceShellProps,
} from "./ExperienceShell";
import { soundStore } from "@features/games/contract/gameAudio";
import {
    heardSound,
    resetSoundHint,
    SOUND_HINT_MS,
    SOUND_STATE_MS,
} from "@features/sound/soundHint";
import { MUTE_SOUND_KEY } from "@features/sound/soundKey";

// Rayan, 2026-12-19: "the M sound off / on should be the tooltip when you
// hover over the mic icon that gets open not a separate thing". The label
// about sound is the sound button's own tooltip, opened by itself.

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

/** The sound button as a game's page has it: its words follow the setting. */
function Page({
    sound = true,
    ...props
}: Partial<ExperienceShellProps> & { sound?: boolean }) {
    const [muted, setMuted] = React.useState(soundStore().get().muted);
    React.useEffect(
        () => soundStore().subscribe((setting) => setMuted(setting.muted)),
        []
    );
    const actions: ExperienceShellAction[] = [
        {
            id: "voice",
            label: "Enable microphone",
            icon: "mic-off",
            shortcut: "KeyM",
            onClick() {},
        },
        ...(sound
            ? [
                  {
                      id: "sound",
                      label: muted ? "Turn sound on" : "Turn sound off",
                      icon: muted ? "volume-x" : "volume-2",
                      active: !muted,
                      reservedKey: MUTE_SOUND_KEY,
                      onClick: () => soundStore().set({ muted: !muted }),
                  },
              ]
            : []),
        { id: "more", label: "More", icon: "dashboard", onClick() {} },
    ];
    return (
        <ExperienceShell
            title="Example world"
            onExit={() => {}}
            showHeader={false}
            actions={actions}
            {...props}
        />
    );
}

const render = (props: React.ComponentProps<typeof Page> = {}) =>
    act(() => root.render(<Page {...props} />));
const item = (id: string) =>
    container.querySelector<HTMLElement>(`[data-experience-action="${id}"]`);
const label = (id: string) => item(id).querySelector(".experience-tooltip");
/** The round key disc in a button's label, and the words beside it. */
const disc = (id: string) => label(id).querySelector(".experience-tooltip-key");
const words = (id: string) =>
    [...label(id).childNodes]
        .filter((node) => node !== disc(id))
        .map((node) => node.textContent)
        .join("");
const status = () => container.querySelector(".experience-sound-status");
/** The small label over the world (features/sound/SoundHint.tsx). */
const separate = () =>
    container.querySelector('[role="status"][data-sound-hint]');
const pressM = (init: KeyboardEventInit = {}) =>
    act(() => {
        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                code: "KeyM",
                bubbles: true,
                cancelable: true,
                ...init,
            })
        );
    });
const pass = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    localStorage.clear();
    soundStore().set({ muted: false });
    resetSoundHint();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.useRealTimers();
});

// Rayan, 2026-12-20: "add M inside a round circle (like we did before it
// was cool)". The key is a disc in the label, not "· M" after the words.
test("the sound button's label shows M in a round key disc, the microphone's keeps Ctrl", () => {
    render();
    expect(disc("sound").textContent).toBe("M");
    expect(words("sound")).toBe("Turn sound off");
    // The disc comes first, as on the label it replaces.
    expect(label("sound").firstChild).toBe(disc("sound"));
    expect(
        item("sound").querySelector("button").getAttribute("aria-keyshortcuts")
    ).toBe("M");
    expect(disc("voice")).toBeNull();
    expect(words("voice")).toBe("Enable microphone · Ctrl+M");
    expect(
        item("voice").querySelector("button").getAttribute("aria-keyshortcuts")
    ).toBe("Control+M");
    // Nothing is open by itself, and nothing else is on screen about sound.
    expect(container.querySelector("[data-sound-hint]")).toBeNull();
    expect(container.querySelector('[data-game-overlay="sound-hint"]')).toBe(
        null
    );
    expect(status().textContent).toBe("");
});

test("M opens the sound button's own label to say what it did, and nothing else", () => {
    render();
    pressM();
    expect(soundStore().get().muted).toBe(true);
    expect(item("sound").getAttribute("data-sound-hint")).toBe("state");
    expect(disc("sound").textContent).toBe("M");
    expect(words("sound")).toBe("Sound off");
    // One thing on screen: the button's label. No second label over it.
    expect(container.querySelectorAll("[data-sound-hint]")).toHaveLength(1);
    expect(separate()).toBeNull();
    expect(item("voice").hasAttribute("data-sound-hint")).toBe(false);
    expect(words("voice")).toBe("Enable microphone · Ctrl+M");
    // Said for a visitor who does not see it.
    expect(status().getAttribute("role")).toBe("status");
    expect(status().textContent).toBe("Sound off");
    // A game is told of it like anything else that floats over its frame.
    expect(label("sound").getAttribute("data-game-overlay")).toBe("sound-hint");
    expect(label("sound").getAttribute("data-game-overlay-edge")).toBe(
        "bottom"
    );

    // Again before it closes: the same label says the new state.
    pressM();
    expect(words("sound")).toBe("Sound on");
    expect(status().textContent).toBe("Sound on");

    // It closes by itself, back to what a hover reads.
    pass(SOUND_STATE_MS - 1);
    expect(item("sound").getAttribute("data-sound-hint")).toBe("state");
    pass(1);
    expect(item("sound").hasAttribute("data-sound-hint")).toBe(false);
    expect(words("sound")).toBe("Turn sound off");
    expect(label("sound").hasAttribute("data-game-overlay")).toBe(false);
    expect(label("sound").hasAttribute("data-game-overlay-edge")).toBe(false);
    expect(status().textContent).toBe("");
});

test("the first time the place is heard, the button's own label opens for a while", () => {
    render();
    act(() => heardSound("/games/example"));
    expect(item("sound").getAttribute("data-sound-hint")).toBe("hint");
    // What a hover reads: the key and the button's words.
    expect(disc("sound").textContent).toBe("M");
    expect(words("sound")).toBe("Turn sound off");
    expect(separate()).toBeNull();
    expect(status().textContent).toBe("Press M to turn the sound off.");
    pass(SOUND_HINT_MS);
    expect(container.querySelector("[data-sound-hint]")).toBeNull();
    // Once per place.
    act(() => heardSound("/games/example"));
    expect(container.querySelector("[data-sound-hint]")).toBeNull();
});

test("a page that takes M itself still gets the label on its button", () => {
    // A game's page: M comes through its own key handling.
    render({ soundKey: false });
    pressM();
    expect(soundStore().get().muted).toBe(false);
    expect(container.querySelector("[data-sound-hint]")).toBeNull();
    act(() => heardSound("/games/example"));
    expect(item("sound").getAttribute("data-sound-hint")).toBe("hint");
});

test("no label opens while the dock is out of the way, and it is still said", () => {
    render({ dockAway: true });
    pressM();
    expect(soundStore().get().muted).toBe(true);
    expect(container.querySelector("[data-sound-hint]")).toBeNull();
    expect(container.querySelector('[data-game-overlay="sound-hint"]')).toBe(
        null
    );
    expect(separate()).toBeNull();
    expect(status().textContent).toBe("Sound off");
});

test("a dock with no sound button keeps the small label above it", () => {
    render({ sound: false });
    expect(status()).toBeNull();
    pressM();
    expect(separate().textContent).toContain("Sound off");
    expect(separate().getAttribute("data-sound-hint")).toBe("state");
    // No dock button borrows it.
    expect(
        container.querySelector(".experience-dock-item[data-sound-hint]")
    ).toBeNull();
    pass(SOUND_STATE_MS);
    expect(separate()).toBeNull();
    pressM();
    pass(SOUND_STATE_MS);
    act(() => heardSound("/spaces/example"));
    expect(separate().textContent).toContain("Mute Sound");
});
