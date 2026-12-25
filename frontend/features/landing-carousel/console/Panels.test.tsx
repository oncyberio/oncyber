/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import ControllerHost from "@features/controller/ControllerHost";
import {
    staffPickGameCard,
    staffPickGameCards,
} from "@features/games/interface/staffPickCards";
import { toLandingCards } from "../data";
import { CatalogGrid, HomePanel } from "./Panels";
import PanelBoundary from "./PanelBoundary";
import { reportError } from "@utils/analytics";

const mockRouter = { asPath: "/", replace: jest.fn() };
jest.mock("next/router", () => ({ useRouter: () => mockRouter }));
jest.mock("@utils/analytics", () => ({ reportError: jest.fn() }));
jest.mock("../components/ExperienceCard", () => ({ CoverImage: () => null }));

const game = staffPickGameCard({
    id: "lantern-tag",
    title: "Lantern Tag",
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
    onReplay: jest.fn(),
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

function click(label: string) {
    const buttons = Array.from(view.querySelectorAll("button"));
    act(() => buttons.find((b) => b.textContent === label).click());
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
    const type = (query: string) =>
        act(() => {
            Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value"
            ).set.call(input, query);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
    const results = () =>
        Array.from(
            view.querySelectorAll("[data-match] bdi"),
            (el) => el.textContent
        );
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
    type("lantern");
    expect(results()).toEqual(["Lantern Tag"]);
    request.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
            success: true,
            games: [{ id: "lantern-tag", title: "Lantern Tag", tags: [] }],
            exhibits: [{ id: "other", headline: "Paper Lanterns" }],
        }),
    });
    await act(async () => {
        jest.advanceTimersByTime(350);
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(results()).toEqual(["Lantern Tag", "Paper Lanterns"]);
    act(() =>
        view.querySelectorAll<HTMLButtonElement>("[data-match]")[1].click()
    );
    expect(props.select).toHaveBeenCalledWith(
        expect.objectContaining({ id: "other" })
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
                click("OK");
                expect(panel.textContent).toContain("Xbox Wireless Controller");
                click("I’ve paired it");
                expect(panel.textContent).toContain("Waiting for controller");
            }
        } finally {
            delete (navigator as any).getGamepads;
        }
    }
);

test("controls switch bindings and route to saved or replay", () => {
    act(() => root.render(<HomePanel {...props} panel="controls" />));
    expect(view.textContent.indexOf("Saved")).toBeLessThan(
        view.textContent.indexOf("Browse")
    );
    expect(view.querySelector("dl").textContent).not.toContain("Save");
    expect(view.textContent).toContain("Enter");
    click("Controller");
    expect(props.setHints).toHaveBeenCalledWith(true);
    expect(view.textContent).toContain("Left stick");
    act(() => root.render(<HomePanel {...props} panel="controls" connected />));
    expect(view.querySelector("[data-controller-guide]")).toBeNull();
    expect(view.textContent).toContain("Controller connected.");
    expect(view.textContent).toContain("Left stick");
    click("Saved");
    click("Replay startup");
    expect(props.showSaved).toHaveBeenCalled();
    expect(props.onReplay).toHaveBeenCalled();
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
                    search={jest.fn()}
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
