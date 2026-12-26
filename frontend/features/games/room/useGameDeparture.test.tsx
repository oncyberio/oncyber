/** @jest-environment jsdom */
import React, { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LEAVE_FORCE_MS, useGameDeparture } from "./useGameDeparture";
import { followPartyReturn } from "@features/party/partyLine";
import { partyLeavePacket } from "./gamePartyLeave";
import * as consoleReturn from "@utils/consoleGameReturn";
const { claimConsoleReturn } = consoleReturn;

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ user: { id: "player" } }),
}));
const mockFigure = jest.fn();
jest.mock("@features/landing-carousel/console/returnFigure", () => ({
    prepareReturnFigure: (...args) => mockFigure(...args),
}));

const mockReplace = jest.fn();
jest.mock("next/router", () => ({
    useRouter: () => ({ replace: mockReplace }),
}));
const mockBack = jest.fn(() => false);
jest.mock("@utils/lobbyDestinationBridge", () => ({
    requestLobbyDestinationBack: () => mockBack(),
}));
const replace = mockReplace;
const back = mockBack;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLElement;
const render = (element: React.ReactElement) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(element));
};
const find = (text: string) =>
    [...container.querySelectorAll("button, span, p")].find(
        (node) => node.textContent === text
    ) as HTMLElement | undefined;
const screen = {
    getByText(text: string) {
        const node = find(text);
        if (!node) throw new Error(`no "${text}" in ${container.innerHTML}`);
        return node;
    },
    queryByText: (text: string) => find(text) ?? null,
};
const fireEvent = {
    click: (node: HTMLElement) => act(() => node.click()),
};

const view = {
    cameraOffset: { x: 0, y: 2.3, z: 4.8 },
    cameraTargetOffset: { x: 0, y: 1.25, z: 0 },
    avatarRotation: 0,
    avatarHeight: 1.75,
    fov: 50,
};

function mount(inParty = true, ready = true) {
    const posted: any[] = [];
    const relayed: unknown[] = [];
    const gameWindow = { postMessage: (message: any) => posted.push(message) };
    const frame = createRef<HTMLIFrameElement>();
    (frame as any).current = { contentWindow: gameWindow, focus: jest.fn() };
    const room: any = { relay: (data: unknown) => (relayed.push(data), true) };
    let api: ReturnType<typeof useGameDeparture>;
    function Page() {
        api = useGameDeparture({
            game: "ace",
            frame,
            // GamePage's postGame: the kind, in the form the game speaks.
            post: (kind, data = {}) =>
                gameWindow.postMessage({ type: `ace:${kind}`, ...data }),
            ready,
            room,
            inParty,
            name: "Ada",
        });
        return (
            <>
                {api.offer}
                {api.leaving && <p>leaving</p>}
            </>
        );
    }
    render(<Page />);
    const fromGame = (kind: string, data = {}, prefix = "ace:") =>
        act(() => {
            window.dispatchEvent(
                new MessageEvent("message", {
                    data: { type: prefix + kind, ...data },
                    origin: "null",
                    source: gameWindow as any,
                })
            );
        });
    return { posted, relayed, fromGame, api: () => api };
}

beforeEach(() => {
    jest.useFakeTimers();
    mockFigure.mockReset().mockResolvedValue(undefined);
    replace.mockClear();
    back.mockReset().mockReturnValue(false);
});
afterEach(() => {
    act(() => root?.unmount());
    claimConsoleReturn()?.finish();
    container?.remove();
    jest.useRealTimers();
});

test("warm only the return module after entry has settled and the browser is idle", () => {
    const load = jest
        .spyOn(consoleReturn, "loadReturnFigure")
        .mockResolvedValue(null);
    const original = window.requestIdleCallback;
    const idle = jest.fn((_callback: IdleRequestCallback) => 5);
    try {
        window.requestIdleCallback = idle;
        mount(false);
        jest.advanceTimersByTime(1499);
        expect(idle).not.toHaveBeenCalled();
        jest.advanceTimersByTime(1);
        expect(load).not.toHaveBeenCalled();
        const [callback] = idle.mock.calls[0];
        callback({} as IdleDeadline);
        expect(load).toHaveBeenCalledTimes(1);
        expect(mockFigure).not.toHaveBeenCalled();
    } finally {
        window.requestIdleCallback = original;
        load.mockRestore();
    }
});

test("leaving tells the party, asks the game for its last frame, then returns to console home", async () => {
    const { posted, relayed, fromGame, api } = mount();
    act(() => api().leave());
    expect(screen.getByText("leaving")).toBeTruthy();
    expect(relayed).toEqual([partyLeavePacket("Ada")]);
    expect(posted).toEqual([{ type: "ace:departure", reason: "self" }]);
    expect(replace).not.toHaveBeenCalled();
    fromGame("departure-staging");
    fromGame("departure-ready", { view });
    await act(async () => {});
    expect(replace).toHaveBeenCalledWith("/");
    const shot = claimConsoleReturn();
    expect(shot.game).toBe("ace");
    expect(shot.view).toMatchObject({ ...view, avatarTravelPose: "idle" });
    expect(mockFigure).toHaveBeenCalledWith(
        shot.view,
        shot.overlay,
        expect.any(AbortSignal),
        { user: { id: "player" } }
    );
    shot.finish();
    // Leaving twice changes nothing.
    act(() => api().leave());
    expect(posted).toHaveLength(1);
    expect(relayed).toHaveLength(1);
});

test("a contract game's answer is read in the contract's form", async () => {
    const { fromGame, api } = mount(false);
    act(() => api().leave());
    fromGame("departure-staging", {}, "oncyber:game:");
    fromGame("departure-ready", { view }, "oncyber:game:");
    await act(async () => {});
    expect(replace).toHaveBeenCalledWith("/");
});

test("in a lobby trip the bridge asks for the view and goes back itself", async () => {
    back.mockReturnValue(true);
    const { posted, fromGame, api } = mount(false);
    act(() => api().leave());
    expect(posted).toEqual([]);
    // What registerLobbyDestinationEntry's `depart` gets.
    const staged = api().depart();
    expect(posted).toEqual([{ type: "ace:departure", reason: "self" }]);
    fromGame("departure-ready", { view });
    await expect(staged).resolves.toMatchObject({
        fov: 50,
        avatarTravelPose: "idle",
        cameraMode: "third-person",
    });
    expect(replace).not.toHaveBeenCalled();
});

test("a member leaving offers the others to follow", async () => {
    const { posted, relayed, fromGame, api } = mount();
    expect(api().relayed("peer-1", { t: "serve" })).toBe(false);
    act(() => void api().relayed("peer-1", partyLeavePacket("Bo")));
    expect(screen.getByText("Bo is heading back to the lobby.")).toBeTruthy();
    fireEvent.click(screen.getByText("Follow"));
    expect(posted).toEqual([{ type: "ace:departure", reason: "party" }]);
    expect(screen.queryByText("Follow")).toBeNull();
    // The follower's own notice lets the rest of the party follow in turn.
    expect(relayed).toEqual([partyLeavePacket("Ada")]);
    fromGame("departure-ready", { view });
    await act(async () => {});
    expect(replace).toHaveBeenCalledWith("/");
});

test.each(["resume", "unmount"])(
    "a %s while preparing stops the render and route",
    async (reason) => {
        mockFigure.mockReturnValue(new Promise(() => {}));
        const { api, fromGame } = mount(false);
        act(() => api().leave());
        fromGame("departure-ready", { view });
        await act(async () => {});
        const [, layer, signal] = mockFigure.mock.calls[0];
        expect(layer.isConnected).toBe(true);
        expect(layer.style.opacity).toBe("0");
        if (reason === "resume") fromGame("departure-resumed");
        else {
            act(() => root.unmount());
            root = undefined;
        }
        await act(async () => void jest.advanceTimersByTime(5000));
        expect(signal.aborted).toBe(true);
        expect(layer.isConnected).toBe(false);
        expect(replace).not.toHaveBeenCalled();
    }
);

test("a game without a matching shot goes straight Home", async () => {
    const { api, fromGame } = mount(false);
    act(() => api().leave());
    fromGame("departure-ready", { view: { ...view, fov: NaN } });
    await act(async () => {});
    expect(replace).toHaveBeenCalledWith("/");
    expect(mockFigure).not.toHaveBeenCalled();
    expect(claimConsoleReturn()).toBeUndefined();
});

test("staying dismisses the offer, and it lapses by itself", () => {
    const { posted, api } = mount();
    act(() => void api().relayed("peer-1", partyLeavePacket("Bo")));
    fireEvent.click(screen.getByText("Stay"));
    expect(screen.queryByText("Follow")).toBeNull();
    act(() => void api().relayed("peer-2", partyLeavePacket("Cy")));
    expect(screen.getByText("Cy is heading back to the lobby.")).toBeTruthy();
    act(() => void jest.advanceTimersByTime(30_000));
    expect(screen.queryByText("Follow")).toBeNull();
    expect(posted).toEqual([]);
});

test("messages that are not the game's are ignored", async () => {
    const { api } = mount(false);
    act(() => api().leave());
    act(() => {
        window.dispatchEvent(
            new MessageEvent("message", {
                data: { type: "ace:departure-ready", view },
                origin: "http://evil.example",
            })
        );
    });
    await act(async () => {});
    expect(replace).not.toHaveBeenCalled();
});

// The game's last frame is the avatar alone on black: no trip may end there.
describe("a trip that does not happen", () => {
    const real = window.location;
    const hardReplace = jest.fn();
    beforeEach(() => {
        hardReplace.mockClear();
        replace.mockReset();
        delete (window as any).location;
        (window as any).location = { ...real, replace: hardReplace };
    });
    afterEach(() => {
        replace.mockReset();
        (window as any).location = real;
    });

    test("a route change that never answers is made by the browser", async () => {
        replace.mockReturnValue(new Promise(() => {}));
        const { fromGame, api } = mount(false);
        act(() => api().leave());
        fromGame("departure-ready", { view });
        await act(async () => {});
        expect(replace).toHaveBeenCalledWith("/");
        act(() => void jest.advanceTimersByTime(LEAVE_FORCE_MS - 1));
        expect(hardReplace).not.toHaveBeenCalled();
        act(() => void jest.advanceTimersByTime(1));
        expect(hardReplace).toHaveBeenCalledWith("/");
    });

    test("the visitor can leave before the game draws its first frame", async () => {
        const { posted, api } = mount(false, false);
        act(() => api().leave());
        await act(async () => {});
        expect(posted).toEqual([]);
        expect(replace).toHaveBeenCalledWith("/");
    });

    test("an aborted navigation can resolve false instead of throwing", async () => {
        replace.mockResolvedValue(false);
        const { posted, fromGame, api } = mount(false);
        act(() => api().leave());
        fromGame("departure-ready", { view });
        await act(async () => {});
        act(() => void jest.advanceTimersByTime(0));
        expect(posted.at(-1).type).toBe("ace:departure-cancelled");
        expect(screen.queryByText("leaving")).toBeNull();
    });

    test("a page that went away forces nothing", async () => {
        replace.mockReturnValue(new Promise(() => {}));
        const { fromGame, api } = mount(false);
        act(() => api().leave());
        fromGame("departure-ready", { view });
        await act(async () => {});
        act(() => root?.unmount());
        root = undefined;
        act(() => void jest.advanceTimersByTime(LEAVE_FORCE_MS * 2));
        expect(hardReplace).not.toHaveBeenCalled();
    });

    test("a game that takes its last frame back gets the page's controls back", async () => {
        replace.mockReturnValue(new Promise(() => {}));
        const { posted, fromGame, api } = mount(false);
        act(() => api().leave());
        fromGame("departure-ready", { view });
        await act(async () => {});
        expect(screen.getByText("leaving")).toBeTruthy();
        // Held too long: the game is playing again and says so.
        fromGame("departure-resumed");
        expect(screen.queryByText("leaving")).toBeNull();
        // Nothing is forced afterwards, and the visitor can leave again.
        act(() => void jest.advanceTimersByTime(LEAVE_FORCE_MS * 2));
        expect(hardReplace).not.toHaveBeenCalled();
        act(() => api().leave());
        expect(screen.getByText("leaving")).toBeTruthy();
        expect(posted.map((m) => m.type)).toEqual([
            "ace:departure",
            "ace:departure",
        ]);
    });

    test("a game that resumes while staging is not followed by a trip", async () => {
        const { fromGame, api } = mount(false);
        act(() => api().leave());
        fromGame("departure-staging");
        fromGame("departure-resumed");
        await act(async () => {});
        expect(replace).not.toHaveBeenCalled();
        expect(screen.queryByText("leaving")).toBeNull();
        act(() => void jest.advanceTimersByTime(LEAVE_FORCE_MS * 2));
        expect(hardReplace).not.toHaveBeenCalled();
    });

    test("a route change given up for one that keeps this page calls the trip off", async () => {
        replace.mockReturnValue(Promise.reject(new Error("Route Cancelled")));
        const { posted, fromGame, api } = mount(false);
        act(() => api().leave());
        fromGame("departure-ready", { view });
        await act(async () => {});
        await act(async () => void jest.advanceTimersByTime(0));
        expect(posted.map((m) => m.type)).toEqual([
            "ace:departure",
            "ace:departure-cancelled",
        ]);
        expect(claimConsoleReturn()).toBeUndefined();
        expect(document.querySelector("[data-console-return]")).toBeNull();
        expect(screen.queryByText("leaving")).toBeNull();
        act(() => void jest.advanceTimersByTime(LEAVE_FORCE_MS * 2));
        expect(hardReplace).not.toHaveBeenCalled();
    });

    test("a route change given up for one that takes the page away changes nothing", async () => {
        replace.mockReturnValue(Promise.reject(new Error("Route Cancelled")));
        const { posted, fromGame, api } = mount(false);
        act(() => api().leave());
        fromGame("departure-ready", { view });
        await act(async () => {});
        act(() => root?.unmount());
        root = undefined;
        await act(async () => void jest.advanceTimersByTime(0));
        expect(posted.map((m) => m.type)).toEqual(["ace:departure"]);
    });
});

test.each(["lobby", "home"] as const)(
    "a party return stages the same departure to %s without echoing a leave offer",
    async (target) => {
        const { posted, relayed, fromGame } = mount();
        act(() => {
            expect(followPartyReturn(target)).toBe(true);
        });
        expect(relayed).toHaveLength(0);
        expect(posted).toEqual([{ type: "ace:departure", reason: "party" }]);
        fromGame("departure-ready", { view });
        await act(async () => {});
        expect(replace).toHaveBeenCalledWith(
            target === "home" ? "/" : "/?lobby=1"
        );
        expect(mockFigure).toHaveBeenCalledTimes(target === "home" ? 1 : 0);
    }
);
