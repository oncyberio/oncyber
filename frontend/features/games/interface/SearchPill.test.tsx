/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import SearchPill, { searchText } from "./SearchPill";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const search = (more = {}) => ({
    activity: "",
    count: 1,
    min: 2,
    max: 4,
    startsAt: 0,
    queued: false,
    ...more,
});

it("says how the search stands", () => {
    expect(searchText(search(), 0)).toBe("Looking for players · 1 of 2");
    // A plain countdown others brought along is not theirs to wait out.
    expect(searchText(search({ startsAt: 5000 }), 0)).toBe(
        "Looking for players · 1 of 2"
    );
    expect(searchText(search({ count: 3, startsAt: 4200 }), 0)).toBe(
        "Starting in 5 · 3 players"
    );
    expect(searchText(search({ count: 2, startsAt: 10 }), 20)).toBe(
        "Starting · 2 players"
    );
    expect(searchText(search({ queued: true, count: 0 }), 0)).toBe(
        "In line for the next match"
    );
});

it("counts down on screen, reads out only what changed, and can be left", () => {
    jest.useFakeTimers();
    jest.setSystemTime(10_000);
    const host = document.createElement("div");
    const root = createRoot(host);
    const cancel = jest.fn();
    act(() =>
        root.render(
            <SearchPill
                search={search({ count: 2, startsAt: 13_000 })}
                onCancel={cancel}
            />
        )
    );
    const shown = () => host.querySelector("[aria-hidden]").textContent;
    const spoken = () => host.querySelector('[role="status"]').textContent;
    expect(shown()).toBe("Starting in 3 · 2 players");
    const said = spoken();
    act(() => void jest.advanceTimersByTime(1250));
    expect(shown()).toBe("Starting in 2 · 2 players");
    expect(spoken()).toBe(said);
    act(() => host.querySelector("button").click());
    expect(cancel).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    jest.useRealTimers();
});
