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
jest.mock(
    "./Social",
    () =>
        ({ mode }) =>
            mode ? <span>{mode}</span> : null
);

it("passes the same session into the room, keeps a joined party, and ignores private messages in the console badge", () => {
    const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    const root = createRoot(container);
    const props = {
        open: jest.fn(),
        close: jest.fn(),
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
        expect(props.onUnread).toHaveBeenLastCalledWith(2);
        act(() => root.render(<SocialSession {...props} mode="chat" />));
        expect(props.onUnread).toHaveBeenLastCalledWith(1);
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
    } finally {
        act(() => root.unmount());
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = wasAct;
    }
});
