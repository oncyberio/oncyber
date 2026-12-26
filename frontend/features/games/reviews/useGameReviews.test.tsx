/** @jest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import { useGameRatings } from "./useGameRatings";
import { useGameReviews } from "./useGameReviews";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
}));

const original = global.fetch;
const request = jest.fn();
let root: Root;
let state: ReturnType<typeof useGameReviews>;
let shelf: ReturnType<typeof useGameRatings>;
const score = { count: 1, average: 4, distribution: [0, 0, 0, 1, 0] };
const page = {
    summary: score,
    canWrite: true,
    reviews: [{ id: "first" }],
    own: null,
};
const ok = (data: unknown) => ({ ok: true, json: async () => data });
function delayed() {
    let finish: (value: unknown) => void;
    const promise = new Promise((resolve) => (finish = resolve));
    request.mockReturnValueOnce(promise);
    return (data: unknown) => finish(ok(data));
}
function View({ game, enabled }) {
    shelf = useGameRatings(enabled);
    state = useGameReviews(game, (rating) => shelf.updateRating(game, rating));
    return null;
}
const render = (account = "me", game = "hotfoot", enabled = false) =>
    act(async () => {
        root.render(
            <UserContext.Provider
                value={{ user: { id: account }, isSignedIn: !!account } as any}
            >
                <View game={game} enabled={enabled} />
            </UserContext.Provider>
        );
    });

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.createElement("div"));
    global.fetch = request.mockReset().mockResolvedValue(ok(page));
});
afterEach(() => {
    act(() => root.unmount());
    global.fetch = original;
});

test("a slow shelf read cannot overwrite a newer score from Details", async () => {
    const finish = delayed();
    await render("me", "hotfoot", true);
    expect(shelf.ratings.hotfoot).toEqual(score);
    await act(async () =>
        finish({ ratings: { hotfoot: { count: 0 }, hoop3000: score } })
    );
    expect(shelf.ratings).toEqual({ hotfoot: score, hoop3000: score });
    expect(request).toHaveBeenCalledTimes(2);
});

test("stale private state cannot cross games or accounts", async () => {
    const finish = delayed();
    await render();
    request.mockResolvedValueOnce(ok({ ...page, canWrite: false }));
    await render("", "hoop3000");
    await act(async () => finish({ ...page, own: { id: "mine" } }));
    expect(state.page.own).toBeNull();
    expect(state.page.canWrite).toBe(false);
    expect(await state.submit({ action: "delete" })).toBe(false);
    expect(shelf.ratings.hotfoot).toBeUndefined();
    expect(request).toHaveBeenCalledTimes(2);
});

test("later-page replies keep the thread and votes in place", async () => {
    request.mockResolvedValueOnce(ok({ ...page, next: "4:key" }));
    await render();
    request.mockResolvedValueOnce(
        ok({ ...page, reviews: [{ id: "first" }, { id: "second" }] })
    );
    await act(async () => state.more());
    expect(request.mock.calls[1][0]).toContain("cursor=4%3Akey");
    const reply = { id: "second", comments: [{ body: "Hi" }] };
    request.mockResolvedValueOnce(ok({ ok: true, review: reply }));
    await act(async () => {
        expect(
            await state.submit({
                action: "comment",
                reviewId: "second",
                body: "Hi",
            })
        ).toBe(true);
    });
    expect(state.page.reviews).toEqual([{ id: "first" }, reply]);
    expect(request).toHaveBeenCalledTimes(3);
    await act(async () => state.setSort("recent"));
    expect(request.mock.calls[3][0]).toMatch(/sort=recent$/);
    expect(state.page.reviews).toEqual(page.reviews);
});

test("double-taps and refresh failures never submit twice", async () => {
    await render();
    const finish = delayed();
    const save = () => state.submit({ action: "save", body: "", stars: 4 });
    request.mockResolvedValueOnce({ ok: false, status: 503 });
    await act(async () => {
        const one = save();
        expect(await save()).toBe(false);
        finish({ ok: true });
        expect(await one).toBe(true);
    });
    expect(state.error).toBe("refresh");
    await act(async () => state.retry());
    expect(state.error).toBeUndefined();
    expect(
        request.mock.calls.filter(([, options]) => options.method === "POST")
    ).toHaveLength(1);
});

test.each([
    [429, "limit"],
    [401, "auth"],
    [409, "conflict"],
    [503, "save"],
])("a %i keeps the draft open and reports %s", async (status, error) => {
    await render();
    request.mockResolvedValueOnce({ ok: false, status });
    await act(async () => {
        expect(
            await state.submit({ action: "save", stars: 4, body: "Test" })
        ).toBe(false);
    });
    expect(state.error).toBe(error);
    expect(state.saving).toBe(false);
    expect(state.page).toEqual(page);
});
