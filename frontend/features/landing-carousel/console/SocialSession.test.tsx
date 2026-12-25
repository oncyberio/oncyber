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
jest.mock("./Social", () => ({ mode, onView, unread }) => {
    require("react").useLayoutEffect(
        () => onView(mode ? "global" : ""),
        [mode, onView]
    );
    return mode ? (
        <span data-messages={unread["direct:peer"]}>{mode}</span>
    ) : null;
});

it("passes the same session into the room, keeps a joined party, and preserves unread direct messages when reading global chat", () => {
    const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    const root = createRoot(container);
    const props = {
        close: jest.fn(),
        openSocial: jest.fn(),
        onUnread: jest.fn(),
        onJoined: jest.fn(),
    };
    const lobby = jest.fn(() => <div>Lobby</div>);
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
        Object.assign(mockSocial, {
            messages: [
                { sessionId: "guest", sentAt },
                { sessionId: "peer", recipientId: "guest", sentAt },
                { sessionId: "peer", sentAt },
            ],
            invitations: [{}],
        });
        act(() => root.render(<SocialSession {...props} />));
        expect(props.onUnread).toHaveBeenLastCalledWith(3);
        act(() => root.render(<SocialSession {...props} mode="chat" />));
        expect(props.onUnread).toHaveBeenLastCalledWith(2);
        expect(container.querySelector("span").dataset.messages).toBe("1");
        Object.assign(mockSocial, { groups: [{ id: "friends" }] });
        act(() =>
            root.render(<SocialSession {...props} mode="chat" lobby={lobby} />)
        );
        expect(lobby).toHaveBeenCalledWith(mockSocial);
        expect(container.textContent).toBe("Lobby");
        expect(props.onJoined).toHaveBeenCalledWith(true);
        expect(props.onUnread).toHaveBeenLastCalledWith(0);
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
        expect(props.onUnread).toHaveBeenLastCalledWith(1);
        expect(container.textContent).toContain(
            "Party invite to Windward Fair"
        );
        expect(props.reviewTrip).not.toHaveBeenCalled();
        container.querySelector("button").click();
        expect(props.reviewTrip).toHaveBeenCalledTimes(1);
        travel.responses.guest = "declined";
        act(() => root.render(<SocialSession {...props} />));
        expect(container.querySelector("button")).toBeNull();
        expect(props.onUnread).toHaveBeenLastCalledWith(0);
    } finally {
        act(() => root.unmount());
        Object.assign(mockSocial, prior);
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previous;
    }
});
