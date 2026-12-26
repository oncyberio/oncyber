/** @jest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nContext } from "@components/context/I18nContext";
import {
    COMMENT_LIMIT,
    COMMENT_MAX,
    REVIEW_MAX,
    type GameReview,
    type ReviewsPage,
} from "@features/games/reviews/types";
import { useGameReviews } from "@features/games/reviews/useGameReviews";
import { translate } from "locales/language";
import { GameReviews } from "./GameReviews";

jest.mock("@features/games/reviews/useGameReviews", () => ({
    useGameReviews: jest.fn(),
}));

const view = document.createElement("div");
let root: Root;
const signIn = jest.fn();
const onSummary = jest.fn();
const submit = jest.fn(async () => true);
const setSort = jest.fn();
const more = jest.fn();
const retry = jest.fn();
const now = Date.UTC(2026, 6, 20, 10, 30);
const row: GameReview = {
    id: "test-review",
    author: { name: "blue", avatar: "/blue.jpg" },
    mine: false,
    stars: 3,
    helpful: 2,
    voted: false,
    body: "First line\n<em>second line</em>",
    createdAt: now,
    updatedAt: now,
    comments: [
        {
            id: "comment",
            author: { name: "gold", avatar: "/gold.jpg" },
            body: "A reply",
            mine: true,
            createdAt: now + 20,
        },
    ],
};
const page: ReviewsPage = {
    reviews: [row],
    summary: { average: 3, distribution: [0, 0, 1, 0, 0], count: 1 },
    own: null,
    canWrite: true,
};
const empty = {
    ...page,
    reviews: [],
    summary: { average: 0, count: 0, distribution: [0, 0, 0, 0, 0] },
};

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    document.body.appendChild(view);
    root = createRoot(view);
});
afterEach(() => {
    act(() => root.unmount());
    view.remove();
});

function render(
    state: Partial<ReturnType<typeof useGameReviews>> = {},
    spanish = false
) {
    jest.mocked(useGameReviews).mockReturnValue({
        page,
        loading: false,
        saving: false,
        error: undefined,
        sort: "helpful",
        setSort,
        submit,
        more,
        retry,
        ...state,
    });
    const section = (
        <GameReviews game="kite-tag" signIn={signIn} onSummary={onSummary} />
    );
    act(() =>
        root.render(
            spanish ? (
                <I18nContext.Provider
                    value={{
                        i18n: "es",
                        switchI18n: jest.fn(),
                        t: (key, values) =>
                            translate("es", key as string, values),
                    }}
                >
                    {section}
                </I18nContext.Provider>
            ) : (
                section
            )
        )
    );
}
function button(name: string) {
    return Array.from(view.querySelectorAll("button")).find(
        (el) =>
            (el.getAttribute("aria-label") ?? el.textContent.trim()) === name
    );
}
function click(name: string) {
    act(() => button(name).click());
}
async function send(name: string) {
    await act(async () => button(name).click());
}
function key(name: string) {
    const event = new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
    });
    act(() => {
        document.activeElement.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
}
const field = () => view.querySelector("textarea");
function type(text: string) {
    act(() => {
        Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            "value"
        ).set.call(field(), text);
        field().dispatchEvent(new Event("input", { bubbles: true }));
    });
}

test("an empty game shows its starting stars without inventing a community score or posts", () => {
    render({ page: empty });
    expect(useGameReviews).toHaveBeenCalledWith("kite-tag", onSummary);
    expect(view.textContent).toContain("No reviews yet.");
    expect(
        view.querySelector('[aria-label="Starts at 5 out of 5 stars"] svg')
    ).toBeTruthy();
    expect(view.querySelector(".review-average, article, textarea")).toBeNull();
    expect(submit).not.toHaveBeenCalled();
    expect(onSummary).not.toHaveBeenCalled();
});

test("guests read real replies, and only explicit review, vote or reply actions ask them to sign in", () => {
    const comments = [{ ...row.comments[0], mine: false }];
    render({
        page: { ...page, canWrite: false, reviews: [{ ...row, comments }] },
    });
    expect(view.textContent).not.toContain("A reply");
    click("1 reply");
    expect(view.textContent).toContain("A reply");
    expect(button("Delete reply")).toBeUndefined();
    expect(signIn).not.toHaveBeenCalled();
    click("Sign in to review");
    click("Helpful 2");
    click("Reply");
    expect(signIn).toHaveBeenCalledTimes(3);
    expect(submit).not.toHaveBeenCalled();
    expect(field()).toBeNull();
});

test("the five-star draft can submit stars alone and never changes the public count before confirmation", async () => {
    render();
    click("Write a review");
    expect(document.activeElement).toBe(button("5 out of 5 stars"));
    expect(view.querySelector(".review-average strong").textContent).toBe(
        "3.0"
    );
    expect(field().maxLength).toBe(REVIEW_MAX);
    expect(submit).not.toHaveBeenCalled();
    await send("Post review");
    expect(submit).toHaveBeenCalledWith({ action: "save", stars: 5, body: "" });
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(button("Write a review"));
});

test("arrow keys select a star, Escape leaves the editor without sending", () => {
    render();
    click("Write a review");
    key("ArrowLeft");
    expect(button("4 out of 5 stars").getAttribute("aria-checked")).toBe(
        "true"
    );
    expect(document.activeElement).toBe(button("4 out of 5 stars"));
    key("Home");
    expect(document.activeElement).toBe(button("1 out of 5 stars"));
    key("Escape");
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(button("Write a review"));
    expect(submit).not.toHaveBeenCalled();
});

test("a failed save keeps both the text and the rating, allowing a retry", async () => {
    render();
    click("Write a review");
    click("2 out of 5 stars");
    type("  A draft  ");
    submit.mockResolvedValueOnce(false);
    await send("Post review");
    render({ error: "save" });
    expect(view.querySelector('[role="alert"]').textContent).toMatch(/save/);
    expect(field().value).toBe("  A draft  ");
    render({ saving: true });
    expect(button("Post review").disabled).toBe(true);
    render();
    await send("Post review");
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenLastCalledWith({
        action: "save",
        stars: 2,
        body: "A draft",
    });
});

test("the author's pinned review appears once, cannot vote for itself, and supports editing and confirmed deletion", async () => {
    const own = { ...row, mine: true, updatedAt: now + 30 };
    render({ page: { ...page, own, reviews: [own] } });
    expect(view.querySelectorAll("article")).toHaveLength(1);
    expect(view.querySelector("time").textContent).toMatch(/^Edited/);
    expect(button("Helpful 2")).toBeUndefined();
    click("Edit review");
    expect(button("Save changes").disabled).toBe(true);
    expect(field().value).toBe(own.body);
    type("Edited review");
    await send("Save changes");
    expect(submit).toHaveBeenCalledWith({
        action: "save",
        stars: 3,
        body: "Edited review",
    });
    click("Delete review");
    click("Cancel");
    expect(submit).toHaveBeenCalledTimes(1);
    click("Delete review");
    await send("Delete");
    expect(submit).toHaveBeenLastCalledWith({ action: "delete" });
});

test("the distribution uses all ratings, while order and pagination are requested from the server", () => {
    render({
        page: {
            ...page,
            summary: { average: 4.5, count: 4, distribution: [0, 0, 1, 0, 3] },
            next: "next",
        },
    });
    expect(view.querySelector(".review-average").textContent).toContain(
        "4 reviews"
    );
    expect(
        Array.from(
            view.querySelectorAll<HTMLElement>(".review-track span"),
            (bar) => bar.style.width
        )
    ).toEqual(["75%", "0%", "25%", "0%", "0%"]);
    expect(view.querySelector("article img").getAttribute("src")).toBe(
        "/blue.jpg"
    );
    expect(view.querySelector("time").dateTime).toBe(
        new Date(now).toISOString()
    );
    expect(view.querySelector(".review-text").textContent).toBe(row.body);
    expect(view.querySelector("em")).toBeNull();
    click("Newest");
    expect(setSort).toHaveBeenCalledWith("recent");
    click("Load more");
    expect(more).toHaveBeenCalledTimes(1);
});

test("helpful votes toggle, replies require text and open the thread after posting", async () => {
    render();
    await send("Helpful 2");
    expect(submit).toHaveBeenCalledWith({
        action: "helpful",
        reviewId: row.id,
        value: true,
    });
    render({
        page: { ...page, reviews: [{ ...row, voted: true, helpful: 3 }] },
    });
    expect(button("Helpful 3").getAttribute("aria-pressed")).toBe("true");
    await send("Helpful 3");
    expect(submit).toHaveBeenLastCalledWith({
        action: "helpful",
        reviewId: row.id,
        value: false,
    });
    click("Reply");
    expect(document.activeElement).toBe(field());
    expect(field().maxLength).toBe(COMMENT_MAX);
    type("  ");
    expect(button("Post reply").disabled).toBe(true);
    type("Hello");
    await send("Post reply");
    expect(submit).toHaveBeenLastCalledWith({
        action: "comment",
        reviewId: row.id,
        body: "Hello",
    });
    expect(document.activeElement).toBe(button("Reply"));
    expect(button("1 reply").getAttribute("aria-expanded")).toBe("true");
    expect(view.querySelector(".review-thread img").getAttribute("src")).toBe(
        "/gold.jpg"
    );
    click("Delete reply");
    expect(submit).toHaveBeenCalledTimes(3);
    await send("Delete");
    expect(submit).toHaveBeenLastCalledWith({
        action: "removeComment",
        reviewId: row.id,
        commentId: "comment",
    });
});

test("full threads remain readable and don't offer a reply action", () => {
    const comments = Array.from({ length: COMMENT_LIMIT }, (_, i) => ({
        ...row.comments[0],
        id: String(i),
        mine: false,
    }));
    render({ page: { ...page, reviews: [{ ...row, comments }] } });
    expect(button("Reply")).toBeUndefined();
    click(`${COMMENT_LIMIT} replies`);
    expect(view.textContent).toContain("Reply limit reached.");
});

test("a failed read offers retry instead of an empty state, and Spanish labels translate", () => {
    render({ page: undefined, error: "load" });
    expect(view.textContent).not.toContain("No reviews yet.");
    click("Try again");
    expect(retry).toHaveBeenCalledTimes(1);
    render({}, true);
    expect(view.textContent).toContain("1 reseña");
    click("Escribir reseña");
    expect(field().placeholder).toContain("opcional");
    expect(button("5 de 5 estrellas")).toBeTruthy();
});
