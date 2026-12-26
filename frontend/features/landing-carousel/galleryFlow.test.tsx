/** @jest-environment jsdom */
import React from "react";
import { createRoot, Root } from "react-dom/client";
import ControllerPanel from "@features/controller/ControllerPanel";
import { setControllerPanelOpen } from "@features/controller/controllerStore";
import LandingCarouselPage from "./index";
import type { LandingCard, LandingPageProps } from "./types";

const act = (React as any).act;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const mockRouter = {
    pathname: "/",
    query: {} as Record<string, string>,
    push: jest.fn().mockResolvedValue(true),
    events: { on: jest.fn(), off: jest.fn() },
};
const mockOpenTemplate = jest.fn();
let mockTemplateCards: LandingCard[];
let mockUserData;
const mockAvatarPreload = jest.fn();
const mockFrames = new Map<number, FrameRequestCallback>();
const mockIdleCallbacks = new Map<number, IdleRequestCallback>();
let mockCallbackId = 0;

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({
        get userData() {
            return mockUserData;
        },
    }),
}));
jest.mock(
    "../lobby/LobbyRenderer",
    () => ({
        preloadLobbyRendererAvatar: (...args) => mockAvatarPreload(...args),
    }),
    { virtual: true }
);

jest.mock(
    "./console/Home",
    () =>
        ({ enterLobby, openSocial, jump, paused, warmLobby, onOutfitChange }) =>
            (
                <div data-test-console="" data-jump={jump} data-paused={paused}>
                    <button
                        data-test-change=""
                        onClick={() =>
                            onOutfitChange({
                                character: {
                                    id: "regulars-haze",
                                    url: "/haze.vrm",
                                },
                                shirt: 2,
                            })
                        }
                    >
                        Change
                    </button>
                    <button data-test-warm="" onClick={warmLobby}>
                        Warm
                    </button>
                    <button
                        data-test-party=""
                        onClick={() => openSocial("party")}
                    >
                        Party
                    </button>
                    <button
                        data-test-jump=""
                        onClick={() =>
                            enterLobby({
                                id: "selected",
                                imageUrls: ["/gallery.webp"],
                            })
                        }
                    >
                        Jump In
                    </button>
                </div>
            )
);
jest.mock("./console/SocialSession", () => ({ lobby, mode, close }) => (
    <div data-test-session="">
        {mode && (
            <button data-test-social={mode} onClick={close}>
                Close
            </button>
        )}
        {lobby?.({ sessionId: "guest-from-home" })}
    </div>
));
jest.mock("next/router", () => ({ useRouter: () => mockRouter }));
// Create shows the worlds' loading grid until its catalog arrives; it
// measures itself with a ResizeObserver, which jsdom lacks.
jest.mock("./components/LoadingGrid", () => () => (
    <div role="status" aria-label="Loading world previews" />
));
// Keep the page's dynamic-loading behavior while replacing only its expensive
// grid renderer and authenticated catalog data source below.
jest.mock("next/dynamic", () => ({
    __esModule: true,
    default: (loader) => {
        const React = require("react");
        const Component = React.lazy(loader);
        return (props) => (
            <React.Suspense fallback={null}>
                <Component {...props} />
            </React.Suspense>
        );
    },
}));
jest.mock("./hooks/useDiscovery", () => ({
    __esModule: true,
    default: (props) => ({
        filters: props.initialFilters,
        cards: props.initialFeed.cards,
        resultKey: "worlds",
        loading: false,
        hasMore: false,
        loadingMore: false,
        update: jest.fn(),
        reset: jest.fn(),
        loadMore: jest.fn(),
    }),
}));
jest.mock("./hooks/useDestinationPreviews", () => ({
    __esModule: true,
    default: (cards) => cards,
}));
jest.mock("../lobby/Lobby", () => ({
    __esModule: true,
    default: ({
        onExit,
        onReady,
        sharedSocial,
        consoleEntrance,
        consoleCard,
        consoleOutfit,
    }) => (
        <section
            data-test-lobby
            data-outfit={
                consoleOutfit &&
                consoleOutfit.character.id + "/" + consoleOutfit.shirt
            }
            data-session={sharedSocial?.sessionId}
            data-entrance={consoleEntrance}
            data-cover={consoleCard?.imageUrls[0]}
        >
            <button onClick={onExit}>Leave lobby</button>
            <button data-first-frame="" onClick={onReady}>
                Ready
            </button>
        </section>
    ),
}));
jest.mock("./components/Header", () => ({
    __esModule: true,
    default: ({ menu }) => <header>{menu}</header>,
}));
jest.mock("./components/DiscoveryHeader", () => ({
    __esModule: true,
    default: ({ templates, createControl, immersive }) => (
        <header data-catalog-filters={!!templates}>
            {!immersive && createControl}
        </header>
    ),
}));
jest.mock("./components/ExperienceCard", () => ({ CoverImage: () => null }));
jest.mock("./components/TemplateCatalog", () => ({
    __esModule: true,
    default: ({ active, onChange, query, category }) => {
        require("react").useEffect(() => {
            onChange({
                cards: mockTemplateCards,
                loading: false,
                opening: false,
                checking: false,
                error: "",
                open: mockOpenTemplate,
            });
        }, [active, onChange, query, category]);
        return <div data-catalog hidden={!active} data-query={query} />;
    },
}));
jest.mock("./components/Scene", () => ({
    __esModule: true,
    default: ({
        active,
        cards,
        creating,
        onCreate,
        onCardActivate,
        renderCard,
        viewControls,
        footerStart,
    }) => (
        <section data-scene hidden={!active}>
            {footerStart ?? (
                <button data-create aria-pressed={creating} onClick={onCreate}>
                    Create
                </button>
            )}
            {viewControls}
            {cards.map((card) => (
                <button
                    key={card.id}
                    data-card
                    onClick={() => onCardActivate(card)}
                >
                    {renderCard?.(card) || card.title}
                </button>
            ))}
        </section>
    ),
}));

const gallery = {
    id: "template-whitecube",
    room: "whitecube",
    title: "White Cube",
    href: "/studio?templateId=whitecube",
    imageUrls: ["/whitecube.jpg"],
} as LandingCard;
const props: LandingPageProps = {
    initialFilters: {
        q: "rayan",
        category: "latest",
        chain: "ethereum",
        owner: "",
        collection: "",
    },
    initialFeed: {
        cards: [{ ...gallery, id: "world", title: "Rayan's gallery" }],
        cursor: "",
        hasMore: false,
    },
    initialError: false,
};
let root: Root, container: HTMLDivElement;
async function render(
    query = mockRouter.query,
    pathname = mockRouter.pathname
) {
    mockRouter.query = query;
    mockRouter.pathname = pathname;
    await act(async () => root.render(<LandingCarouselPage {...props} />));
}
async function click(selector: string) {
    const button = container.querySelector<HTMLButtonElement>(selector);
    expect(button).not.toBeNull();
    await act(async () => button.click());
}
async function applyNavigation() {
    const [route] = mockRouter.push.mock.calls.at(-1);
    await render(route.query, route.pathname);
}
function titles() {
    return Array.from(
        container.querySelectorAll("[data-card]"),
        (card) => card.textContent
    );
}
beforeEach(() => {
    jest.clearAllMocks();
    mockRouter.pathname = "/";
    mockRouter.query = { q: "rayan", category: "latest", chain: "ethereum" };
    mockTemplateCards = [gallery];
    mockUserData = { settings: { vrm: "square" }, walletId: "test-wallet" };
    mockAvatarPreload
        .mockReset()
        .mockResolvedValue({ id: "square", url: "/square.glb" });
    mockFrames.clear();
    mockIdleCallbacks.clear();
    jest.spyOn(document, "hidden", "get").mockReturnValue(false);
    jest.spyOn(window, "requestAnimationFrame").mockImplementation(
        (callback) => {
            const id = ++mockCallbackId;
            mockFrames.set(id, callback);
            return id;
        }
    );
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
        mockFrames.delete(id);
    });
    window.requestIdleCallback = jest.fn((callback) => {
        const id = ++mockCallbackId;
        mockIdleCallbacks.set(id, callback);
        return id;
    });
    window.cancelIdleCallback = jest.fn((id) => mockIdleCallbacks.delete(id));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    jest.restoreAllMocks();
});

it.each(["button", "browser"])(
    "keeps the console and party through Jump In and %s Back without revealing the grid",
    async (exit) => {
        const media = window.matchMedia;
        window.matchMedia = jest.fn(() => ({ matches: false })) as any;
        jest.useFakeTimers();
        const visit = async (query) => {
            mockRouter.query = query;
            await act(async () =>
                root.render(
                    <LandingCarouselPage {...props} consoleGames={[]} />
                )
            );
        };
        try {
            await visit({});
            const stage = container.querySelector("[data-test-console]");
            expect(container.querySelector("[data-test-session]")).toBeNull();
            await click("[data-test-change]");
            await click("[data-test-warm]");
            expect(mockAvatarPreload).toHaveBeenLastCalledWith("/haze.vrm");
            await click("[data-test-party]");
            const session = container.querySelector("[data-test-session]");
            expect(session).not.toBeNull();
            await click('[data-test-social="party"]');
            await click("[data-test-jump]");
            expect(mockRouter.push).toHaveBeenCalledWith(
                { pathname: "/", query: { lobby: "1" } },
                undefined,
                { shallow: true, scroll: false }
            );
            await visit({ lobby: "1" });
            const room = container.querySelector("[data-test-lobby]");
            expect(room.getAttribute("data-session")).toBe("guest-from-home");
            expect(room.getAttribute("data-outfit")).toBe("regulars-haze/2");
            expect(room.getAttribute("data-entrance")).toBe("hold");
            expect(room.getAttribute("data-cover")).toBe("/gallery.webp");
            expect(container.querySelector("[data-test-console]")).toBe(stage);
            expect(stage.closest("[inert]")).not.toBeNull();
            await click("[data-first-frame]");
            expect(stage.getAttribute("data-jump")).toBe("turning");
            act(() => {
                jest.advanceTimersByTime(760);
            });
            expect(room.getAttribute("data-entrance")).toBe("release");
            act(() => {
                jest.advanceTimersByTime(300);
            });
            expect(container.querySelector("[data-test-console]")).toBe(stage);
            expect(stage.closest("[data-parked][inert]")).not.toBeNull();
            expect(stage.getAttribute("data-paused")).toBe("true");
            expect(container.querySelector("[data-test-lobby]")).toBe(room);
            expect(container.querySelector("[data-test-session]")).toBe(
                session
            );
            expect(titles()).toEqual([]);
            if (exit === "button") {
                await click("[data-test-lobby] button");
                expect(stage.closest("[data-returning][inert]")).not.toBeNull();
                expect(stage.getAttribute("data-paused")).toBe("false");
                expect(
                    container.querySelector("[data-lobby-closing]")
                ).toBeNull();
                expect(
                    container.querySelector("[data-in-lobby]")
                ).not.toBeNull();
                act(() => jest.advanceTimersByTime(350));
                expect(titles()).toEqual([]);
                expect(mockRouter.push).toHaveBeenLastCalledWith(
                    { pathname: "/", query: {} },
                    undefined,
                    { shallow: true, scroll: false }
                );
            }
            await visit({});
            expect(container.querySelector("[data-test-console]")).toBe(stage);
            expect(
                stage.closest("[inert], [data-parked], [data-returning]")
            ).toBeNull();
            expect(stage.getAttribute("data-paused")).toBe("false");
            expect(container.querySelector("[data-test-session]")).toBe(
                session
            );
            expect(container.querySelector("[data-test-lobby]")).toBeNull();
        } finally {
            window.matchMedia = media;
            jest.useRealTimers();
        }
    }
);

it.each([true, false])(
    "opens controller setup beside About and returns focus (has cards: %s)",
    async (hasCards) => {
        const initialFeed = hasCards
            ? props.initialFeed
            : { ...props.initialFeed, cards: [] };
        try {
            await act(async () =>
                root.render(
                    <>
                        <LandingCarouselPage
                            {...props}
                            initialFeed={initialFeed}
                        />
                        <ControllerPanel />
                    </>
                )
            );
            const selector =
                'button[aria-label="Controller"][aria-haspopup="dialog"]';
            const trigger =
                container.querySelector<HTMLButtonElement>(selector);
            expect(trigger.previousElementSibling?.getAttribute("href")).toBe(
                "/about"
            );
            trigger.focus();
            await click(selector);
            const panel = container.querySelector("[data-controller-panel]");
            expect(panel.querySelector("[data-controller-guide]")).toBeTruthy();
            expect(
                panel.querySelector('[aria-label="Back to More"]')
            ).toBeNull();
            await act(async () => {
                document.activeElement.dispatchEvent(
                    new KeyboardEvent("keydown", {
                        key: "Escape",
                        bubbles: true,
                    })
                );
            });
            expect(
                container.querySelector("[data-controller-panel]")
            ).toBeNull();
            expect(document.activeElement).toBe(trigger);
            expect(mockRouter.push).not.toHaveBeenCalled();
        } finally {
            await act(async () => setControllerPanelOpen(false));
        }
    }
);

it("opens the gallery catalog in one click, activates its templates, and returns to browsing in one click", async () => {
    await render();
    const browseQuery = { ...mockRouter.query };
    expect(titles()).toEqual(["Rayan's gallery"]);
    // Browsing alone loads no templates.
    expect(container.querySelector("[data-catalog]")).toBeNull();
    // Reaching for Create fetches the catalog in the background, without
    // replacing the browse cards.
    await act(async () =>
        container.querySelector<HTMLButtonElement>("#open-create").focus()
    );
    expect(titles()).toEqual(["Rayan's gallery"]);
    expect(
        container.querySelector("[data-catalog]").hasAttribute("hidden")
    ).toBe(true);
    await click("#open-create");
    expect(mockRouter.push).toHaveBeenLastCalledWith(
        { pathname: "/", query: { ...browseQuery, create: "gallery" } },
        undefined,
        { shallow: true, scroll: false }
    );
    await applyNavigation();
    expect(titles()).toEqual(["White Cube"]);
    expect(
        container.querySelector("[data-catalog]").hasAttribute("hidden")
    ).toBe(false);
    expect(
        container.querySelector('[aria-label="Search gallery templates"]')
    ).not.toBeNull();
    expect(container.textContent).not.toMatch(
        /Gaussian|Games|Videos|creation assistant/i
    );
    await click("[data-card]");
    expect(mockOpenTemplate).toHaveBeenCalledWith(gallery);
    await click("#open-create");
    expect(mockRouter.push).toHaveBeenLastCalledWith(
        { pathname: "/", query: browseQuery },
        undefined,
        { shallow: true, scroll: false }
    );
    await applyNavigation();
    expect(titles()).toEqual(["Rayan's gallery"]);
    expect(
        container.querySelector(
            '[aria-label="Search worlds, artists, and creators"]'
        )
    ).not.toBeNull();

    // Restoring the previous URL (browser Back/Forward) restores its catalog
    // context and saved template query, never the retired type chooser.
    await render({ ...browseQuery, create: "choose", templateSearch: "white" });
    expect(titles()).toEqual(["White Cube"]);
    expect(container.querySelector<HTMLInputElement>("input").value).toBe(
        "white"
    );
    await render(browseQuery);
    expect(titles()).toEqual(["Rayan's gallery"]);
});
it.each(["new-gallery", "new-splat"])(
    "keeps /studio/%s in the gallery flow and exits without reopening its route default",
    async (route) => {
        await render({}, `/studio/${route}`);
        expect(titles()).toEqual(["White Cube"]);
        await click("#open-create");
        expect(mockRouter.push.mock.calls.at(-1)[0]).toEqual({
            pathname: `/studio/${route}`,
            query: { create: "explore" },
        });
        await applyNavigation();
        expect(titles()).toEqual(["Rayan's gallery"]);
    }
);
it("can leave Create when the gallery search has no matches", async () => {
    mockTemplateCards = [];
    await render({ create: "gallery", templateSearch: "missing" });
    expect(container.textContent).toContain("No matching rooms.");
    await click("#open-create");
    await applyNavigation();
    expect(mockRouter.query.create).toBeUndefined();
    expect(titles()).toEqual(["Rayan's gallery"]);
});

it("allows Escape to leave an empty gallery search", async () => {
    mockTemplateCards = [];
    await render({ create: "gallery", templateSearch: "missing" });
    await act(async () => {
        document.body.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
    });
    await applyNavigation();
    expect(mockRouter.query.create).toBeUndefined();
    expect(titles()).toEqual(["Rayan's gallery"]);
});

it("keeps the normal gallery Create action without a separate game button", async () => {
    await render();
    expect(
        Array.from(container.querySelectorAll("button")).some(
            (button) => button.textContent === "Create game"
        )
    ).toBe(false);
    await click("#open-create");
    await applyNavigation();
    expect(mockRouter.query.create).toBe("gallery");
    expect(container.querySelectorAll("[data-game-card]")).toHaveLength(0);
});

it("enters the lobby without losing discovery filters and restores browsing with browser Back", async () => {
    await render();
    const browseQuery = { ...mockRouter.query };
    const jump = Array.from(container.querySelectorAll("button")).find(
        (button) => button.textContent.includes("Jump In")
    );
    expect(jump).toBeTruthy();
    await act(async () => jump.click());
    expect(mockRouter.push).toHaveBeenLastCalledWith(
        { pathname: "/", query: { ...browseQuery, lobby: "1" } },
        undefined,
        { shallow: true, scroll: false }
    );
    await applyNavigation();
    expect(container.querySelector("[data-test-lobby]")).not.toBeNull();
    expect(container.querySelector("main").hasAttribute("inert")).toBe(true);
    expect(
        container.querySelector(
            '[aria-label="Search worlds, artists, and creators"]'
        )
    ).toBeNull();
    await render(browseQuery);
    expect(container.querySelector("[data-test-lobby]")).toBeNull();
    expect(container.querySelector("main").hasAttribute("inert")).toBe(false);
    expect(titles()).toEqual(["Rayan's gallery"]);
});

async function paintAndIdle() {
    await act(async () => {
        for (let paint = 0; paint < 2; paint++) {
            const callbacks = [...mockFrames.values()];
            mockFrames.clear();
            callbacks.forEach((callback) => callback(performance.now()));
        }
        const callbacks = [...mockIdleCallbacks.values()];
        mockIdleCallbacks.clear();
        callbacks.forEach((callback) =>
            callback({ didTimeout: false, timeRemaining: () => 50 })
        );
    });
}

it("opens the lobby from the home page when Jump In is pressed on a not-found page", async () => {
    mockRouter.query = { slug: "no-such-space" };
    mockRouter.pathname = "/[slug]";
    await act(async () =>
        root.render(
            <LandingCarouselPage
                {...props}
                notFound={{ query: "no such space", sections: [] }}
            />
        )
    );
    await click(".jump-in");
    // A full visit to the home page: this page keeps its 404 otherwise.
    expect(mockRouter.push).toHaveBeenLastCalledWith("/?lobby=1");
    expect(container.querySelector("[data-test-lobby]")).toBeNull();
});

it("leaves the lobby's avatar alone until a visitor reaches for Jump In", async () => {
    await render();
    await paintAndIdle();
    expect(mockAvatarPreload).not.toHaveBeenCalled();
    expect(container.querySelector("[data-test-lobby]")).toBeNull();
    await act(async () =>
        container
            .querySelector(".jump-in")
            .dispatchEvent(new MouseEvent("pointerover", { bubbles: true }))
    );
    expect(mockAvatarPreload).toHaveBeenCalledTimes(1);
    expect(mockAvatarPreload).toHaveBeenCalledWith(mockUserData);
    // Warming is not entering: no lobby, no navigation.
    expect(container.querySelector("[data-test-lobby]")).toBeNull();
    expect(mockRouter.push).not.toHaveBeenCalled();
});

it("uses Jump In focus to start the avatar warm-up, once", async () => {
    await render();
    await act(async () =>
        container.querySelector<HTMLButtonElement>(".jump-in").focus()
    );
    expect(mockAvatarPreload).toHaveBeenCalledTimes(1);
    await paintAndIdle();
    expect(mockAvatarPreload).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[data-test-lobby]")).toBeNull();
});

it("warms a newly selected avatar and retries an opportunistic failure on intent", async () => {
    const reach = () =>
        act(async () => {
            const jumpIn =
                container.querySelector<HTMLButtonElement>(".jump-in");
            jumpIn.blur();
            jumpIn.focus();
        });
    await render();
    await reach();
    expect(mockAvatarPreload).toHaveBeenCalledTimes(1);
    mockAvatarPreload.mockRejectedValueOnce(
        new Error("temporary asset failure")
    );
    mockUserData = { ...mockUserData, settings: { vrm: "pepe" } };
    await render();
    await reach();
    expect(mockAvatarPreload).toHaveBeenCalledTimes(2);
    expect(mockAvatarPreload).toHaveBeenLastCalledWith(mockUserData);
    // The failed attempt does not stand in the way of the next one.
    await reach();
    expect(mockAvatarPreload).toHaveBeenCalledTimes(3);
});

it("does not warm the avatar while the document is hidden", async () => {
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(true);
    await render();
    await act(async () =>
        container.querySelector<HTMLButtonElement>(".jump-in").focus()
    );
    expect(mockAvatarPreload).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
});

it.each([{ lobby: "1" }, { lobby: "1", profile: "visitor", profileLink: "1" }])(
    "loads fresh home data on leaving a direct lobby link %o",
    async (query) => {
        jest.useFakeTimers();
        const media = window.matchMedia;
        window.matchMedia = jest.fn(() => ({ matches: false })) as any;
        try {
            await render(query);
            await click("[data-test-lobby] button");
            expect(container.querySelector("[data-in-lobby]")).not.toBeNull();
            expect(container.querySelector("[data-lobby-closing]")).toBeNull();
            expect(titles()).toEqual([]);
            await act(async () => {
                jest.advanceTimersByTime(700);
            });
            expect(mockRouter.push).toHaveBeenCalledWith(
                { pathname: "/", query: {} },
                undefined,
                { shallow: false, scroll: false }
            );
            mockRouter.query = {};
            await act(async () =>
                root.render(
                    <LandingCarouselPage {...props} consoleGames={[]} />
                )
            );
            expect(
                container.querySelector("[data-test-console]")
            ).not.toBeNull();
        } finally {
            jest.useRealTimers();
            window.matchMedia = media;
        }
    }
);
