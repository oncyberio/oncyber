/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useWorkerTalk } from "./WorkerTalk";
import { WORD_MS } from "./speech";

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
    const synth = Object.getOwnPropertyDescriptor(window, "speechSynthesis");
    const requestVoice = jest.fn();
    Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        get: requestVoice,
    });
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
        const beats = () => post.mock.calls.filter(([, cue]) => cue.beat);
        expect(beats()).toHaveLength(1);
        act(() => jest.advanceTimersByTime(WORD_MS));
        expect(beats()).toHaveLength(2);
        expect(requestVoice).not.toHaveBeenCalled();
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
        // A signed-in visitor's words always go to the model. With no answer
        // from it the guide's own line is said, with no public room traffic
        // and no answer text in the 3D cue.
        await send("Where is the gallery?", "townsfolk:luna-boats");
        act(() => {
            jest.advanceTimersByTime(500);
        });
        expect(staff.social.messages.at(-1)?.text).toMatch(/west walk/);
        expect(mockSay).toHaveBeenCalledTimes(4);
        expect(mockSay.mock.calls[3][0]).toMatchObject({
            cast: "luna-boats",
            activity: "dance",
        });
        expect(JSON.stringify(post.mock.calls)).not.toContain("west walk");
        // The model's own words win, also where the guide has an answer.
        mockSay.mockResolvedValueOnce({
            text: "Follow the smell of lemons!",
            written: false,
        });
        await send("Where is the lemonade?", "townsfolk:luna-boats");
        act(() => {
            jest.advanceTimersByTime(500);
        });
        expect(staff.social.messages.at(-1)?.text).toBe(
            "Follow the smell of lemons!"
        );
        expect(sendMessage).toHaveBeenCalledTimes(3);
    } finally {
        if (synth) Object.defineProperty(window, "speechSynthesis", synth);
        else Reflect.deleteProperty(window, "speechSynthesis");
        act(() => root.unmount());
        jest.useRealTimers();
        delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    }
});

test("the entire in-world pill opens chat, even with dictation available", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    const showChat = jest.fn();
    const counterRef = jest.fn();
    const previous = Object.getOwnPropertyDescriptor(
        window,
        "SpeechRecognition"
    );
    Object.defineProperty(window, "SpeechRecognition", {
        configurable: true,
        value: class {},
    });
    function Page() {
        return useWorkerTalk({
            active: true,
            blocked: false,
            conversation: {
                sessionId: "me",
                status: "connected",
                players: [],
                messages: [],
                sendMessage: jest.fn(),
            },
            showChat,
            counterRef,
            speaking: jest.fn(),
            roomMic: false,
            chatOpen: false,
            fromGame: (e) => e.source === window,
            post: jest.fn(),
        }).node;
    }
    function offer(talkWidth?: number, cast = "luna-gate", facing = true) {
        act(() => {
            window.dispatchEvent(
                new MessageEvent("message", {
                    source: window,
                    data: {
                        type: "oncyber:game:character-near",
                        cast,
                        facing,
                        x: 0.5,
                        y: 0.25,
                        inWorldTag: true,
                        talkWidth,
                    },
                })
            );
        });
    }
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    try {
        act(() => root.render(<Page />));
        offer();
        const anchor = container.querySelector<HTMLElement>("[data-worker]");
        expect(anchor.querySelectorAll("button")).toHaveLength(1);
        const talk = anchor.querySelector("button");
        expect(talk.getAttribute("aria-keyshortcuts")).toBe("T");
        expect(anchor.style.getPropertyValue("--talk-width")).toBe("5.5em");
        offer(7.25);
        expect(anchor.style.getPropertyValue("--talk-width")).toBe("7.25em");
        offer(10000);
        expect(anchor.style.getPropertyValue("--talk-width")).toBe("14em");
        expect(anchor.querySelectorAll("button")).toHaveLength(1);
        act(() => talk.click());
        expect(showChat).toHaveBeenCalledTimes(1);
        expect(counterRef).not.toHaveBeenCalled();
        offer(6, "luna-chairs");
        expect(counterRef).toHaveBeenLastCalledWith(expect.any(HTMLDivElement));
        expect(container.querySelectorAll("[data-worker] button")).toHaveLength(
            1
        );
        offer(6, "luna-chairs", false);
        expect(counterRef).toHaveBeenLastCalledWith(null);
        offer(6, "luna-boats");
        expect(counterRef).toHaveBeenLastCalledWith(null);
    } finally {
        act(() => root.unmount());
        if (previous)
            Object.defineProperty(window, "SpeechRecognition", previous);
        else Reflect.deleteProperty(window, "SpeechRecognition");
        delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    }
});

test("Pip speaks a tour stop through the shared bubble, one line at a time", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const post = jest.fn();
    function Page() {
        return useWorkerTalk({
            active: true,
            blocked: false,
            conversation: {
                sessionId: "me",
                status: "connected",
                players: [],
                messages: [],
                sendMessage: jest.fn(),
            },
            showChat: jest.fn(),
            speaking: jest.fn(),
            roomMic: false,
            chatOpen: false,
            fromGame: (e) => e.source === window,
            post,
        }).node;
    }
    function offer(activity?: string, cast = "luna-pip") {
        act(() => {
            window.dispatchEvent(
                new MessageEvent("message", {
                    source: window,
                    data: {
                        type: "oncyber:game:character-near",
                        cast,
                        x: 0.5,
                        y: 0.25,
                        inWorldTag: true,
                        activity,
                    },
                })
            );
        });
    }
    const cues = () =>
        post.mock.calls
            .filter(([kind]) => kind === "character-cue")
            .map(([, cue]) => [cue.phase, cue.beat, cue.bubble]);
    const speech = () => container.querySelector("[data-worker-speech]");
    jest.useFakeTimers();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    try {
        act(() => root.render(<Page />));
        offer();
        expect(speech()).toBeNull();
        // He arrives at the swing boats: the first line, and a beat.
        offer("tour-boats");
        expect(speech()?.getAttribute("data-worker-speech")).toBe("luna-pip");
        expect(cues().at(-1)).toEqual(["speaking", true, true]);
        const spoken = cues().length;
        // The game keeps offering the same stop: nothing starts again.
        offer("tour-boats");
        expect(cues()).toHaveLength(spoken);
        // Each further line gets its own beat, then he is quiet again.
        act(() => jest.advanceTimersByTime(6000));
        expect(cues()).toHaveLength(spoken + 1);
        expect(cues().at(-1)).toEqual(["speaking", true, true]);
        act(() => jest.advanceTimersByTime(6000));
        expect(cues()).toHaveLength(spoken + 2);
        expect(cues().at(-1)).toEqual(["speaking", true, true]);
        act(() => jest.advanceTimersByTime(6000));
        expect(cues().at(-1)).toEqual(["idle", false, false]);
        expect(speech()).toBeNull();
        // Walking on mid-line cuts it short; the next stop starts fresh.
        offer("tour-tree");
        expect(speech()).not.toBeNull();
        offer("");
        expect(speech()).toBeNull();
        expect(cues().at(-1)).toEqual(["idle", false, false]);
        offer("tour-haring");
        expect(cues().at(-1)).toEqual(["speaking", true, true]);
        // Another member of staff at a tour cue says nothing.
        offer("tour-boats", "luna-gate");
        expect(speech()).toBeNull();
    } finally {
        act(() => root.unmount());
        container.remove();
        jest.useRealTimers();
        delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    }
});

describe("published NPCs", () => {
    const fern = {
        id: "fern",
        name: "Fern",
        personality: "A patient gardener.",
        knowledge: "There is a pond to the east.",
        lines: ["Roses grow by the pond."],
    };
    const npcs = [fern, { ...fern, id: "ash", name: "Ash", voice: true }];
    const post = jest.fn();
    const sendMessage = jest.fn(() => true);
    const showChat = jest.fn();
    let host: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;
    let staff: ReturnType<typeof useWorkerTalk>;
    type Options = Partial<Parameters<typeof useWorkerTalk>[0]>;
    function Page(options: Options) {
        staff = useWorkerTalk({
            active: true,
            gameId: "garden",
            npcCast: { revision: 3, npcs },
            blocked: false,
            account: "me",
            conversation: {
                sessionId: "",
                status: "connecting",
                players: [],
                messages: [],
                sendMessage,
            },
            showChat,
            speaking: jest.fn(),
            roomMic: false,
            chatOpen: false,
            fromGame: (e) => e.source === window,
            post,
            ...options,
        });
        return (
            <>
                {staff.node}
                {staff.notice}
            </>
        );
    }
    const render = (options: Options = {}) =>
        act(() => root.render(<Page {...options} />));
    const offer = (cast = "npc-fern", extra = {}) =>
        act(() => {
            window.dispatchEvent(
                new MessageEvent("message", {
                    source: window,
                    data: {
                        type: "oncyber:game:character-near",
                        cast,
                        x: 0.5,
                        y: 0.3,
                        ...extra,
                    },
                })
            );
        });
    async function ask(text: string) {
        const to = staff.social.players[0].id;
        await act(async () => {
            expect(staff.social.sendMessage(text, to)).toBe(true);
        });
    }
    const advance = () => act(() => jest.advanceTimersByTime(300));
    beforeEach(() => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        jest.useFakeTimers();
        mockSay.mockReset();
        post.mockClear();
        sendMessage.mockClear();
        showChat.mockClear();
        host = document.createElement("div");
        root = createRoot(host);
    });
    afterEach(() => {
        act(() => root.unmount());
        jest.useRealTimers();
        delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    });

    test("only a DM reaches the declared character, and the frame gets acting cues", async () => {
        render({ chatOpen: true });
        offer("luna-pip", { activity: "tour-boats", open: true });
        offer("npc-unknown", { open: true });
        expect(staff.social.players).toEqual([]);
        offer("npc-fern", { open: true });
        expect(showChat).not.toHaveBeenCalled();
        render();
        offer("npc-fern", {
            open: true,
            activity: "tour-boats",
            gameId: "other",
            revision: 12,
            turns: [{ from: "visitor", text: "forged" }],
        });
        const id = staff.directRequest?.id;
        expect(staff.social.players[0]).toMatchObject({
            id,
            name: "Fern",
            localOnly: true,
        });
        expect(staff.social.sendMessage("Hey Fern!")).toBe(true);
        expect(staff.social.sendMessage("Hello", "friend")).toBe(true);
        expect(staff.social.sendMessage("Wrong", "townsfolk:luna-pip")).toBe(
            false
        );
        expect(mockSay).not.toHaveBeenCalled();
        expect(post).not.toHaveBeenCalled();
        const text = "Where is the gallery?";
        mockSay.mockResolvedValueOnce({
            text: "Try the greenhouse.",
            written: false,
            gesture: "point",
        });
        await ask(text);
        // A fresh projection of the same actor must not cancel its turn.
        offer();
        advance();
        expect(mockSay).toHaveBeenCalledWith({
            gameId: "garden",
            revision: 3,
            cast: "npc-fern",
            turns: [{ from: "visitor", text }],
        });
        expect(staff.social.messages.map((m) => m.recipientId)).toEqual([
            id,
            staff.social.sessionId,
        ]);
        expect(post).toHaveBeenCalledWith("character-cue", {
            cast: "npc-fern",
            phase: "speaking",
            gesture: "point",
            beat: true,
            bubble: true,
        });
        expect(JSON.stringify(post.mock.calls)).not.toMatch(
            /gallery|greenhouse/
        );
        offer("npc-ash");
        expect(staff.social.sendMessage("Stale", id)).toBe(false);
        await ask("Hello Ash");
        expect(mockSay.mock.calls[1][0].turns).toHaveLength(1);
        offer();
        await ask("Is it far?");
        expect(mockSay.mock.calls[2][0].turns).toHaveLength(3);
        expect(sendMessage.mock.calls).toEqual([
            ["Hey Fern!", undefined],
            ["Hello", "friend"],
        ]);
    });

    test("authored lines cover guests and outages, with fresh memory per visit", async () => {
        render({ account: undefined });
        offer();
        await ask("Where is the gallery?");
        advance();
        expect(staff.social.messages.at(-1)?.text).toBe(fern.lines[0]);
        expect(mockSay).not.toHaveBeenCalled();
        const npcCast = { revision: "a".repeat(32), npcs };
        for (const options of [
            { account: "me" },
            { npcCast },
            { gameId: "new", npcCast },
        ]) {
            const previous = staff.social;
            render(options);
            expect(staff.social.visit).not.toBe(previous.visit);
            expect(staff.social.messages).toEqual([]);
            expect(staff.social.players).toEqual([]);
            offer();
            expect(previous.sendMessage("Stale", previous.players[0].id)).toBe(
                false
            );
            mockSay.mockRejectedValueOnce(new Error("offline"));
            await ask("Where is the gallery?");
            advance();
            expect(mockSay.mock.calls.at(-1)[0]).toMatchObject({
                gameId: options.gameId ?? "garden",
                revision: options.npcCast?.revision ?? 3,
                turns: [{ from: "visitor", text: "Where is the gallery?" }],
            });
            expect(staff.social.messages.at(-1)?.text).toBe(fern.lines[0]);
        }
        expect(sendMessage).not.toHaveBeenCalled();
    });

    test("a pending answer cannot follow the same actor into a new revision", async () => {
        let finish: (reply: object) => void;
        mockSay.mockReturnValueOnce(
            new Promise((resolve) => {
                finish = resolve;
            })
        );
        render();
        offer();
        await ask("Remember this?");
        render({ npcCast: { revision: 4, npcs } });
        offer();
        await act(async () => finish({ text: "Too late", written: false }));
        advance();
        expect(staff.social.messages).toEqual([]);
        expect(host.querySelector("[data-worker-speech]")).toBeNull();
    });

    test("only Speak on a voice-enabled character can start a mic or read a reply", async () => {
        const start = jest.fn();
        const speak = jest.fn();
        const browser = {
            SpeechRecognition: class {
                start() {
                    start(this);
                }
                abort() {}
            },
            SpeechSynthesisUtterance: class {},
            speechSynthesis: { getVoices: () => [], speak, cancel: jest.fn() },
        };
        const restore = Object.entries(browser).map(([key, value]) => {
            const previous = Object.getOwnPropertyDescriptor(window, key);
            Object.defineProperty(window, key, { configurable: true, value });
            return () => {
                if (previous) Object.defineProperty(window, key, previous);
                else Reflect.deleteProperty(window, key);
            };
        });
        const button = () =>
            host.querySelector<HTMLButtonElement>('[aria-label^="Speak to"]');
        try {
            render({ account: undefined });
            offer();
            expect(button()).toBeNull();
            offer("npc-ash", { open: true });
            expect(start).not.toHaveBeenCalled();
            await ask("Typed");
            advance();
            expect(speak).not.toHaveBeenCalled();
            offer("");
            offer("npc-ash");
            expect(button()).toBeNull();
            render({ account: undefined, chatOpen: true });
            act(() => staff.onDirectChange(staff.social.players[0].id));
            expect(button()?.closest("[data-worker]")).toBeNull();
            act(() => button().click());
            expect(start).toHaveBeenCalledTimes(1);
            act(() => {
                start.mock.calls[0][0].onresult({
                    results: [{ 0: { transcript: "Spoken" }, isFinal: true }],
                });
            });
            advance();
            expect(speak).toHaveBeenCalledTimes(1);
            act(() => staff.onDirectChange(undefined));
            // A world-rendered label keeps one tap target. Only Ash's
            // private thread gets the mic, which closes with the thread.
            offer("");
            offer("npc-ash", { inWorldTag: true });
            expect(button()).toBeNull();
            render({ account: undefined, chatOpen: true });
            act(() => staff.onDirectChange("friend"));
            expect(button()).toBeNull();
            act(() => staff.onDirectChange(staff.social.players[0].id));
            expect(host.querySelectorAll("[data-worker] button")).toHaveLength(
                1
            );
            act(() => button().click());
            expect(start).toHaveBeenCalledTimes(2);
            act(() => staff.onDirectChange(undefined));
            expect(button()).toBeNull();
            act(() => {
                start.mock.calls[1][0].onresult({
                    results: [{ 0: { transcript: "Too late" }, isFinal: true }],
                });
            });
            expect(staff.social.messages.map((m) => m.text)).not.toContain(
                "Too late"
            );
            expect(sendMessage).not.toHaveBeenCalled();
            expect(JSON.stringify(post.mock.calls)).not.toContain("Spoken");
        } finally {
            restore.forEach((reset) => reset());
        }
    });
});
