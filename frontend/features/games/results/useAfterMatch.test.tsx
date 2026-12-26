/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";

let mockGames: any[] = [];
jest.mock("@api/games/_api", () => ({
    __esModule: true,
    default: {
        reportResult: async () => ({ recorded: true }),
        leaderboard: async () => ({ entries: [] }),
        discover: async () => ({ games: mockGames }),
    },
}));
let mockParty: any = null;
let mockLocal = 0;
jest.mock("@features/controller/localPlayers", () => ({
    subscribeLocalPlayers: () => () => {},
    localPlayers: () => ({ players: Array(mockLocal) }),
}));
jest.mock("@features/party/partyLine", () => ({
    usePartyLine: () => mockParty,
}));
jest.mock("../discovery/useGameActivity", () => ({
    useGameActivity: () => null,
}));

import { resetPadState } from "../../../../games/runtime/src/pad";
import { stayPacket } from "../room/stayTogether";
import { useAfterMatch } from "./useAfterMatch";
import { useGameResults } from "./useGameResults";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const game = (id: string, title: string, max = 2) => ({
    id,
    title,
    players: { min: 1, max },
    play: {
        min: 1,
        max,
        solo: true,
        matchmaking: true,
        formats: max > 1 ? [2] : [],
    },
});
const members = [
    { id: "me", session: "s-me", name: "Ada" },
    { id: "bo", session: "s-bo", name: "Bo" },
];
const result = {
    match: "v_0123456789",
    format: "singles",
    durationSeconds: 60,
    teams: [
        { score: 2, players: [{ id: "me", name: "Ada", kind: "self" }] },
        { score: 1, players: [{ id: "bo", name: "Bo", kind: "peer" }] },
    ],
    winner: 0,
};

function mount({ inParty = false, byPad = false } = {}) {
    const went: string[] = [];
    const asked: any[] = [];
    const direct: [string, any][] = [];
    const focusGame = jest.fn();
    const room: any = {
        onDirect: null,
        sendDirect: (to: string, packet: any) => !!direct.push([to, packet]),
    };
    let after: ReturnType<typeof useAfterMatch>;
    function Page() {
        after = useAfterMatch({
            game: "hoops",
            room,
            inParty,
            go: (href) => went.push(href),
            focusGame,
            byPad,
        });
        const { card } = useGameResults({
            game: "hoops",
            fromGame: () => true,
            send: () => {},
            recorded: false,
            signedIn: () => false,
            selfName: () => "Ada",
            partyRoom: null,
            after,
        });
        return <>{card}</>;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<Page />));
    act(() =>
        after.watch.attach({
            post: () => {},
            ask: (request) => asked.push(request),
        })
    );
    const hear = (message: any) =>
        act(() => after.watch.heard({ activity: "", ...message }));
    const flush = () =>
        act(async () => {
            for (let i = 0; i < 10; i++) await Promise.resolve();
        });
    return {
        host,
        room,
        went,
        asked,
        direct,
        focusGame,
        hear,
        flush,
        get after() {
            return after;
        },
        render: () => act(() => root.render(<Page />)),
        unmount: () => (act(() => root.unmount()), host.remove()),
        /** The match ends, and the game says who won. */
        async finish(rematch: any = { table: "t1", needs: 2, endsIn: 45_000 }) {
            hear({
                phase: "ended",
                why: "finished",
                table: "t1",
                self: "me",
                members,
                ...(rematch ? { rematch } : {}),
            });
            act(() => {
                window.dispatchEvent(
                    new MessageEvent("message", {
                        data: { type: "oncyber:game:result", result },
                    })
                );
            });
            await flush();
        },
        rematch: (wants: string[], more = {}) =>
            hear({
                phase: "idle",
                rematch: {
                    table: "t1",
                    needs: 2,
                    endsIn: 40_000,
                    wants,
                    players: members,
                    ...more,
                },
            }),
        button: (name: string) =>
            Array.from(host.querySelectorAll("button")).find((one) =>
                (one.getAttribute("aria-label") || one.textContent).startsWith(
                    name
                )
            ),
        offer: (from = "s-bo", code = "ABCD1234") =>
            act(() => void room.onDirect(from, stayPacket("t1", code))),
    };
}
type Page = ReturnType<typeof mount>;
let page: Page;
const press = (name: string) => act(() => page.button(name).click());

beforeEach(() => {
    jest.useFakeTimers();
    mockParty = null;
    mockLocal = 0;
    mockGames = [game("hoops", "Hoops"), game("sky", "Sky Run")];
});
afterEach(() => {
    page.unmount();
    jest.useRealTimers();
});
const pass = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

describe("rematch", () => {
    it("is asked for, waited for and taken back on the card", async () => {
        page = mount();
        await page.finish();
        press("Rematch");
        expect(page.asked.at(-1)).toEqual({ op: "rematch", table: "t1" });
        page.rematch(["me"]);
        expect(page.button("Rematch").getAttribute("aria-pressed")).toBe(
            "true"
        );
        expect(page.host.textContent).toContain("Waiting for Bo…");
        press("Rematch");
        expect(page.asked.at(-1)).toMatchObject({ want: false });
    });

    it("says who wants one, and who is gone", async () => {
        page = mount();
        await page.finish();
        page.rematch(["bo"]);
        expect(page.host.textContent).toContain("Bo wants a rematch");
        page.rematch([], { closed: "gone", players: [] });
        expect(page.host.textContent).toContain("Bo moved on");
        expect(page.button("Rematch").disabled).toBe(true);
    });

    it("isn't there on a server or in a game without it", async () => {
        page = mount();
        await page.finish(null);
        expect(page.button("Rematch")).toBeUndefined();
        expect(page.after.rows.map((row) => row.label)).toEqual([
            "Play Sky Run",
        ]);
    });
});

describe("how long the card stays", () => {
    it("is long enough to act on, and never goes while someone is on it", async () => {
        page = mount();
        await page.finish();
        pass(15_000);
        expect(page.host.querySelector("[data-game-result]")).not.toBeNull();
        act(() => page.button("Rematch").focus());
        pass(60_000);
        expect(page.host.querySelector("[data-game-result]")).not.toBeNull();
        act(() => page.button("Rematch").blur());
        pass(20_000);
        expect(page.host.querySelector("[data-game-result]")).toBeNull();
    });

    it("waits with whoever is waiting for the other's answer", async () => {
        page = mount();
        await page.finish();
        page.rematch(["me"]);
        pass(30_000);
        expect(page.host.querySelector("[data-game-result]")).not.toBeNull();
        // The offer runs out with nobody else: so does the card.
        pass(11_000);
        pass(21_000);
        expect(page.host.querySelector("[data-game-result]")).toBeNull();
    });

    it("goes at once when the next match starts, letting go of the focus", async () => {
        page = mount();
        await page.finish();
        act(() => page.button("Rematch").focus());
        expect(page.focusGame).not.toHaveBeenCalled();
        page.hear({ phase: "playing", self: "me", table: "t2", members });
        expect(page.host.innerHTML).toBe("");
        expect(page.focusGame).toHaveBeenCalledTimes(1);
    });

    it("is as short as before when there is nobody to play again", async () => {
        mockGames = [];
        page = mount();
        act(() => {
            window.dispatchEvent(
                new MessageEvent("message", {
                    data: { type: "oncyber:game:result", result },
                })
            );
        });
        await page.flush();
        expect(page.host.querySelector("[data-page-actions]")).toBeNull();
        pass(9000);
        expect(page.host.innerHTML).toBe("");
    });
});

describe("games to try", () => {
    it("names each option and opens the selected match for a solo player", async () => {
        mockGames.push(game("star", "Star Race"));
        page = mount();
        await page.finish();
        expect(page.host.textContent).toContain("More to play");
        expect(page.button("Next game")).toBeUndefined();
        expect(page.host.querySelectorAll("img")).toHaveLength(2);
        const first = page.button("Sky Run");
        act(() => {
            first.focus();
            first.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "ArrowRight",
                    bubbles: true,
                })
            );
        });
        expect(document.activeElement).toBe(page.button("Star Race"));
        pass(30_000);
        press("Star Race");
        expect(page.went).toEqual(["/games/star?match=1"]);
    });

    it("counts local players without taking them into online matchmaking", async () => {
        mockLocal = 1;
        mockGames.push(game("one", "Alone", 1));
        page = mount();
        await page.finish();
        expect(page.host.textContent).toContain("2 players");
        expect(page.button("Alone")).toBeUndefined();
        press("Sky Run");
        expect(page.went).toEqual(["/games/sky"]);
    });

    it("never offers solo travel while the party is unresolved", async () => {
        mockParty = { supported: true, status: "connecting", view: null };
        page = mount({ inParty: true });
        await page.finish();
        expect(page.button("Sky Run")).toBeUndefined();
        expect(page.after.select("page-game-sky")).toBe(false);
        expect(page.went).toEqual([]);
    });

    it("takes the party when they lead it, and is the leader's to pick", async () => {
        const play = jest.fn(async () => {});
        const people = [
            { id: "a", name: "Ada", self: true, leader: true },
            { id: "c", name: "Cy", self: false, leader: false },
        ];
        mockParty = {
            supported: true,
            lasting: true,
            status: "connected",
            view: { id: "p", joinCode: "", leader: true, members: people },
            play,
        };
        mockGames = [
            game("hoops", "Hoops"),
            game("one", "One", 1),
            game("sky", "Sky Run"),
        ];
        page = mount({ inParty: true });
        await page.finish();
        expect(page.host.textContent).toContain("For your party");
        expect(page.button("One")).toBeUndefined();
        press("Sky Run");
        expect(play).toHaveBeenCalledWith({
            id: "sky",
            title: "Sky Run",
            href: "/games/sky",
        });
        expect(page.went).toEqual([]);
        mockParty = {
            ...mockParty,
            view: {
                ...mockParty.view,
                leader: false,
                members: [
                    { ...people[0], leader: false },
                    { ...people[1], leader: true },
                ],
            },
        };
        page.render();
        expect(page.button("Sky Run")).toBeUndefined();
        expect(page.after.select("page-game-sky")).toBe(false);
        expect(page.host.textContent).toContain("Cy picks the next game");
    });
});

describe("stay together", () => {
    const line = (view: any = null) => ({
        supported: true,
        view,
        create: jest.fn(async () => "party-1"),
        joinByCode: jest.fn(async () => {}),
        play: jest.fn(),
    });

    it("isn't offered without parties, or to people already in one", async () => {
        page = mount();
        await page.finish();
        expect(page.button("Stay together")).toBeUndefined();
        page.offer();
        expect(page.host.textContent).not.toContain("wants to stay together");
        page.unmount();
        mockParty = { ...line(), supported: false };
        page = mount();
        await page.finish();
        expect(page.button("Stay together")).toBeUndefined();
        page.unmount();
        mockParty = line();
        page = mount({ inParty: true });
        await page.finish();
        expect(page.button("Stay together")).toBeUndefined();
    });

    it("makes a party and offers its code to that match's players only", async () => {
        mockParty = line();
        page = mount();
        await page.finish();
        press("Stay together");
        await page.flush();
        expect(mockParty.create).toHaveBeenCalledTimes(1);
        expect(page.direct).toEqual([]);
        // The party is there, with its code.
        mockParty = {
            ...mockParty,
            view: {
                id: "p",
                joinCode: "WXYZ9876",
                leader: true,
                members: [{ id: "a", self: true, leader: true }],
            },
        };
        page.render();
        expect(page.direct).toEqual([["s-bo", stayPacket("t1", "WXYZ9876")]]);
        expect(page.button("Asked").disabled).toBe(true);
        page.render();
        expect(page.direct).toHaveLength(1);
    });

    it("asks before joining, and joins on a press", async () => {
        mockParty = line();
        page = mount();
        await page.finish();
        page.offer("s-stranger");
        expect(page.host.textContent).not.toContain("wants to stay");
        page.offer();
        expect(page.host.textContent).toContain("Bo wants to stay together");
        expect(mockParty.joinByCode).not.toHaveBeenCalled();
        press("Join");
        await page.flush();
        expect(mockParty.joinByCode).toHaveBeenCalledWith("ABCD1234");
        expect(page.host.textContent).toContain("You’re in their party");
    });

    it("shows the ask after the card has gone, and lets it lapse", async () => {
        mockParty = line();
        page = mount();
        await page.finish();
        pass(20_000);
        expect(page.host.innerHTML).toBe("");
        page.offer();
        expect(page.host.textContent).toContain("Bo wants to stay together");
        expect(page.after.rows.map((row) => row.label)).toContain(
            "Join their party"
        );
        pass(46_000);
        expect(page.host.innerHTML).toBe("");
    });

    it("says so when it didn't work", async () => {
        mockParty = {
            ...line(),
            create: async () => {
                throw new Error("no");
            },
            joinByCode: async () => {
                throw new Error("full");
            },
        };
        page = mount();
        await page.finish();
        press("Stay together");
        await page.flush();
        expect(page.host.textContent).toContain("Couldn’t reach them");
        expect(page.button("Stay together").disabled).toBe(false);
        page.offer();
        press("Join");
        await page.flush();
        expect(page.host.textContent).toContain("Couldn’t join that party");
    });
});

it("keeps every action in More, for a controller", async () => {
    page = mount();
    act(() => page.after.watch.requested({ op: "join", wait: true }));
    page.hear({
        phase: "gathering",
        self: "me",
        table: "t1",
        min: 2,
        max: 2,
        members: [members[0]],
    });
    expect(page.after.rows).toEqual([
        { id: "page-stop-looking", label: "Stop looking for players" },
    ]);
    act(() => void page.after.select("page-stop-looking"));
    expect(page.after.search).toBeNull();
    expect(page.after.select("photo")).toBe(false);
    await page.finish();
    expect(page.after.rows.map((row) => row.label)).toEqual([
        "Rematch",
        "Play Sky Run",
    ]);
    act(() => void page.after.select("page-game-sky"));
    expect(page.went).toEqual(["/games/sky?match=1"]);
    act(() => void page.after.select("page-rematch"));
    expect(page.asked.at(-1)).toEqual({ op: "rematch", table: "t1" });
});

describe("on a controller", () => {
    const caps = () =>
        Array.from(page.host.querySelectorAll<HTMLElement>("[data-shortcut]"));
    const name = (cap: HTMLElement) =>
        cap.querySelector("svg").getAttribute("aria-label");
    const hold = (id: string) => {
        const button = { pressed: true, value: 1 };
        (navigator as any).getGamepads = () => [
            {
                id,
                index: 0,
                mapping: "standard",
                connected: true,
                axes: [0, 0, 0, 0],
                buttons: Array.from({ length: 17 }, () => button),
            },
        ];
        act(() => void window.dispatchEvent(new Event("gamepadconnected")));
    };
    beforeEach(resetPadState);
    afterEach(() => {
        delete (navigator as any).getGamepads;
        resetPadState();
    });

    it.each([
        ["Xbox Wireless Controller (Vendor: 045e)", "A"],
        ["DualSense Wireless Controller (Vendor: 054c)", "Cross"],
    ])("shows the way to its buttons: %s", async (id, face) => {
        page = mount({ byPad: true });
        await page.finish();
        expect(caps()).toEqual([]);
        hold(id);
        // The way down here; once the focus is here, what presses. (jsdom
        // has no `:focus-within`, so the change itself can't be seen.)
        expect(caps().map(name)).toEqual(["D-pad down", face]);
        const seen = caps().filter(
            (cap) => getComputedStyle(cap).display !== "none"
        );
        expect(seen.map(name)).toEqual(["D-pad down"]);
    });

    it("shows none with nothing to press, or where the game keeps the d-pad", async () => {
        mockGames = [game("hoops", "Hoops")];
        page = mount({ byPad: true });
        await page.finish();
        hold("Xbox Wireless Controller (Vendor: 045e)");
        expect(caps()).toHaveLength(2);
        page.rematch([], { closed: "gone", players: [] });
        expect(page.button("Rematch").disabled).toBe(true);
        expect(caps()).toEqual([]);
        page.unmount();
        page = mount();
        await page.finish();
        expect(page.button("Rematch").disabled).toBe(false);
        expect(caps()).toEqual([]);
    });
});
