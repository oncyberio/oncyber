/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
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
function render(changes: Partial<typeof props> = {}) {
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
    act(() =>
        root.render(
            <CardShelf {...props} list={cards.slice(0, 3)} shelf="Games" />
        )
    );
    expect(options()).toHaveLength(0);
    expect(view.querySelectorAll("[data-tile]")).toHaveLength(3);
});
