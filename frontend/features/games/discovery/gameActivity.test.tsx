/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import GameActivity from "./GameActivityView";
import {
    SteadyActivity,
    activityText,
    capacityText,
    readGamesActivity,
    type GamesActivity,
} from "./gameActivity";
import { gamePlay } from "./gamePlay";
import {
    ACTIVITY_POLL_MS,
    ACTIVITY_STALE_MS,
    useGameActivity,
} from "./useGameActivity";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const counts = (more = {}) => ({
    humans: 0,
    looking: 0,
    seats: 0,
    playing: 0,
    ...more,
});

describe("the words", () => {
    it("says who is there, and never a zero", () => {
        expect(activityText(counts({ humans: 12 }))).toBe("12 playing now");
        expect(activityText(counts({ humans: 14, looking: 2, seats: 3 }))).toBe(
            "12 playing now · 2 looking for a match · 3 seats open"
        );
        expect(activityText(counts({ humans: 1, looking: 1, seats: 1 }))).toBe(
            "1 looking for a match · 1 seat open"
        );
        expect(activityText(counts())).toBe("");
        expect(activityText(null)).toBe("");
        expect(activityText(counts({ humans: 5000 }))).toBe("999+ playing now");
    });

    it("words capacity apart", () => {
        expect(capacityText(gamePlay({ players: { min: 1, max: 8 } }))).toBe(
            "Up to 8 players"
        );
        expect(capacityText(gamePlay({ players: { min: 1, max: 1 } }))).toBe(
            "Single player"
        );
        expect(
            capacityText(
                gamePlay({ players: { min: 2, max: 2 }, partySizes: [2] })
            )
        ).toBe("2 players");
        expect(capacityText(null)).toBe("");
    });

    it("draws nothing when there is nothing to say", () => {
        const host = document.createElement("div");
        const root = createRoot(host);
        act(() => root.render(<GameActivity activity={null} />));
        expect(host.innerHTML).toBe("");
        act(() =>
            root.render(
                <GameActivity
                    activity={{ ...counts({ humans: 3 }), waiting: false }}
                    play={gamePlay({ players: { min: 1, max: 8 } })}
                />
            )
        );
        expect(host.querySelector("[data-live]").textContent).toBe(
            "3 playing now"
        );
        expect(host.textContent).toBe("3 playing nowUp to 8 players");
        act(() => root.unmount());
    });
});

it("reads the server's answer, and refuses another server's", () => {
    expect(
        readGamesActivity({
            success: true,
            games: { ace: { humans: 3, looking: -1, seats: "4" }, bad: null },
        })
    ).toEqual({ ace: counts({ humans: 3 }), bad: counts() });
    for (const bad of [
        null,
        {},
        { success: true },
        { success: true, games: [] },
    ])
        expect(readGamesActivity(bad)).toBeNull();
});

it("one person coming and going does not turn `waiting` on and off", () => {
    const steady = new SteadyActivity();
    const say = (looking: number) =>
        !!steady.next(looking < 0 ? {} : { ace: counts({ looking }) }).ace
            ?.waiting;
    // What the first answer says stands: nothing was on screen before it.
    expect(say(1)).toBe(true);
    expect([say(0), say(1), say(0), say(0)]).toEqual([true, true, true, true]);
    expect(say(0)).toBe(false);
    expect([say(1), say(0), say(1)]).toEqual([false, false, false]);
    expect(say(1)).toBe(true);
    // A game nobody is in is left out of the answer altogether.
    expect([say(-1), say(-1), say(-1)]).toEqual([true, true, false]);
});

describe("useGameActivity", () => {
    let hidden = false;
    let answer: () => any;
    const asked = jest.fn();
    let seen: GamesActivity | null;
    let root: ReturnType<typeof createRoot>;
    const Probe = ({ enabled }: { enabled: boolean }) => {
        seen = useGameActivity(enabled);
        return null;
    };
    const show = (enabled = true) =>
        act(async () => root.render(<Probe enabled={enabled} />));
    const wait = (ms: number) =>
        act(async () => {
            // In small steps, letting each answer land before the next.
            for (let left = ms; left >= 0; left -= 1000) {
                jest.advanceTimersByTime(Math.min(1000, left));
                for (let i = 0; i < 10; i++) await Promise.resolve();
            }
        });
    const ok = (games: object) => ({
        ok: true,
        status: 200,
        json: async () => ({ success: true, games }),
    });
    beforeEach(() => {
        jest.useFakeTimers();
        hidden = false;
        asked.mockClear();
        Object.defineProperty(document, "hidden", {
            configurable: true,
            get: () => hidden,
        });
        (globalThis as any).fetch = async (url: string) => {
            asked(url);
            const value = answer();
            if (value instanceof Error) throw value;
            return value;
        };
        root = createRoot(document.createElement("div"));
    });
    afterEach(() => {
        act(() => root.unmount());
        delete (globalThis as any).fetch;
        jest.useRealTimers();
    });

    it("asks every 15 seconds, only while seen and enabled", async () => {
        answer = () => ok({ ace: counts({ humans: 4 }) });
        await show(false);
        await wait(ACTIVITY_POLL_MS * 2);
        expect(asked).not.toHaveBeenCalled();
        expect(seen).toBeNull();
        await show();
        await wait(0);
        expect(asked.mock.calls[0][0]).toMatch(/\/games\/activity$/);
        expect(seen.ace.humans).toBe(4);
        await wait(ACTIVITY_POLL_MS);
        expect(asked).toHaveBeenCalledTimes(2);
        hidden = true;
        document.dispatchEvent(new Event("visibilitychange"));
        await wait(ACTIVITY_POLL_MS * 8);
        expect(asked).toHaveBeenCalledTimes(2);
        // Back in view: asked at once, with nothing old shown meanwhile.
        hidden = false;
        answer = () => ok({ ace: counts({ humans: 1 }) });
        await act(async () => {
            document.dispatchEvent(new Event("visibilitychange"));
        });
        await wait(0);
        expect(asked).toHaveBeenCalledTimes(3);
        expect(seen.ace.humans).toBe(1);
        await show(false);
        expect(seen).toBeNull();
    });

    it("says nothing on a server without the address, and asks it rarely", async () => {
        answer = () => ({ ok: false, status: 404, json: async () => ({}) });
        await show();
        await wait(3 * 60_000);
        expect(asked).toHaveBeenCalledTimes(1);
        expect(seen).toBeNull();
    });

    it("backs off while it fails, and drops counts that grew old", async () => {
        answer = () => ok({ ace: counts({ humans: 4 }) });
        await show();
        await wait(0);
        answer = () => new Error("down");
        await wait(ACTIVITY_POLL_MS);
        expect(seen.ace.humans).toBe(4);
        await wait(ACTIVITY_POLL_MS * 2 + ACTIVITY_STALE_MS);
        expect(seen).toBeNull();
        expect(asked.mock.calls.length).toBeLessThanOrEqual(4);
    });
});
