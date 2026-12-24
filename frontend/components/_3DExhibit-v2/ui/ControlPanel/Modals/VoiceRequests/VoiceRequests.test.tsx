/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import VoiceRequests from "./index";

jest.mock("@components/_3DExhibit-v2/context/MultiplayerProvider", () => ({
    useMultiplayer: jest.fn(),
}));
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ user: { id: "host" } }),
}));
jest.mock("../../context/PanelProvider", () => ({ usePanel: () => ({}) }));
jest.mock("@components/_3DExhibit-v2/context/hooks/useChat", () => ({
    CHAT_TYPES: {},
}));
jest.mock("@utils/analytics", () => ({}));
jest.mock("@ui/components/InlineError", () => () => null);
jest.mock("@ui/components/Spinner", () => () => null);
jest.mock("../Anon", () => () => null);
jest.mock("./NotFound", () => () => null);

test("only moderators see the queue and responses follow the correct session after reordering", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    const root = createRoot(host);
    const room = { isMod: false };
    const voice = {
        voiceRequests: ["mic", "broadcast"].map((reason, i) => ({
            user: { sessionId: "player-" + i, userData: { username: "Alex" } },
            reason,
            status: "pending",
            wasRead: false,
        })),
        markAllVoiceReqsAsRead: jest.fn(),
        admin_acceptUserVoicePermissionRequest: jest
            .fn()
            .mockResolvedValue({ success: true }),
        admin_rejectUserVoicePermissionRequest: jest.fn(),
    };
    (useMultiplayer as jest.Mock).mockReturnValue({ voice, room, chat: {} });
    const render = () => act(() => root.render(<VoiceRequests />));
    const button = (label: string) =>
        host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    try {
        render();
        expect(voice.markAllVoiceReqsAsRead).not.toHaveBeenCalled();
        expect(host.querySelector("button")).toBeNull();
        room.isMod = true;
        render();
        expect(voice.markAllVoiceReqsAsRead).toHaveBeenCalledTimes(1);
        voice.voiceRequests = [...voice.voiceRequests].reverse();
        render();
        await act(async () =>
            button("Accept sharing request from Alex").click()
        );
        expect(
            voice.admin_acceptUserVoicePermissionRequest
        ).toHaveBeenCalledWith("player-1");
        voice.voiceRequests[0].status = "submitting";
        render();
        expect(button("Accept sharing request from Alex")).toBeNull();
        act(() => button("Decline voice request from Alex").click());
        expect(
            voice.admin_rejectUserVoicePermissionRequest
        ).toHaveBeenCalledWith("player-0");
        room.isMod = false;
        render();
        expect(host.querySelector("button")).toBeNull();
    } finally {
        act(() => root.unmount());
    }
});
