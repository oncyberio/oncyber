/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import { goToExperience, goToLobby } from "@utils/experienceNavigation";
import { registerConsoleTravel } from "@utils/consoleGameTravel";
import { pendingWorldTravel } from "@utils/nativeWorldTravel";
import { returnDestination } from "./partyView";
import { usePartyReturn, type PartyPlay } from "./partyLine";
import PartyCompanion from "./PartyCompanion";

const mockMic = jest.fn();
jest.mock("./partyVoice", () => ({ usePartyVoice: () => mockMic() }));

const mockRouter = {
    pathname: "/games/[game]",
    asPath: "/games/golf?join=room-123456789012#top",
    query: {},
    push: jest.fn(),
};
const mockStore = {
    setPage: jest.fn(),
    read: jest.fn(() => ({ view: { leader: false } })),
    subscribe: () => () => {},
    call: jest.fn<PartyPlay, []>(),
    callAt: jest.fn<number, [string]>(),
    answerCall: jest.fn(() => true),
};
jest.mock("next/router", () => ({ useRouter: () => mockRouter }));
jest.mock("./partyStore", () => ({
    insideFrame: () => false,
    partyStore: () => mockStore,
}));
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext(null),
}));
jest.mock("@components/context/I18nContext", () => ({
    useCyberTranslation: () => ({ t: (text) => text }),
}));
jest.mock("@features/lobby/profilePhoto", () => ({
    useProfilePhoto: () => "",
}));
jest.mock("@utils/experienceNavigation", () => ({
    goToExperience: jest.fn(),
    goToLobby: jest.fn(),
}));
let root: Root;
const host = (ready = true, child = null) =>
    act(() =>
        root.render(
            <UserContext.Provider
                value={
                    {
                        authenticated: true,
                        user: { id: "visitor" },
                        userData: { username: "Ada" },
                        token: "token",
                        loading: true,
                        isAnonInitialized: ready,
                    } as any
                }
            >
                <PartyCompanion />
                {child}
            </UserContext.Provider>
        )
    );
const call = (destination: PartyPlay["destination"]) =>
    mockStore.call.mockReturnValue({
        id: "call",
        destination,
        href: destination.href,
        joined: false,
        players: 0,
    });
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockMic.mockReset();
    mockStore.call.mockReturnValue(null);
    mockStore.read.mockReturnValue({ view: { leader: false } });
    mockStore.callAt.mockReset();
    mockRouter.pathname = "/games/[game]";
    root = createRoot(document.createElement("div"));
});
afterEach(() => {
    act(() => root.unmount());
    jest.useRealTimers();
});

test("a page without a dock can mute an open party mic, never enable one", () => {
    const mute = jest.fn();
    const toggle = jest.fn();
    const control = () =>
        document.querySelector<HTMLButtonElement>("[data-party-mute]");
    host();
    expect(control()).toBeNull();
    mockMic.mockReturnValue({ state: "live", mute, toggle });
    host();
    act(() => control().click());
    expect(mute).toHaveBeenCalledTimes(1);
    expect(toggle).not.toHaveBeenCalled();
    mockMic.mockReturnValue({ state: "muted", mute, toggle });
    host();
    expect(control()).toBeNull();
});

test("a hydrated game announces its room even while the account loading flag remains set", () => {
    host(false);
    expect(mockStore.setPage).not.toHaveBeenCalled();
    host();
    expect(mockStore.setPage).toHaveBeenCalledWith({
        identity: expect.objectContaining({
            userId: "visitor",
            token: "token",
        }),
        connects: true,
        play: "room-123456789012",
    });
});
test("a follower takes the game's own way back immediately", () => {
    const leave = jest.fn();
    function Game() {
        usePartyReturn(leave);
        return null;
    }
    call(returnDestination("lobby"));
    host(true, <Game />);
    expect(leave).toHaveBeenCalledWith("lobby");
    expect(goToLobby).not.toHaveBeenCalled();
});
test.each(["home", "lobby"] as const)(
    "a world follows the leader to %s",
    (target) => {
        call(returnDestination(target));
        host();
        expect(mockStore.answerCall).toHaveBeenCalledWith("call");
        if (target === "lobby") expect(goToLobby).toHaveBeenCalledTimes(1);
        else
            expect(goToExperience).toHaveBeenCalledWith(
                "/",
                expect.any(Function)
            );
    }
);
test("a second game follows the normal animated route with the party room", () => {
    const href = "/games/hoop3000?join=room-987654321098";
    call({ href, title: "Hoop3000", id: "hoop3000" });
    host();
    expect(goToExperience).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(3000));
    expect(goToExperience).toHaveBeenCalledWith(href, expect.any(Function));
});

const room = "/games/hoop3000?join=room-987654321098";
const advance = (ms: number) =>
    act(async () => {
        jest.advanceTimersByTime(ms);
    });
function homeTrip(leader: boolean) {
    mockRouter.pathname = "/";
    mockRouter.push.mockResolvedValue(false);
    mockStore.read.mockReturnValue({ view: { leader } });
    mockStore.callAt.mockReturnValue(0);
    call({ href: room, title: "Hoop3000", id: "hoop3000" });
    const started = jest.fn();
    const dispose = jest.fn();
    const restore = jest.fn();
    const depart = jest.fn(
        async (_href: string, signal: AbortSignal, cue?: Promise<number>) => {
            await cue;
            if (signal.aborted) return;
            return {
                view: {
                    cameraOffset: { x: 0, y: 1, z: 4 },
                    cameraTargetOffset: { x: 0, y: 1, z: 0 },
                    fov: 50,
                    avatarRotation: 0,
                    avatarLift: 0,
                },
                mount: () => {
                    started(performance.now());
                    return { align: async () => {}, dispose };
                },
            };
        }
    );
    const unregister = registerConsoleTravel({ depart, restore });
    return { started, depart, restore, dispose, unregister };
}

test.each([true, false])(
    "Home starts on the party's shared cue (leader %s)",
    async (leader) => {
        const stage = homeTrip(leader);
        try {
            const late = leader ? 20 : 180;
            await advance(late);
            host();
            await advance(0);
            expect(stage.depart).toHaveBeenCalledTimes(1);
            await advance(499 - late);
            expect(stage.started).not.toHaveBeenCalled();
            await advance(1);
            expect(stage.started).toHaveBeenCalledWith(500);
            if (!leader) {
                await advance(2500 + late - 1);
                expect(mockRouter.push).not.toHaveBeenCalled();
                expect(
                    document.querySelector("[data-party-call]")
                ).toBeTruthy();
                await advance(1);
            }
            expect(mockStore.answerCall).toHaveBeenCalledTimes(1);
            expect(mockRouter.push).toHaveBeenCalledWith(room);
            expect(goToExperience).not.toHaveBeenCalled();
            // The mock router declines the push, so the deferred portrait
            // on a constrained connection must return to its still.
            expect(stage.depart.mock.calls[0][1].aborted).toBe(true);
        } finally {
            stage.unregister();
        }
    }
);

test.each(["Stay here", "Escape", "Back"])(
    "%s cancels a live follower trip",
    async (action) => {
        const stage = homeTrip(false);
        try {
            host();
            await advance(500);
            expect(
                document.querySelector("[data-world-travel=live]")
            ).toBeTruthy();
            await act(async () => {
                if (action === "Escape")
                    window.dispatchEvent(
                        new KeyboardEvent("keydown", { key: "Escape" })
                    );
                else if (action === "Back")
                    window.dispatchEvent(new PopStateEvent("popstate"));
                else
                    document
                        .querySelector<HTMLButtonElement>(
                            "[data-party-call] button"
                        )
                        .click();
            });
            await advance(3000);
            expect(mockStore.answerCall).toHaveBeenCalledTimes(1);
            expect(mockRouter.push).not.toHaveBeenCalled();
            expect(stage.dispose).toHaveBeenCalledTimes(1);
            expect(stage.restore).toHaveBeenCalledTimes(1);
            expect(pendingWorldTravel()).toBeUndefined();
        } finally {
            stage.unregister();
        }
    }
);

test("a replaced Home stage cannot swallow a follower's route", async () => {
    const stage = homeTrip(false);
    host();
    await advance(500);
    expect(stage.started).toHaveBeenCalledTimes(1);
    stage.unregister();
    await advance(2499);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockStore.answerCall).not.toHaveBeenCalled();
    await advance(1);
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith(room);
    expect(mockStore.answerCall).toHaveBeenCalledTimes(1);
    expect(stage.dispose).toHaveBeenCalledTimes(1);
});

test("a cancelled Next push retries once only for the current party room", async () => {
    const stage = homeTrip(false);
    try {
        mockStore.read.mockReturnValue({
            view: { leader: false, play: mockStore.call() },
        } as any);
        mockRouter.push.mockRejectedValueOnce(new Error("Cancelled"));
        host();
        await advance(500);
        await advance(2500);
        expect(mockRouter.push.mock.calls).toEqual([[room], [room]]);
        expect(mockStore.answerCall).toHaveBeenCalledTimes(1);
    } finally {
        stage.unregister();
    }
});

test("joining an older play still offers the normal notice first", async () => {
    const stage = homeTrip(false);
    try {
        await advance(4000);
        host();
        await advance(2999);
        expect(stage.depart).not.toHaveBeenCalled();
        expect(goToExperience).not.toHaveBeenCalled();
        await advance(1);
        expect(goToExperience).toHaveBeenCalledWith(room, expect.any(Function));
    } finally {
        stage.unregister();
    }
});

test("following to a different room of the same game still changes the query", () => {
    const previous = window.location.pathname;
    window.history.replaceState(null, "", "/games/hoop3000");
    try {
        call({ href: room, title: "Hoop3000", id: "hoop3000" });
        host();
        act(() => jest.advanceTimersByTime(3000));
        expect(mockRouter.push).toHaveBeenCalledWith(room);
        expect(goToExperience).not.toHaveBeenCalled();
    } finally {
        window.history.replaceState(null, "", previous);
    }
});
