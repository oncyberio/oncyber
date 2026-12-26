/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import { goToExperience, goToLobby } from "@utils/experienceNavigation";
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
    read: () => ({ view: { leader: false } }),
    subscribe: () => () => {},
    call: jest.fn<PartyPlay, []>(),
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
