/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Room } from "colyseus.js";
import { PartyVoice } from "@features/party/partyVoice";
import { AUDIO_LOW_BAR } from "@utils/voiceChat/levels";
import { faceOf } from "./AvatarLooks";
import { person } from "./party.fixture";
import { VoicePills } from "./VoicePills";

const mockLevels = jest.fn<[string, number][], []>();
const mockToggle = jest.fn();
jest.mock("@features/frame/roomVoice", () => ({
    RoomVoice: class {
        state = "off";
        levels = { levels: mockLevels };
        listen = async () => {};
        toggle = mockToggle;
        close = jest.fn();
    },
}));

const me = person("me", { name: "Rayan" });
const friend = person("a", {
    name: "Cleo",
    avatar: "https://example.com/cleo.png",
});
let node: HTMLElement;
let root: ReturnType<typeof createRoot>;
let call: PartyVoice;
const pill = (id: string) =>
    node.querySelector<HTMLElement>(`[data-voice-id="${id}"]`);
const lit = (id: string) => pill(id).hasAttribute("data-speaking");
const samples = (id: string) =>
    Array.from(pill(id).querySelectorAll("i"), (bar) =>
        Number(bar.style.getPropertyValue("--level"))
    );
const tick = (n = 1) => jest.advanceTimersByTime(90 * n);
const draw = (members = [friend, me]) =>
    act(() => {
        root.render(<VoicePills members={members} portrait="/me.png" />);
    });
beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    mockLevels.mockReset().mockReturnValue([]);
    mockToggle.mockClear();
    node = document.createElement("div");
    document.body.append(node);
    root = createRoot(node);
    await act(async () => {
        call = new PartyVoice({ sessionId: "me" } as Room, "friday");
    });
});
afterEach(() => {
    act(() => {
        root.unmount();
        call.close();
    });
    node.remove();
    jest.useRealTimers();
});

test("shows the right portraits and waves for both sides of a private call", () => {
    draw();
    expect(pill("me").textContent).toContain("Rayan");
    expect(pill("me").querySelector("img").getAttribute("src")).toBe("/me.png");
    expect(pill("a").querySelector("img").src).toBe(friend.avatar);
    expect(lit("me")).toBe(false);
    mockLevels.mockReturnValue([
        ["me", AUDIO_LOW_BAR - 0.01],
        ["a", 0.61],
    ]);
    tick();
    expect(lit("a")).toBe(true);
    expect(lit("me")).toBe(false);
    const [quiet, , first] = samples("a");
    expect(first).toBeGreaterThan(quiet);
    mockLevels.mockReturnValue([
        ["me", 0.76],
        ["a", 0.72],
    ]);
    tick();
    expect(lit("me")).toBe(true);
    expect(samples("a")[1]).toBe(first);
    expect(samples("a")[2]).toBeGreaterThan(first);
    expect(mockToggle).not.toHaveBeenCalled();
    mockLevels.mockReturnValue([]);
    tick(3);
    expect(lit("a")).toBe(false);
    expect(lit("me")).toBe(false);
});

test("keeps join order, ignores away members, and meters only this party's overflow", () => {
    const guest = person("b");
    const rest = ["c", "d", "e"].map((id) => person(id));
    draw([friend, person("away", { away: true }), guest, ...rest, me]);
    const ids = () =>
        Array.from(node.querySelectorAll("[data-voice-id]"), (item) =>
            item.getAttribute("data-voice-id")
        );
    expect(ids()).toEqual(["me", "a", "b", "c"]);
    expect(pill("b").querySelector("img").getAttribute("src")).toBe(
        faceOf(guest)
    );
    const more = node.querySelector("li:last-child");
    expect(more.textContent).toBe("+2");
    mockLevels.mockReturnValue([
        ["away", 0.8],
        ["stranger", 0.72],
    ]);
    tick();
    expect(node.querySelector("[data-speaking]")).toBeNull();
    mockLevels.mockReturnValue([["e", 0.63]]);
    tick();
    expect(more.hasAttribute("data-speaking")).toBe(true);
    expect(more.textContent).toBe(rest[2].name);
    mockLevels.mockReturnValue([]);
    tick(6);
    expect(more.textContent).toBe("+2");
    expect(ids()).toEqual(["me", "a", "b", "c"]);
});

test("a membership change clears stale levels and closing the call stops sampling", () => {
    mockLevels.mockReturnValue([["a", 0.85]]);
    draw();
    expect(lit("a")).toBe(true);
    mockLevels.mockReturnValue([]);
    draw([me, friend, person("b")]);
    expect(lit("a")).toBe(false);
    act(() => call.close());
    expect(node.querySelector("[data-voice-pills]")).toBeNull();
    mockLevels.mockClear();
    tick(6);
    expect(mockLevels).not.toHaveBeenCalled();
});

test("a phone keeps the visitor and first friend visible and skips hidden samples", () => {
    const original = window.matchMedia;
    const hidden = jest.spyOn(document, "hidden", "get");
    try {
        window.matchMedia = () =>
            ({
                matches: true,
                addEventListener: jest.fn(),
                removeEventListener: jest.fn(),
            } as unknown as MediaQueryList);
        draw([friend, person("b"), person("c"), me]);
        expect(pill("me")).toBeTruthy();
        expect(pill("a")).toBeTruthy();
        expect(pill("b")).toBeNull();
        expect(node.querySelector("li:last-child").textContent).toBe("+2");
        mockLevels.mockClear();
        hidden.mockReturnValue(true);
        tick(4);
        expect(mockLevels).not.toHaveBeenCalled();
        hidden.mockReturnValue(false);
        tick();
        expect(mockLevels).toHaveBeenCalledTimes(1);
    } finally {
        hidden.mockRestore();
        window.matchMedia = original;
    }
});
