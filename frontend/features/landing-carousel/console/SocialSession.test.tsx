/** @jest-environment jsdom */
import React, { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { PartyLine } from "@features/party/partyLine";
import SocialSession from "./SocialSession";
import { partyLine, partyOf, person } from "./party.fixture";

const mockSocial: Record<string, any> = {};
const quiet = () => ({
    status: "connected",
    sessionId: "guest",
    players: [],
    messages: [],
    groupMessages: [],
    groups: [],
    setLobbyPresence: jest.fn(),
    updateAvatar: jest.fn(),
});
let mockLine: PartyLine | null;
jest.mock("@features/party/partyLine", () => ({
    usePartyLine: () => mockLine,
}));
jest.mock("@features/lobby/useLobbySocial", () => ({
    __esModule: true,
    default: () => mockSocial,
}));
jest.mock("@features/lobby/profilePhoto", () => ({
    useProfilePhoto: () => "",
}));
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ isAnonymous: true }),
}));
jest.mock("@features/lobby/useGroupPreview", () => ({
    useGroupPreview: jest.fn(),
}));
const mockHomeChat = jest.fn((_props: any) => <i>Chat</i>);
jest.mock("./HomeChat", () => ({
    __esModule: true,
    default: (props: any) => mockHomeChat(props),
}));
jest.mock("./PartySidebar", () => ({ person, chat, notice, unread }) => (
    <section data-person={person} data-messages={unread["direct:peer"]}>
        party
        <button data-chat="" onClick={() => chat("direct:peer")} />
        {notice}
    </section>
));

type Props = ComponentProps<typeof SocialSession>;
let root: Root;
let container: HTMLDivElement;
const props = {
    close: jest.fn(),
    closeChat: jest.fn(),
    openSocial: jest.fn(),
    onUnread: jest.fn(),
    onJoined: jest.fn(),
    onInvitable: jest.fn(),
};
const render = (patch: Partial<Props> = {}) =>
    act(() => root.render(<SocialSession {...props} {...patch} />));
const waiting = (messages: number, trips = 0, chat = true) =>
    expect(props.onUnread).toHaveBeenLastCalledWith({ chat, messages, trips });
const cards = () =>
    Array.from(
        container.querySelectorAll("[data-party-card] p"),
        (el) => el.textContent
    );
beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockSocial)) delete mockSocial[key];
    Object.assign(mockSocial, quiet());
    mockLine = null;
    container = document.createElement("div");
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    jest.useRealTimers();
});

it("keeps the open Party sidebar mounted as the lobby assigns a session", () => {
    Object.assign(mockSocial, { sessionId: "", status: "connecting" });
    render({ mode: "party" });
    const sidebar = container.querySelector("section");
    expect(sidebar).toBeTruthy();
    Object.assign(mockSocial, { sessionId: "guest", status: "connected" });
    render({ mode: "party" });
    expect(container.querySelector("section")).toBe(sidebar);
});

it("keeps one chat beside the open Party page, however often it draws", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const chatDock = document.createElement("div");
    for (const status of ["connecting", "connected", "offline"]) {
        mockSocial.status = status;
        render({ mode: "party", chatDock });
    }
    expect(container.querySelectorAll("i")).toHaveLength(1);
    expect(container.querySelectorAll("section")).toHaveLength(1);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
});

it("passes the same session into the room, keeps a joined party, and preserves unread direct messages when reading another chat", () => {
    const lobby = jest.fn(() => <div>Lobby</div>);
    render();
    expect(mockSocial.setLobbyPresence).toHaveBeenCalledWith(true);
    expect(mockSocial.updateAvatar).toHaveBeenCalledWith(
        expect.objectContaining({
            vrmUrl: expect.stringContaining("orange"),
        })
    );
    expect(props.onJoined).not.toHaveBeenCalled();
    const sentAt = Date.now() + 100;
    const everyone = { sessionId: "peer", sentAt };
    mockSocial.messages = [everyone];
    render();
    // The lobby's own talk brings no button and no number.
    waiting(0, 0, false);
    mockSocial.messages = [
        everyone,
        { sessionId: "guest", sentAt },
        { sessionId: "peer", recipientId: "guest", sentAt },
    ];
    mockSocial.groupMessages = [
        { sessionId: "peer", groupId: "friends", sentAt },
    ];
    // An invitation is no message. The Party button counts it.
    mockLine = partyLine({
        invites: [
            {
                id: "1",
                partyId: "a",
                partyName: "Hoops",
                from: { id: "kim", name: "Kim", avatar: "" },
            },
        ],
    });
    mockSocial.groups = [{ id: "friends" }];
    render();
    waiting(2);
    render({ mode: "party" });
    expect(container.querySelector("section").dataset.messages).toBe("1");
    render({ mode: "party", lobby });
    expect(lobby).toHaveBeenCalledWith(mockSocial);
    expect(container.textContent).toBe("Lobby");
    expect(props.onJoined).toHaveBeenCalledWith(true);
    waiting(0);
    render({ mode: "party" });
    expect(container.textContent).toBe("party");
    expect(mockSocial.setLobbyPresence).toHaveBeenCalledTimes(2);
    const stageModel = "/models/regulars/guest.vrm";
    render({ stageModel });
    expect(mockSocial.updateAvatar).toHaveBeenLastCalledWith(
        expect.objectContaining({ vrmUrl: stageModel })
    );
    const published = mockSocial.updateAvatar.mock.calls.length;
    render({ lobby });
    expect(mockSocial.updateAvatar).toHaveBeenCalledTimes(published);
});

it("shows a pending trip on Home and hands review to the lobby without accepting", () => {
    const reviewTrip = jest.fn();
    const travel = {
        status: "inviting",
        responses: { guest: "pending" },
        destination: { title: "Windward Fair" },
    };
    mockSocial.groups = [{ id: "friends", travel }];
    render({ reviewTrip });
    waiting(0, 1);
    expect(container.textContent).toContain("Party invite to Windward Fair");
    expect(reviewTrip).not.toHaveBeenCalled();
    act(() => container.querySelector("button").click());
    expect(reviewTrip).toHaveBeenCalledTimes(1);
    // It goes along to the Party page.
    render({ reviewTrip, mode: "party" });
    expect(container.querySelector("section").textContent).toContain(
        "Windward Fair"
    );
    travel.responses.guest = "declined";
    render({ reviewTrip });
    expect(container.querySelector("button")).toBeNull();
    waiting(0);
});

it("says how many people could be invited, and nothing while it can't know", () => {
    mockSocial.status = "connecting";
    render();
    expect(props.onInvitable).toHaveBeenLastCalledWith(undefined);
    mockSocial.status = "connected";
    mockSocial.players = [
        { id: "guest", name: "Me", isLocal: true },
        { id: "seat", name: "Guest 2", isLocal: true },
        { id: "sam", name: "Sam" },
        { id: "kim", name: "Kim" },
    ];
    // Someone who wrote and left can't come along.
    mockSocial.messages = [
        { sessionId: "gone", name: "Lee", recipientId: "guest", sentAt: 1 },
    ];
    render();
    expect(props.onInvitable).toHaveBeenLastCalledWith(2);
    mockLine = partyLine({ view: partyOf([person("me"), person("sam")]) });
    render();
    expect(props.onInvitable).toHaveBeenLastCalledWith(1);
    act(() => root.render(null));
    expect(props.onInvitable).toHaveBeenLastCalledWith(undefined);
});

it("opens a conversation from the Party page", () => {
    render({ mode: "party", person: "online-peer" });
    expect(container.querySelector("section").dataset.person).toBe(
        "online-peer"
    );
    act(() =>
        container.querySelector<HTMLButtonElement>("[data-chat]").click()
    );
    expect(props.openSocial).toHaveBeenCalledWith("chat", "direct:peer");
});

it("clears what is read in the chat on Home", () => {
    const chat = () => mockHomeChat.mock.lastCall[0];
    render();
    // Nowhere to stand without Home's footer.
    expect(mockHomeChat).not.toHaveBeenCalled();
    const chatDock = document.createElement("div");
    const sentAt = Date.now() + 100;
    mockSocial.groups = [{ id: "friends" }];
    mockSocial.groupMessages = [
        { sessionId: "peer", groupId: "friends", sentAt },
    ];
    mockSocial.messages = [{ sessionId: "peer", recipientId: "guest", sentAt }];
    render({ chatDock });
    expect(chat().unread).toEqual({ "group:friends": 1, "direct:peer": 1 });
    act(() => chat().onReading("group:friends"));
    expect(chat().unread).toEqual({ "direct:peer": 1 });
    waiting(1);
    // The room brings its own.
    render({ chatDock, lobby: () => <div>Lobby</div> });
    expect(container.textContent).toBe("Lobby");
});

it("asks over Home when nothing else is open, and never on the way into the lobby", async () => {
    const invites = ["Chess", "Hoops"].map((partyName, index) => ({
        id: String(index),
        partyId: partyName,
        partyName,
        from: { id: "kim", name: "Kim", avatar: "" },
    }));
    const line = partyLine({ invites });
    mockLine = line;
    render();
    // One at a time: the newest.
    expect(cards()).toEqual(["Kim invited you to Hoops."]);
    await act(async () => container.querySelector("button").click());
    expect(line.answer).toHaveBeenCalledWith("1", true);
    mockLine = { ...line, invites: invites.slice(0, 1) };
    render();
    expect(cards()).toEqual(["Kim invited you to Chess."]);
    render({ leaving: true });
    expect(cards()).toEqual([]);
    render({ lobby: () => <div>Lobby</div> });
    expect(cards()).toEqual([]);
});

it("joins by a friend's link once the lobby answers, and then lets go of the link", async () => {
    jest.useFakeTimers();
    const onLinkDone = jest.fn();
    const link = { link: "abc123", onLinkDone };
    const line = partyLine({ status: "connecting" });
    mockLine = line;
    render(link);
    expect(cards()).toEqual(["Joining the party…"]);
    expect(
        container
            .querySelector('[data-machine="party-link"]')
            .getAttribute("data-state")
    ).toBe("waiting");
    expect(line.joinByCode).not.toHaveBeenCalled();
    mockLine = { ...line, status: "connected" };
    render(link);
    await act(async () => {});
    expect(line.joinByCode.mock.calls).toEqual([["abc123"]]);
    mockLine = {
        ...line,
        status: "connected",
        view: partyOf([person("me"), person("sam")]),
    };
    render(link);
    expect(cards()).toEqual(["You’re in Friday."]);
    expect(onLinkDone).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(5000));
    expect(cards()).toEqual([]);
    expect(onLinkDone).toHaveBeenCalledTimes(1);
    render({ onLinkDone });
    expect(onLinkDone).toHaveBeenCalledTimes(1);
});

it("asks before a link takes the visitor out of a party with friends", async () => {
    const onLinkDone = jest.fn();
    const link = { link: "zzz999", onLinkDone };
    const line = partyLine({ view: partyOf([person("me"), person("sam")]) });
    line.joinByCode.mockRejectedValueOnce(new Error("This party is full."));
    mockLine = line;
    render(link);
    const card = () => container.querySelector("[data-party-card]");
    expect(card().textContent).toContain("You leave Friday when you join.");
    expect(line.joinByCode).not.toHaveBeenCalled();
    const [join] = card().querySelectorAll("button");
    await act(async () => join.click());
    expect(line.joinByCode).toHaveBeenCalledWith("zzz999");
    expect(cards()).toEqual(["This party is full."]);
    // It stays with them into the Party page, and Close ends it.
    render({ ...link, mode: "party" });
    expect(cards()).toEqual(["This party is full."]);
    const [again, close] = card().querySelectorAll("button");
    expect(again.textContent).toBe("Try again");
    act(() => close.click());
    expect(cards()).toEqual([]);
    expect(onLinkDone).toHaveBeenCalledTimes(1);
});

it("says that there are no parties when the lobby never has a line to one", () => {
    jest.useFakeTimers();
    const onLinkDone = jest.fn();
    render({ link: "abc123", onLinkDone });
    expect(cards()).toEqual(["Joining the party…"]);
    act(() => jest.advanceTimersByTime(12_000));
    expect(cards()).toEqual(["Parties aren’t available here right now."]);
    const buttons = container.querySelectorAll("[data-party-card] button");
    expect(Array.from(buttons, (el) => el.textContent)).toEqual(["Close"]);
});
