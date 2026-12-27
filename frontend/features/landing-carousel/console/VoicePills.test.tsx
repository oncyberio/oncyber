/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Room } from "colyseus.js";
import { PartyVoice } from "@features/party/partyVoice";
import { AUDIO_LOW_BAR } from "@utils/voiceChat/levels";
import { faceOf } from "./AvatarLooks";
import { person } from "./party.fixture";
import AvatarStage from "./AvatarStage";
import { pillPlaces } from "./VoicePills";
import { partyStage } from "./partyStage";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
    UPDATE_USER_DATA: "UPDATE_USER_DATA",
}));
jest.mock("./AvatarRenderer", () => ({ createAvatarRenderer: jest.fn() }));
jest.mock("./PartyRenderer", () => ({ createPartyRenderer: jest.fn() }));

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
const tick = (n = 1) =>
    act(() => {
        jest.advanceTimersByTime(90 * n);
    });
const draw = async (
    members = [friend, me],
    props: Partial<React.ComponentProps<typeof AvatarStage>> = {}
) =>
    act(async () => {
        root.render(
            <AvatarStage
                party={members}
                portrait="/me.png"
                editing={false}
                onEditingChange={jest.fn()}
                {...props}
            />
        );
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

test("shows the right portraits and waves for both sides of a private call", async () => {
    await draw();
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

test("every speaker, even the last, has one meter over their own figure", async () => {
    const guest = person("b");
    const rest = ["c", "d", "e"].map((id) => person(id));
    const members = [
        friend,
        person("away", { away: true }),
        guest,
        ...rest,
        me,
    ];
    await draw(members, { localPlayers: [{ controller: 1, name: "Guest 2" }] });
    expect(node.querySelectorAll("[data-voice-id]")).toHaveLength(6);
    expect(pill("me").closest("[data-console-figure]")).toBeTruthy();
    expect(pill("away")).toBeNull();
    expect(
        node.querySelector('[data-console-person="local-1"] [data-voice-id]')
    ).toBeNull();
    for (const member of [friend, guest, ...rest]) {
        const owner = pill(member.id).closest("[data-console-person]");
        expect(owner.getAttribute("data-console-person")).toBe(
            "online-" + member.id
        );
        expect(owner.querySelectorAll(".tag")).toHaveLength(1);
    }

    mockLevels.mockReturnValue([
        ["away", 0.8],
        ["stranger", 0.72],
    ]);
    tick();
    expect(node.querySelector("[data-speaking]")).toBeNull();
    mockLevels.mockReturnValue([["e", 0.63]]);
    tick();
    expect(lit("e")).toBe(true);
    await draw([me, rest[2], friend]);
    tick();
    expect(lit("e")).toBe(true);
    expect(lit("a")).toBe(false);
    await draw([guest, me]);
    expect(pill("b").querySelector("img").getAttribute("src")).toBe(
        faceOf(guest)
    );
});

test("the wardrobe and departure keep their own labels clear", async () => {
    await draw();
    expect(pill("me")).toBeTruthy();
    await draw(undefined, { editing: true });
    expect(node.querySelector("[data-voice-id]")).toBeNull();
    await draw(undefined, { turning: true });
    expect(node.querySelector("[data-voice-id]")).toBeNull();
    await draw([
        { ...me, ready: true },
        { ...friend, playing: true },
    ]);
    expect(pill("me").querySelector("svg")).toBeTruthy();
    expect(pill("a").querySelector("svg")).toBeTruthy();
    expect(
        pill("me").closest("[data-console-figure]").querySelector(".ready")
    ).toBeNull();
});

test("a membership change clears stale levels and closing the call stops sampling", async () => {
    mockLevels.mockReturnValue([["a", 0.85]]);
    await draw();
    expect(lit("a")).toBe(true);
    mockLevels.mockReturnValue([]);
    await draw([me, person("b")]);
    expect(pill("a")).toBeNull();
    expect(lit("b")).toBe(false);
    act(() => call.close());
    expect(node.querySelector("[data-voice-id]")).toBeNull();
    mockLevels.mockClear();
    tick(6);
    expect(mockLevels).not.toHaveBeenCalled();
});

test("one sampler for the entire party skips hidden frames", async () => {
    const hidden = jest.spyOn(document, "hidden", "get");
    try {
        await draw([friend, person("b"), person("c"), me]);
        mockLevels.mockClear();
        hidden.mockReturnValue(true);
        tick(4);
        expect(mockLevels).not.toHaveBeenCalled();
        hidden.mockReturnValue(false);
        tick();
        expect(mockLevels).toHaveBeenCalledTimes(1);
    } finally {
        hidden.mockRestore();
    }
});

test.each([
    [1440, 900],
    [1280, 720],
    [390, 844],
    [320, 568],
    [844, 390],
])("pills sit over separate heads at %d × %d", (width, height) => {
    for (let count = 2; count <= 8; count++) {
        const { people } = partyStage({
            width,
            height,
            people: count,
            marker: count < 8,
        });
        const tags = pillPlaces(people, { width, height }).map(
            ({ room, lift }, i) => ({
                left: people[i].x - room / 2,
                right: people[i].x + room / 2,
                bottom: people[i].hit.top - 6 - lift,
            })
        );
        tags.forEach((tag, i) => {
            expect(tag.left).toBeGreaterThan(0);
            expect(tag.right).toBeLessThan(width);
            expect(tag.bottom).toBeLessThan(people[i].hit.top);
            for (const other of tags.slice(i + 1)) {
                expect(
                    other.right < tag.left ||
                        Math.abs(tag.bottom - other.bottom) >= 30
                ).toBe(true);
            }
        });
    }
});
