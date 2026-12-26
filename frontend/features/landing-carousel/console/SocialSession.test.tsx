/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import SocialSession from "./SocialSession";

const mockSocial = {
    sessionId: "guest",
    messages: [],
    groupMessages: [],
    groups: [],
    invitations: [],
    setLobbyPresence: jest.fn(),
    updateAvatar: jest.fn(),
};
const mockUseSocial = jest.fn((..._args: unknown[]) => mockSocial);
jest.mock("@features/lobby/useLobbySocial", () => ({
    __esModule: true,
    default: (...args) => mockUseSocial(...args),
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
jest.mock("./Social", () => ({ mode, onView, unread, partyId }) => {
    require("react").useLayoutEffect(
        () => onView(mode ? "group:friends" : ""),
        [mode, onView]
    );
    return mode ? (
        <span data-messages={unread["direct:peer"]} data-party={partyId}>
            {mode}
        </span>
    ) : null;
});
const mockHomeChat = jest.fn((_props: any) => <i>Chat</i>);
jest.mock("./HomeChat", () => ({
    __esModule: true,
    default: (props: any) => mockHomeChat(props),
}));

it("passes the same session into the room, keeps a joined party, and preserves unread direct messages when reading another chat", () => {
    const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    const root = createRoot(container);
    const props = {
        close: jest.fn(),
        closeChat: jest.fn(),
        openSocial: jest.fn(),
        onUnread: jest.fn(),
        onJoined: jest.fn(),
    };
    const waiting = (messages: number, invites: number, chat = true) =>
        expect(props.onUnread).toHaveBeenLastCalledWith({
            chat,
            messages,
            invites,
        });
    const lobby = jest.fn(() => <div>Lobby</div>);
    const prior = { ...mockSocial };
    try {
        act(() => root.render(<SocialSession {...props} />));
        expect(mockSocial.setLobbyPresence).toHaveBeenCalledWith(true);
        expect(mockSocial.updateAvatar).toHaveBeenCalledWith(
            expect.objectContaining({
                vrmUrl: expect.stringContaining("orange"),
            })
        );
        expect(props.onJoined).not.toHaveBeenCalled();
        const sentAt = Date.now() + 100;
        const everyone = { sessionId: "peer", sentAt };
        Object.assign(mockSocial, { messages: [everyone] });
        act(() => root.render(<SocialSession {...props} />));
        // The lobby's own talk brings no button and no number.
        waiting(0, 0, false);
        Object.assign(mockSocial, {
            messages: [
                everyone,
                { sessionId: "guest", sentAt },
                { sessionId: "peer", recipientId: "guest", sentAt },
            ],
            groupMessages: [{ sessionId: "peer", groupId: "friends", sentAt }],
            groups: [{ id: "friends" }],
            invitations: [{}],
        });
        act(() => root.render(<SocialSession {...props} />));
        waiting(2, 1);
        act(() => root.render(<SocialSession {...props} mode="party" />));
        waiting(1, 1);
        expect(container.querySelector("span").dataset.messages).toBe("1");
        act(() =>
            root.render(<SocialSession {...props} mode="party" lobby={lobby} />)
        );
        expect(lobby).toHaveBeenCalledWith(mockSocial);
        expect(container.textContent).toBe("Lobby");
        expect(props.onJoined).toHaveBeenCalledWith(true);
        waiting(0, 0);
        act(() => root.render(<SocialSession {...props} mode="party" />));
        expect(container.textContent).toBe("party");
        expect(mockSocial.setLobbyPresence).toHaveBeenCalledTimes(2);
        const stageModel = "/models/regulars/guest.vrm";
        act(() =>
            root.render(<SocialSession {...props} stageModel={stageModel} />)
        );
        expect(mockSocial.updateAvatar).toHaveBeenLastCalledWith(
            expect.objectContaining({ vrmUrl: stageModel })
        );
        const published = mockSocial.updateAvatar.mock.calls.length;
        act(() => root.render(<SocialSession {...props} lobby={lobby} />));
        expect(mockSocial.updateAvatar).toHaveBeenCalledTimes(published);
    } finally {
        act(() => root.unmount());
        Object.assign(mockSocial, prior);
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = wasAct;
    }
});

it("shows a pending trip on Home and hands review to the lobby without accepting", () => {
    const previous = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    const root = createRoot(container);
    const props = {
        reviewTrip: jest.fn(),
        close: jest.fn(),
        closeChat: jest.fn(),
        openSocial: jest.fn(),
        onUnread: jest.fn(),
        onJoined: jest.fn(),
    };
    const prior = { ...mockSocial };
    const travel = {
        status: "inviting",
        responses: { guest: "pending" },
        destination: { title: "Windward Fair" },
    };
    try {
        Object.assign(mockSocial, {
            messages: [],
            invitations: [],
            groups: [{ id: "friends", travel }],
        });
        act(() => root.render(<SocialSession {...props} />));
        expect(props.onUnread).toHaveBeenLastCalledWith(
            expect.objectContaining({ messages: 0, invites: 1 })
        );
        expect(container.textContent).toContain(
            "Party invite to Windward Fair"
        );
        expect(props.reviewTrip).not.toHaveBeenCalled();
        container.querySelector("button").click();
        expect(props.reviewTrip).toHaveBeenCalledTimes(1);
        travel.responses.guest = "declined";
        act(() => root.render(<SocialSession {...props} />));
        expect(container.querySelector("button")).toBeNull();
        expect(props.onUnread).toHaveBeenLastCalledWith(
            expect.objectContaining({ invites: 0 })
        );
    } finally {
        act(() => root.unmount());
        Object.assign(mockSocial, prior);
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previous;
    }
});

it("clears what is read in the chat on Home, and opens Party on the party talked to there", () => {
    const previous = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    const root = createRoot(container);
    const props = {
        close: jest.fn(),
        closeChat: jest.fn(),
        openSocial: jest.fn(),
        onUnread: jest.fn(),
        onJoined: jest.fn(),
    };
    const prior = { ...mockSocial };
    const chat = () => mockHomeChat.mock.lastCall[0];
    try {
        mockHomeChat.mockClear();
        Object.assign(mockSocial, { messages: [], groupMessages: [] });
        act(() => root.render(<SocialSession {...props} />));
        // Nowhere to stand without Home's footer.
        expect(mockHomeChat).not.toHaveBeenCalled();
        const chatDock = document.createElement("div");
        act(() => root.render(<SocialSession {...{ ...props, chatDock }} />));
        const sentAt = Date.now() + 100;
        Object.assign(mockSocial, {
            groups: [{ id: "friends" }],
            groupMessages: [{ sessionId: "peer", groupId: "friends", sentAt }],
            messages: [{ sessionId: "peer", recipientId: "guest", sentAt }],
        });
        act(() => root.render(<SocialSession {...{ ...props, chatDock }} />));
        expect(chat().unread).toEqual({ "group:friends": 1, "direct:peer": 1 });
        act(() => {
            chat().onReading("group:friends");
            chat().onParty("friends");
        });
        expect(chat().unread).toEqual({ "direct:peer": 1 });
        expect(props.onUnread).toHaveBeenLastCalledWith({
            chat: true,
            messages: 1,
            invites: 0,
        });
        act(() =>
            root.render(
                <SocialSession {...{ ...props, chatDock }} mode="party" />
            )
        );
        expect(container.querySelector("span").dataset.party).toBe("friends");
        const lobby = () => <div>Lobby</div>;
        act(() =>
            root.render(
                <SocialSession {...{ ...props, chatDock }} lobby={lobby} />
            )
        );
        // The room brings its own.
        expect(container.textContent).toBe("Lobby");
    } finally {
        act(() => root.unmount());
        Object.assign(mockSocial, prior);
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previous;
    }
});
