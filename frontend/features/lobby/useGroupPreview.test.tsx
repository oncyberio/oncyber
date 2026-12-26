/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useGroupPreview } from "./useGroupPreview";

const setGroupPreview = jest.fn(),
    onHosting = jest.fn();
const group = {
    id: "party",
    ownerId: "me",
    members: [{ id: "me" }, { id: "peer" }],
};
const state = {
    status: "connected",
    sessionId: "me",
    groupsSupported: true,
    groups: [group],
    groupPreviewSupported: true,
    gameTravelSupported: true,
    setGroupPreview,
};
let root: ReturnType<typeof createRoot>;
function Harness({ cardId, inside, social }) {
    useGroupPreview(social, cardId, onHosting, inside);
    return null;
}
function render(cardId: string, changes = {}, inside = false) {
    act(() =>
        root.render(
            <Harness
                social={{ ...state, ...changes }}
                cardId={cardId}
                inside={inside}
            />
        )
    );
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    jest.useFakeTimers();
    root = createRoot(document.createElement("div"));
});
afterEach(() => {
    act(() => root.unmount());
    jest.useRealTimers();
});

test("sends settled Home picks and clears once on entering the lobby", () => {
    render("game-1");
    expect(onHosting).toHaveBeenCalledWith("party", true);
    jest.advanceTimersByTime(100);
    render("game-2");
    jest.advanceTimersByTime(250);
    render("gallery_1");
    jest.advanceTimersByTime(250);
    render("game-3");
    render("game-3", {}, true);
    jest.advanceTimersByTime(250);
    expect(setGroupPreview.mock.calls).toEqual([
        ["party", "game-2"],
        ["party", "gallery_1"],
        ["party", null],
    ]);
    expect(onHosting.mock.calls.at(-1)[0]).toBeUndefined();
});

test("older lobbies can host galleries but receive no previews or game offers", () => {
    render("game-1", {
        groupPreviewSupported: undefined,
        gameTravelSupported: false,
    });
    jest.advanceTimersByTime(300);
    expect(onHosting).toHaveBeenLastCalledWith("party", false);
    expect(setGroupPreview).not.toHaveBeenCalled();
});

test("never guesses between parties or hosts as a solo, follower or disconnected traveller", () => {
    for (const changes of [
        { groups: [group, { ...group, id: "other" }] },
        { groups: [{ ...group, members: [{ id: "me" }] }] },
        { groups: [{ ...group, ownerId: "peer" }] },
        { groups: [{ ...group, travel: { status: "preparing" } }] },
        { groupPosition: { held: true } },
        { status: "connecting" },
    ]) {
        render("gallery_1", changes);
        jest.advanceTimersByTime(300);
        expect(onHosting.mock.calls.at(-1)[0]).toBeUndefined();
    }
    expect(setGroupPreview).not.toHaveBeenCalled();
});
