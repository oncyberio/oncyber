/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import PartyCompanion from "./PartyCompanion";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
}));
const mockStore = {
    view: null as any,
    call: null as any,
    listeners: new Set<() => void>(),
    setPage: jest.fn(),
    answerCall: jest.fn(),
};
jest.mock("./partyStore", () => {
    const store = {
        subscribe: (listener: () => void) => {
            mockStore.listeners.add(listener);
            return () => mockStore.listeners.delete(listener);
        },
        read: () => ({ view: mockStore.view }),
        call: () => mockStore.call,
        setPage: (page: any) => mockStore.setPage(page),
        answerCall: (id: string) => mockStore.answerCall(id),
    };
    return { partyStore: () => store, insideFrame: () => false };
});
const mockRouter = { pathname: "/games/[id]", asPath: "", push: jest.fn() };
jest.mock("next/router", () => ({ useRouter: () => mockRouter }));
const mockGo = jest.fn();
jest.mock("@utils/experienceNavigation", () => ({
    goToExperience: (href: string) => mockGo(href),
}));
jest.mock("@features/lobby/profilePhoto", () => ({
    useProfilePhoto: () => "/photo.webp",
}));

const play = "p".repeat(24);
const call = {
    id: play,
    destination: { id: "sushi", title: "Sushi rush", href: "/games/sushi" },
    href: `/games/sushi?join=${play}`,
    players: 0,
    joined: false,
};
let root: Root;
function show(user: any = {}) {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    root ??= createRoot(document.body.appendChild(document.createElement("i")));
    act(() =>
        root.render(
            <UserContext.Provider
                value={
                    {
                        // A guest's context, where `loading` never ends.
                        loading: true,
                        isAnonymous: true,
                        isAnonInitialized: true,
                        ...user,
                    } as any
                }
            >
                <PartyCompanion />
            </UserContext.Provider>
        )
    );
}
beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    Object.assign(mockRouter, { pathname: "/games/[id]", asPath: "/games/x" });
    Object.assign(mockStore, { view: null, call: null });
});
afterEach(() => {
    act(() => root.unmount());
    root = undefined;
    jest.useRealTimers();
});

test("says who a guest is and which page this is, so the party stays connected", () => {
    mockRouter.asPath = `/games/sushi?join=${play}`;
    show();
    const page = mockStore.setPage.mock.calls.at(-1)[0];
    expect(page.connects).toBe(true);
    expect(page.play).toBe(play);
    expect(page.identity.userId).toMatch(/^Anon-/);
    // Home's own connection carries it there.
    Object.assign(mockRouter, { pathname: "/", asPath: "/" });
    show();
    expect(mockStore.setPage.mock.calls.at(-1)[0]).toMatchObject({
        connects: false,
        play: undefined,
    });
});

test("waits until a member's session is there", () => {
    show({ isAnonInitialized: false });
    expect(mockStore.setPage).not.toHaveBeenCalled();
    show({
        isAnonymous: false,
        authenticated: true,
        user: { id: "ada" },
        token: "token",
    });
    expect(mockStore.setPage.mock.calls.at(-1)[0].identity).toMatchObject({
        userId: "ada",
        token: "token",
    });
});

test("members go along after a moment, and can stay", () => {
    mockStore.call = call;
    show();
    expect(document.body.textContent).toContain(
        "Your party is going to Sushi rush."
    );
    act(() => void jest.advanceTimersByTime(2900));
    expect(mockGo).not.toHaveBeenCalled();
    act(() => void jest.advanceTimersByTime(200));
    expect(mockGo).toHaveBeenCalledWith(call.href);
    expect(mockStore.answerCall).toHaveBeenCalledWith(play);
});

test("Stay here answers, and nobody is taken anywhere", () => {
    mockStore.call = call;
    show();
    const stay = [...document.querySelectorAll("button")].find(
        ({ textContent }) => textContent === "Stay here"
    );
    act(() => stay.click());
    expect(mockStore.answerCall).toHaveBeenCalledWith(play);
    expect(mockGo).not.toHaveBeenCalled();
});

test("the leader goes at once", () => {
    mockStore.call = call;
    mockStore.view = { leader: true };
    show();
    expect(mockGo).toHaveBeenCalledWith(call.href);
});
