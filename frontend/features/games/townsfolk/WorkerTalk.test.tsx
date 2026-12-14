/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useWorkerTalk } from "./WorkerTalk";

const mockSay = jest.fn();
jest.mock("@api/townsfolk/_api", () => ({
    __esModule: true,
    default: { opts: () => ({ say: mockSay }) },
}));
jest.mock("@features/content-host/ExperienceShell", () => ({
    ExperienceIcon: () => null,
}));

test("only a direct local turn goes to the worker, and leaving cancels a delayed reply", async () => {
    const root = createRoot(document.createElement("div"));
    const sendMessage = jest.fn(() => true),
        post = jest.fn();
    let staff: ReturnType<typeof useWorkerTalk>;
    let finish: (reply: object) => void;
    const room = {
        sessionId: "",
        status: "connected" as const,
        players: [],
        messages: [],
        sendMessage,
    };
    function Page() {
        staff = useWorkerTalk({
            active: true,
            blocked: false,
            account: "me",
            conversation: room,
            showChat: jest.fn(),
            speaking: jest.fn(),
            roomMic: false,
            chatOpen: false,
            fromGame: (e) => e.source === window,
            post,
        });
        return staff.node;
    }
    const near = (cast: string, facing = true) =>
        act(() => {
            window.dispatchEvent(
                new MessageEvent("message", {
                    source: window,
                    data: {
                        type: "oncyber:game:character-near",
                        cast,
                        x: 0.5,
                        y: 0.5,
                        activity: "dance",
                        facing,
                    },
                })
            );
        });
    const send = async (text: string, to?: string) => {
        await act(async () => {
            expect(staff.social.sendMessage(text, to)).toBe(true);
        });
    };
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    try {
        act(() => root.render(<Page />));
        const visit = staff.social.visit;
        expect(visit).toBeDefined();
        near("luna-gate", false);
        await send("Hey Lotte!");
        near("luna-gate");
        await send("Did Lotte see us?");
        await send("Lotte, how are you?", "friend");
        expect(mockSay).not.toHaveBeenCalled();
        expect(sendMessage).toHaveBeenCalledTimes(3);
        mockSay.mockResolvedValueOnce({
            text: "That step is a keeper!",
            written: false,
        });
        await send("Lotte, can you see me?");
        expect(mockSay).toHaveBeenCalledWith({
            cast: "luna-gate",
            activity: "dance",
            turns: [{ from: "visitor", text: "Lotte, can you see me?" }],
        });
        act(() => {
            jest.advanceTimersByTime(300);
        });
        expect(staff.social.messages.map((m) => m.text)).toEqual([
            "Lotte, can you see me?",
            "That step is a keeper!",
        ]);
        expect(staff.social.messages.every((m) => !!m.recipientId)).toBe(true);
        expect(staff.social.messages[1].recipientId).toBe(
            staff.social.sessionId
        );
        room.sessionId = "rejoined";
        act(() => root.render(<Page />));
        expect(staff.social.visit).toBe(visit);
        expect(staff.social.messages[1].recipientId).toBe("rejoined");
        expect(post).toHaveBeenCalledWith(
            "character-cue",
            expect.objectContaining({ bubble: true })
        );
        expect(JSON.stringify(post.mock.calls)).not.toMatch(/keeper|see me/);
        mockSay.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                })
        );
        await send("How about now?", "townsfolk:luna-gate");
        expect(mockSay.mock.calls[1][0].turns).toHaveLength(3);
        near("");
        await act(async () => finish({ text: "Too late", written: false }));
        act(() => {
            jest.advanceTimersByTime(500);
        });
        near("luna-boats");
        mockSay.mockResolvedValueOnce({ text: "Ahoy!", written: false });
        await send("Hello!", "townsfolk:luna-boats");
        expect(mockSay.mock.calls[2][0].turns).toHaveLength(1);
        act(() => {
            jest.advanceTimersByTime(500);
        });
        expect(staff.social.messages.map((m) => m.text)).not.toContain(
            "Too late"
        );
        expect(sendMessage).toHaveBeenCalledTimes(3);
    } finally {
        act(() => root.unmount());
        jest.useRealTimers();
        delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    }
});
