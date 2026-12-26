/** @jest-environment jsdom */
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { gamePlay } from "@features/games/discovery/gamePlay";
import { toLandingCards } from "../data";
import CardShelf from "./Shelf";

jest.mock("../components/ExperienceCard", () => ({ CoverImage: () => null }));

const cards = toLandingCards(
    Array.from({ length: 8 }, (_, id) => ({
        id: "gallery-" + id,
        headline: "Gallery " + id,
    }))
);
const props = {
    list: cards,
    shelf: "Galleries" as const,
    category: "staff" as const,
    current: cards[0],
    loading: false,
    expanded: false,
    changeCategory: jest.fn(),
    toggleGrid: jest.fn(),
    select: jest.fn(),
    launch: jest.fn(),
    move: jest.fn(),
    back: jest.fn(),
};
const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const original = window.ResizeObserver;
beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    window.ResizeObserver = class {
        observe() {}
        disconnect() {}
        unobserve() {}
    };
    document.body.append(view);
});
beforeEach(() => {
    jest.clearAllMocks();
    root = createRoot(view);
});
afterEach(() => act(() => root.unmount()));
afterAll(() => {
    window.ResizeObserver = original;
    view.remove();
});
function render(changes: Partial<ComponentProps<typeof CardShelf>> = {}) {
    act(() => root.render(<CardShelf {...props} {...changes} />));
}
const options = () => [
    ...view.querySelectorAll<HTMLButtonElement>(".gallery-options button"),
];

it("keeps the selected gallery on stage when switching layouts", () => {
    render();
    const tile = view.querySelector("[data-tile]");
    const layout = view.querySelector<HTMLButtonElement>(
        '[aria-label="Show more rows"]'
    );
    layout.click();
    expect(props.toggleGrid).toHaveBeenCalledTimes(1);
    render({ expanded: true });
    expect(view.querySelector("[data-tile]")).toBe(tile);
    expect(tile.getAttribute("aria-pressed")).toBe("true");
    expect(layout.getAttribute("aria-expanded")).toBe("true");
    expect(layout.getAttribute("aria-label")).toBe("Show one row");
    expect(props.launch).not.toHaveBeenCalled();
});

it("keeps filters accessible during loading and in empty categories", () => {
    render({ list: [], current: undefined, loading: true });
    expect(view.querySelector('[role="status"]').textContent).toContain(
        "Loading"
    );
    render({ list: [], current: undefined });
    expect(
        options()
            .find((el) => el.textContent === "Staff picks")
            .getAttribute("aria-pressed")
    ).toBe("true");
    options()
        .find((el) => el.textContent === "Latest")
        .click();
    expect(props.changeCategory).toHaveBeenCalledWith("latest");
    expect(view.querySelector(".layout-switch")).toBeNull();
});

it("keeps the three-game row free of gallery tools", () => {
    render({ list: cards.slice(0, 3), shelf: "Games" });
    expect(options()).toHaveLength(0);
    expect(view.querySelectorAll("[data-tile]")).toHaveLength(3);
    // A gallery in a mixed feed still has no rating.
    expect(view.querySelector('[data-tile] [role="img"]')).toBeNull();
});

it("says on every game's tile for how many it is", () => {
    const list = [
        { id: "solo", players: { min: 1, max: 1 } },
        { id: "party", players: { min: 1, max: 8 } },
        { id: "duel", players: { min: 2, max: 2 }, partySizes: [2] },
    ].map(({ id, ...game }) => ({
        ...cards[0],
        id,
        title: id,
        room: "game",
        href: "/games/" + id,
        play: gamePlay(game),
    }));
    render({ list, current: list[1], shelf: "Games" });
    const tiles = [...view.querySelectorAll("[data-tile]")];
    const signs = tiles.map((el) => el.querySelector(".for-how-many"));
    expect(signs.map((el) => el.textContent)).toEqual(["Solo", "1–8", "2"]);
    // Heard as a sentence, after the game's own name.
    expect(tiles.map((el) => el.getAttribute("aria-label"))).toEqual([
        "solo",
        "party",
        "duel",
    ]);
    const heard = tiles.map(
        (el) =>
            document.getElementById(el.getAttribute("aria-describedby"))
                .textContent
    );
    expect(heard).toEqual([
        "Solo. 1 player",
        "Solo or with friends. 1 to 8 players",
        "With friends. 2 players",
    ]);
});

it("keeps one rating under the selected title and leaves every tile clear", () => {
    // Covers without player metadata can still be rated.
    const list = ["park", "ball", "race"].map((slug) => ({
        ...cards[0],
        id: "game-" + slug,
        title: slug,
        room: "game",
        href: "/games/" + slug + "?match=1",
    }));
    const games = { list, current: list[1], shelf: "Games" as const };
    render(games);
    const tiles = [...view.querySelectorAll<HTMLButtonElement>("[data-tile]")];
    const score = () =>
        view.querySelector(".hero h1 + .hero-rating [role=img]");
    const ratings = {
        park: { count: 0, average: 0, distribution: [0, 0, 0, 0, 0] },
        ball: { count: 2, average: 3.5, distribution: [0, 0, 1, 1, 0] },
    };
    const start = "Starts at 5 out of 5 stars";
    expect(score().getAttribute("aria-label")).toBe(start);
    expect(view.querySelectorAll(".hero-rating")).toHaveLength(1);
    expect(view.querySelectorAll('[data-tile] [role="img"]')).toHaveLength(0);
    render({ ...games, ratings });
    expect(score().getAttribute("aria-label")).toBe("Rated 3.5 out of 5 stars");
    expect(score().querySelectorAll('path[opacity="1"]')).toHaveLength(3);
    expect(score().querySelector("path[clip-path]")).not.toBeNull();
    render({ ...games, current: list[0], ratings });
    expect(score().getAttribute("aria-label")).toBe(start);
    expect(score().querySelectorAll('path[opacity="1"]')).toHaveLength(5);
    render({ ...games, ratings });
    expect(tiles[1].getAttribute("aria-pressed")).toBe("true");
    tiles[0].click();
    expect(props.select).toHaveBeenCalledWith(list[0]);
    tiles[1].click();
    expect(props.launch).toHaveBeenCalledTimes(1);
});

it("leaves galleries free of player counts and ratings", () => {
    render();
    expect(view.querySelector(".hero-rating")).toBeNull();
    expect(view.querySelector(".for-how-many")).toBeNull();
    expect(view.querySelector(".seat")).toBeNull();
    expect(
        view.querySelector("[data-tile]").hasAttribute("aria-describedby")
    ).toBe(false);
});
