/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import { FRIENDS_EVERY_MS, useFriendsOnline } from "./friendsOnline";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const originalFetch = global.fetch;
let root: Root;
let box: HTMLDivElement;
let visibility: DocumentVisibilityState;
type Pending = {
    signal: AbortSignal;
    reply(name: string, none?: boolean): void;
    fail(): void;
};
let requests: Pending[];

function Bubble() {
    return (
        <span>
            {useFriendsOnline()
                .map((friend) => friend.name)
                .join(",")}
        </span>
    );
}

function visit(id: string, bubbles = 1) {
    const value = {
        user: { id },
        isSignedIn: !!id && id !== "anon",
    } as React.ContextType<typeof UserContext>;
    act(() =>
        root.render(
            <UserContext.Provider value={value}>
                {Array.from({ length: bubbles }, (_, i) => (
                    <Bubble key={i} />
                ))}
            </UserContext.Provider>
        )
    );
}

const wait = (ms = FRIENDS_EVERY_MS) =>
    act(() => {
        jest.advanceTimersByTime(ms);
    });

function visible(next: DocumentVisibilityState) {
    visibility = next;
    act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
    });
}

beforeEach(() => {
    jest.useFakeTimers();
    visibility = "visible";
    jest.spyOn(document, "visibilityState", "get").mockImplementation(
        () => visibility
    );
    requests = [];
    // Deliberately allow a late response even when a browser would have
    // rejected the fetch. The shared store must reject stale results too.
    global.fetch = jest.fn(
        (_url, options) =>
            new Promise<Response>((resolve, reject) => {
                requests.push({
                    signal: options.signal,
                    reply(name, none = false) {
                        const people = name ? [{ id: name, name }] : [];
                        resolve({
                            ok: true,
                            json: async () => ({ people, none }),
                        } as Response);
                    },
                    fail: () => reject(new Error("Connection lost")),
                });
            })
    );
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});

afterEach(() => {
    act(() => root.unmount());
    box.remove();
    global.fetch = originalFetch;
    jest.restoreAllMocks();
    jest.useRealTimers();
});

test("the world and Start share one poll until the last bubble leaves", async () => {
    visit("one", 2);
    expect(requests).toHaveLength(1);
    expect(global.fetch).toHaveBeenCalledWith("/api/social/online", {
        signal: requests[0].signal,
    });
    await act(async () => requests[0].reply("Ada"));
    expect(box.textContent).toBe("AdaAda");
    visit("one");
    wait(FRIENDS_EVERY_MS - 1);
    expect(requests).toHaveLength(1);
    wait(1);
    expect(requests).toHaveLength(2);
    visit("one", 2);
    wait();
    expect(requests).toHaveLength(2);
    visit("one");
    expect(requests[1].signal.aborted).toBe(false);
    await act(async () => requests[1].reply("Bea"));
    visit("one", 0);
    wait();
    expect(requests).toHaveLength(2);
    visit("one");
    expect(box.textContent).toBe("");
    expect(requests).toHaveLength(3);
});

test("the same account remounts immediately and a late reply cannot restart its old timer", async () => {
    visit("one");
    visit("one", 0);
    expect(requests[0].signal.aborted).toBe(true);
    visit("one");
    expect(requests).toHaveLength(2);
    await act(async () => requests[1].reply("Current"));
    wait(1000);
    await act(async () => requests[0].reply("Stale"));
    expect(box.textContent).toBe("Current");
    wait(FRIENDS_EVERY_MS - 1000);
    expect(requests).toHaveLength(3);
    await act(async () => requests[2].reply("Current"));
    wait(1000);
    expect(requests).toHaveLength(3);
});

test("a guest never polls and signing out or switching accounts discards the old request", async () => {
    visit("anon");
    wait();
    expect(requests).toHaveLength(0);
    visit("one");
    visit("two");
    expect(requests[0].signal.aborted).toBe(true);
    await act(async () => requests[0].reply("Somebody else"));
    expect(box.textContent).toBe("");
    await act(async () => requests[1].reply("Current"));
    expect(box.textContent).toBe("Current");
    wait();
    visit("");
    expect(requests[2].signal.aborted).toBe(true);
    expect(box.textContent).toBe("");
    visible("hidden");
    visible("visible");
    wait();
    expect(requests).toHaveLength(3);
});

test("a hidden page pauses the poll and refreshes as soon as it is visible", async () => {
    visible("hidden");
    visit("one", 2);
    wait();
    expect(requests).toHaveLength(0);
    visible("visible");
    expect(requests).toHaveLength(1);
    visible("hidden");
    expect(requests[0].signal.aborted).toBe(true);
    wait();
    expect(requests).toHaveLength(1);
    visible("visible");
    await act(async () => requests[0].fail());
    await act(async () => requests[1].reply("Ada"));
    expect(box.textContent).toBe("AdaAda");
    visible("hidden");
    wait();
    expect(requests).toHaveLength(2);
    visible("visible");
    expect(requests).toHaveLength(3);
});

test("temporary failures keep the last result, while a confirmed empty graph stops polling", async () => {
    visit("one");
    await act(async () => requests[0].reply("Ada"));
    wait();
    await act(async () => requests[1].fail());
    expect(box.textContent).toBe("Ada");
    wait();
    await act(async () => requests[2].reply("", true));
    expect(box.textContent).toBe("");
    wait();
    expect(requests).toHaveLength(3);
});
