/** @jest-environment jsdom */
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import ControllerHost from "@features/controller/ControllerHost";
import {
    staffPickGameCard,
    staffPickGameCards,
} from "@features/games/interface/staffPickCards";
import { toLandingCards } from "../data";
import { CatalogGrid, HomePanel } from "./Panels";
import PanelBoundary from "./PanelBoundary";
import { shortcuts } from "./shortcuts";
import { reportError } from "@utils/analytics";

const mockRouter = { asPath: "/", replace: jest.fn() };
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
}));
jest.mock("next/router", () => ({ useRouter: () => mockRouter }));
jest.mock("@utils/analytics", () => ({ reportError: jest.fn() }));
jest.mock("../components/ExperienceCard", () => ({ CoverImage: () => null }));

const game = staffPickGameCard({
    id: "kite-tag",
    title: "Kite Tag",
    description: "Catch the light",
    tagline: "",
    thumbnail: "",
    players: { min: 1, max: 5 },
    tags: [],
    house: true,
});
const [gallery] = toLandingCards([
    { id: "main", headline: "Sea", curator: "@Zoë" },
]);
const template = {
    ...gallery,
    id: "template-white",
    title: "White Cube",
    templateStatus: "free" as const,
    href: "/studio?templateId=white",
};
const props = {
    catalogue: [game, gallery],
    connected: false,
    hints: false,
    setHints: jest.fn(),
    current: game,
    action: "Play",
    launch: jest.fn(),
    saved: false,
    save: jest.fn(),
    select: jest.fn(),
    showSaved: jest.fn(),
    close: jest.fn(),
};

const view = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const request = jest.fn();
const writeText = jest.fn();

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(view);
    Object.defineProperty(navigator, "clipboard", { value: { writeText } });
    HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
    };
    global.fetch = request;
});
beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    root = createRoot(view);
});
afterEach(() => {
    act(() => root.unmount());
    jest.useRealTimers();
});
afterAll(() => view.remove());

/** What a button says, without the key beside it. */
function words(button: Element) {
    const copy = button.cloneNode(true) as Element;
    copy.querySelectorAll("[data-hint]").forEach((hint) => hint.remove());
    return copy.textContent;
}
function click(label: string) {
    const buttons = Array.from(view.querySelectorAll("button"));
    act(() => buttons.find((b) => words(b) === label).click());
}

function type(query: string) {
    const input = view.querySelector("input");
    act(() => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value"
        ).set.call(input, query);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

function results() {
    return Array.from(
        view.querySelectorAll("[data-match] bdi"),
        (el) => el.textContent
    );
}

test("an optional catalog failure leaves Search open and usable", () => {
    const failure = new Error("Incomplete catalog");
    function BrokenCatalog(): never {
        throw failure;
    }
    const dropCatalog = jest.fn();
    const output = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
        act(() =>
            root.render(
                <>
                    <PanelBoundary name="templates" onFailure={dropCatalog}>
                        <BrokenCatalog />
                    </PanelBoundary>
                    <HomePanel {...props} panel="search" />
                </>
            )
        );
        expect(dropCatalog).toHaveBeenCalledTimes(1);
        expect(reportError).toHaveBeenCalledWith(failure, {
            consolePanel: "templates",
        });
        expect(document.activeElement).toBe(view.querySelector("input"));
        act(() =>
            view.querySelector<HTMLButtonElement>("[data-match]").click()
        );
        expect(props.select).toHaveBeenCalledWith(game);
    } finally {
        output.mockRestore();
    }
});

test("search filters immediately, includes late templates and merges unique remote results in place", async () => {
    const render = (catalogue = props.catalogue) =>
        act(() =>
            root.render(
                <HomePanel {...props} panel="search" catalogue={catalogue} />
            )
        );
    render();
    const input = view.querySelector("input");
    expect(document.activeElement).toBe(input);
    render([
        ...props.catalogue,
        ...Array.from({ length: 50 }, (_, i) => ({
            ...gallery,
            id: "g" + i,
            href: "/gallery-" + i,
        })),
    ]);
    const suggestions = results();
    type("@");
    expect(results()).toEqual(suggestions);
    render();
    type("zoe");
    expect(results()).toEqual(["Sea"]);
    type("white");
    render([...props.catalogue, template]);
    expect(results()).toEqual(["White Cube"]);
    type("kite");
    expect(results()).toEqual(["Kite Tag"]);
    request.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
            success: true,
            games: [{ id: "kite-tag", title: "Kite Tag", tags: [] }],
            exhibits: [{ id: "other", headline: "Paper Kites" }],
        }),
    });
    await act(async () => {
        jest.advanceTimersByTime(350);
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(results()).toEqual(["Kite Tag", "Paper Kites"]);
    act(() =>
        view.querySelectorAll<HTMLButtonElement>("[data-match]")[1].click()
    );
    expect(props.select).toHaveBeenCalledWith(
        expect.objectContaining({ id: "other" })
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
});

test("filters narrow mixed results in place without rerunning a query or paging games", async () => {
    act(() => root.render(<HomePanel {...props} panel="search" />));
    const filters = Array.from(view.querySelectorAll("[data-search-filter]"));
    expect(filters.map((button) => button.textContent)).toEqual([
        "All",
        "Games",
        "Galleries",
        "Templates",
        "Staff picks",
    ]);
    expect(filters[0].getAttribute("aria-pressed")).toBe("true");
    request.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
            success: true,
            games: [{ id: "sky", title: "Sky Kites", tags: [] }],
            exhibits: [{ id: "paper", headline: "Paper Kites" }],
            hasMore: true,
            cursor: "next",
        }),
    });
    type("kite");
    click("Games");
    expect(results()).toEqual(["Kite Tag"]);
    await act(async () => {
        jest.advanceTimersByTime(350);
    });
    expect(results()).toEqual(["Kite Tag", "Sky Kites"]);
    expect(view.textContent).not.toContain("Load more");
    click("Galleries");
    expect(filters[2].getAttribute("aria-pressed")).toBe("true");
    expect(results()).toEqual(["Paper Kites"]);
    expect(view.textContent).toContain("Load more");
    click("All");
    expect(results()).toEqual(["Kite Tag", "Sky Kites", "Paper Kites"]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
});

test("templates and supplied picks search locally, excluding the popular continuation", async () => {
    act(() =>
        root.render(
            <HomePanel
                {...props}
                panel="search"
                catalogue={[...props.catalogue, template]}
                staffPicks={[game, { ...gallery, section: "popular" }]}
            />
        )
    );
    click("Templates");
    expect(results()).toEqual(["White Cube"]);
    type("kite");
    expect(results()).toEqual([]);
    click("Staff picks");
    expect(results()).toEqual(["Kite Tag"]);
    type("");
    expect(results()).toEqual(["Kite Tag"]);
    type("zoe");
    await act(async () => {
        jest.advanceTimersByTime(350);
    });
    expect(results()).toEqual([]);
    expect(request).not.toHaveBeenCalled();
    type("kite");
    act(() => {
        view.querySelector("form").dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true })
        );
    });
    expect(props.select).toHaveBeenCalledWith(game);
});

test("staff picks fetch on demand, retry, and retain only the curated page across queries", async () => {
    act(() => root.render(<HomePanel {...props} panel="search" />));
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
            success: true,
            exhibits: [{ id: "night", headline: "Night garden" }],
            games: [{ id: "star", title: "Starlight", tags: [] }],
        }),
    });
    type("night");
    click("Staff picks");
    await act(async () => {
        jest.advanceTimersByTime(350);
    });
    expect(view.querySelector('[role="alert"]')).not.toBeNull();
    click("Try again");
    await act(async () => {
        jest.advanceTimersByTime(350);
    });
    expect(results()).toEqual(["Night garden"]);
    type("starlight");
    expect(results()).toEqual(["Starlight"]);
    type("");
    expect(results()).toEqual(["Starlight", "Night garden"]);
    expect(view.textContent).not.toContain("Load more");
    click("All");
    click("Staff picks");
    await act(async () => {
        jest.advanceTimersByTime(350);
    });
    expect(request).toHaveBeenCalledTimes(2);
    for (const [url] of request.mock.calls)
        expect(url).toContain(
            "/api/exhibit?type=FETCH_ALL_EXHIBITS&isActive=staff"
        );
    expect(mockRouter.replace).not.toHaveBeenCalled();
});

test("opening a game with incomplete feed metadata still shows its details", () => {
    const [current] = staffPickGameCards([
        {
            id: "sky",
            title: "Sky",
            tags: [null, { title: "legacy" }, "arcade"],
        },
    ]);
    act(() =>
        root.render(<HomePanel {...props} panel="details" current={current} />)
    );
    expect(view.textContent).toContain("Sky");
    expect(view.textContent).toContain("arcade");
    click("Play");
    expect(props.launch).toHaveBeenCalled();
});

test("details copy the real URL and expose launch and save", async () => {
    act(() => root.render(<HomePanel {...props} panel="details" />));
    expect(view.textContent).toContain(game.description);
    click("Play");
    click("Save");
    click("Copy link");
    await act(async () => {});
    expect(props.launch).toHaveBeenCalled();
    expect(props.save).toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(window.location.origin + game.href);
    expect(view.textContent).toContain("Copied");
    // useController.ts presses it by this mark, with the key it shows.
    expect(view.querySelector("[data-save] [data-hint]").textContent).toBe(
        shortcuts.save.key
    );
});

test("details keep who is playing now apart from how many a game takes", () => {
    const render = (activity: ComponentProps<typeof HomePanel>["activity"]) =>
        act(() =>
            root.render(
                <HomePanel {...props} panel="details" activity={activity} />
            )
        );
    const line = () =>
        Array.from(view.querySelectorAll("[data-game-activity] > *"), (el) => [
            el.hasAttribute("data-live"),
            el.textContent,
        ]);
    render(null);
    expect(line()).toEqual([[false, "Up to 5 players"]]);
    render({
        "kite-tag": {
            humans: 6,
            looking: 1,
            seats: 3,
            playing: 5,
            waiting: true,
        },
    });
    expect(line()).toEqual([
        [true, "5 playing now · 1 looking for a match · 3 seats open"],
        [false, "Up to 5 players"],
    ]);
});

test("a long description can be read with keys, a short one is no stop", () => {
    const height = jest.spyOn(Element.prototype, "scrollHeight", "get");
    try {
        height.mockReturnValue(400);
        act(() => root.render(<HomePanel {...props} panel="details" />));
        const text = view.querySelector<HTMLElement>("[data-scrolls]");
        expect(text.textContent).toContain(game.description);
        expect(text.tabIndex).toBe(0);
        // The actions keep their place below it.
        expect(text.querySelector("button")).toBeNull();
        height.mockReturnValue(0);
        const current = { ...game, description: "Short" };
        act(() =>
            root.render(
                <HomePanel {...props} panel="details" current={current} />
            )
        );
        expect(view.querySelector("[data-scrolls]")).toBeNull();
        expect(view.querySelector(".reading").hasAttribute("tabindex")).toBe(
            false
        );
    } finally {
        height.mockRestore();
    }
});

test("an empty Saved page says how to fill it and leads back to Home", () => {
    const back = jest.fn();
    act(() =>
        root.render(
            <CatalogGrid
                shelf="Games"
                list={[]}
                select={props.select}
                back={back}
                saved
            />
        )
    );
    expect(view.textContent).toContain("Save a game or gallery to see it here");
    click("Explore");
    expect(back).toHaveBeenCalledTimes(1);
});

test("search opens Saved without selecting a result", () => {
    act(() => root.render(<HomePanel {...props} panel="search" />));
    act(() =>
        view.querySelector<HTMLButtonElement>(".result-status button").click()
    );
    expect(props.showSaved).toHaveBeenCalled();
    expect(props.select).not.toHaveBeenCalled();
});

test.each([false, true])(
    "Home hands off to the shared controller dialog (connected: %s)",
    (connected) => {
        const pad = { id: "Xbox", index: 0, connected, buttons: [], axes: [] };
        (navigator as any).getGamepads = () => [pad];
        try {
            act(() =>
                root.render(
                    <>
                        <ControllerHost />
                        <HomePanel
                            {...props}
                            panel="controls"
                            connected={connected}
                        />
                    </>
                )
            );
            const action = view.querySelector<HTMLButtonElement>(
                'dialog[open] button[aria-haspopup="dialog"]'
            );
            expect(action.textContent).toBe(
                connected ? "Controller settings" : "Connect a controller"
            );
            act(() => action.click());
            expect(props.close).toHaveBeenCalledTimes(1);
            expect(view.querySelector("dialog[open]")).toBeNull();
            const panel = view.querySelector("[data-controller-panel]");
            expect(panel.contains(document.activeElement)).toBe(true);
            if (connected) {
                expect(panel.textContent).toContain("Vibration");
                expect(panel.textContent).toContain("Invert look");
            } else {
                expect(panel.textContent).toContain("Create + PS");
                click("Xbox");
                click("Next");
                expect(panel.textContent).toContain("Xbox Wireless Controller");
                click("I’ve paired it");
                expect(panel.textContent).toContain("Waiting for controller");
            }
        } finally {
            delete (navigator as any).getGamepads;
        }
    }
);

test("controls keep settings without duplicating Saved or Add player or replaying startup", () => {
    act(() => root.render(<HomePanel {...props} panel="controls" />));
    expect(view.textContent).not.toContain("Saved");
    expect(view.textContent).not.toContain("Add player");
    expect(
        Array.from(view.querySelectorAll("dl > div"), (row) => [
            row.querySelector("dt").textContent,
            row.querySelector("kbd").textContent,
        ])
    ).toEqual(Object.values(shortcuts).map(({ label, key }) => [label, key]));
    click("Controller");
    expect(props.setHints).toHaveBeenCalledWith(true);
    expect(view.textContent).toContain("Left stick");
    act(() => root.render(<HomePanel {...props} panel="controls" connected />));
    expect(view.querySelector("[data-controller-guide]")).toBeNull();
    expect(view.textContent).toContain("Controller connected.");
    expect(view.textContent).toContain("Left stick");
    expect(view.textContent).not.toContain("Replay startup");
});

test("controls names match the PlayStation pad", () => {
    act(() =>
        root.render(
            <HomePanel
                {...props}
                panel="controls"
                family="playstation"
                connected
                hints
            />
        )
    );
    const labels = Object.fromEntries(
        [...view.querySelectorAll("dl > div")].map((row) => [
            row.querySelector("dt").textContent,
            row.querySelector("kbd").textContent,
        ])
    );
    expect(labels).toMatchObject({
        Select: "Cross",
        Back: "Circle",
        Details: "Square",
        Search: "Triangle",
        "Switch sections": "L1 / R1",
        Party: "Create",
        Chat: "L3",
    });
});

test.each([
    ["Templates", "Gallery templates"],
    ["Hangouts", "Hangout templates"],
] as const)(
    "the %s grid keeps the full template browser available",
    (shelf, label) => {
        act(() =>
            root.render(
                <CatalogGrid
                    shelf={shelf}
                    saved={false}
                    list={[template]}
                    select={props.select}
                    back={jest.fn()}
                />
            )
        );
        expect(view.querySelector("h2").textContent).toBe(label);
        expect(view.querySelector("a").getAttribute("href")).toBe(
            "/?create=gallery"
        );
        act(() => view.querySelector<HTMLButtonElement>(".entry").click());
        expect(props.select).toHaveBeenCalledWith(template);
    }
);

test("Home games keep Play in reach and offer guests the account flow from reviews", async () => {
    const signIn = jest.fn();
    const updateRating = jest.fn();
    const current = { ...game, id: "game-hotfoot", href: "/games/hotfoot" };
    const summary = { count: 0, average: 0, distribution: [0, 0, 0, 0, 0] };
    request.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
            summary,
            reviews: [],
            own: null,
            canWrite: false,
        }),
    });
    await act(async () => {
        root.render(
            <HomePanel
                {...props}
                panel="details"
                current={current}
                signIn={signIn}
                updateRating={updateRating}
            />
        );
    });
    expect(updateRating).toHaveBeenCalledWith("hotfoot", summary);
    expect(view.querySelector(".reading [data-game-reviews]")).not.toBeNull();
    expect(document.activeElement).toBe(view.querySelector("[data-primary]"));
    click("Sign in to review");
    expect(props.close).toHaveBeenCalled();
    expect(signIn).toHaveBeenCalled();
});
