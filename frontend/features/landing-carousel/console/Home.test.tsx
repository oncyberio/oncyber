/** @jest-environment jsdom */
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { GamesActivity } from "@features/games/discovery/gameActivity";
import type { PartyLine } from "@features/party/partyLine";
import type { LandingCard } from "../types";
import type AvatarStage from "./AvatarStage";
import Home from "./Home";
import { partyLine, partyOf, person } from "./party.fixture";
import { setHapticsEnabled } from "../../../../games/runtime/src/rumble";

let mockLine: PartyLine | null = null;
let mockActivity: GamesActivity | null = null;
let mockStage: ComponentProps<typeof AvatarStage>;
const mockReturn = jest.fn();
const mockLand = jest.fn();
jest.mock("@utils/consoleGameReturn", () => ({
    claimConsoleReturn: () => mockReturn(),
    loadReturnFigure: async () => ({ landReturnFigure: mockLand }),
}));
const mockWatch = jest.fn();
const mockMeasure = jest.fn();
const mockAround = jest.fn((_enabled: boolean) => 12);
jest.mock("@features/party/partyLine", () => ({
    usePartyLine: () => mockLine,
}));
jest.mock("@features/games/discovery/useGameActivity", () => ({
    useGameActivity: (enabled) => {
        mockWatch(enabled);
        return enabled ? mockActivity : null;
    },
}));
jest.mock("@features/lobby/useLobbyPopulation", () => ({
    useLobbyPopulation: (enabled) =>
        mockAround(enabled) && enabled ? 12 : null,
}));
jest.mock("@features/games/gamesPreview", () => ({
    gamesPreviewEnabled: () => true,
}));
jest.mock("./homePerformance", () => ({
    useHomePerformance: (...args) => mockMeasure(...args),
}));
jest.mock("./Screen", () => () => null);
jest.mock("./AvatarStage", () => (props) => {
    mockStage = props;
    return <div data-hint-here="">{props.invite?.hint}</div>;
});
jest.mock("../components/Header", () => ({ menu, search }) => (
    <header>
        {menu}
        {search}
    </header>
));
jest.mock("../components/ExperienceCard", () => ({ CoverImage: () => null }));
jest.mock("@components/InAppLink", () => ({
    __esModule: true,
    default: ({ spaceEntrance, ...props }) => (
        <a
            {...props}
            onClick={(event) => {
                event.preventDefault();
                spaceEntrance?.onStart?.();
            }}
        />
    ),
}));
jest.mock(
    "next/dynamic",
    () =>
        () =>
        ({ panel, action }) =>
            panel ? <dialog data-test-panel={panel}>{action}</dialog> : null
);

const game = (id: string, title: string, play: LandingCard["play"]) =>
    ({
        id,
        title,
        play,
        room: "game",
        href: "/games/" + id,
        imageUrls: [],
        tags: [],
        house: true,
    } as LandingCard);
/** For one, for two or four with strangers, and for four friends. */
const games = [
    game("luna-luna-1987", "Luna", {
        min: 1,
        max: 1,
        solo: true,
        matchmaking: false,
        formats: [],
    }),
    game("hoop3000", "Hoops", {
        min: 4,
        max: 4,
        solo: false,
        matchmaking: false,
        formats: [4],
    }),
    game("hotfoot", "Hotfoot", {
        min: 2,
        max: 4,
        solo: false,
        matchmaking: true,
        formats: [2, 4],
    }),
];
const gallery = {
    id: "loft",
    title: "Loft",
    href: "/loft",
    room: "loft",
    imageUrls: [],
    tags: [],
} as LandingCard;

const props: ComponentProps<typeof Home> = {
    games,
    cards: [gallery],
    galleryCategory: "staff",
    changeGalleryCategory: jest.fn(),
    setPanel: jest.fn(),
    warmLobby: jest.fn(),
    enterLobby: jest.fn(),
    openSocial: jest.fn(),
    closeSocial: jest.fn(),
    closeChat: jest.fn(),
    loading: false,
    error: false,
    retry: jest.fn(),
    hasMore: false,
    loadMore: jest.fn(),
};
const view = document.createElement("div");
let root: Root;
const render = (patch: Partial<typeof props> = {}) =>
    act(() => root.render(<Home {...props} {...patch} />));
/** What an element says, without the key it shows. */
function words(el: Element) {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll("[data-hint]").forEach((hint) => hint.remove());
    return copy.textContent;
}
const title = () => view.querySelector("h1").textContent;
const shelf = () =>
    Array.from(view.querySelectorAll("[data-tile]"), (el) =>
        el.getAttribute("aria-label")
    );
const main = () => view.querySelector<HTMLElement>("[data-launch]");
const note = () => view.querySelector<HTMLElement>(".party-note");
const tab = (name: string) =>
    act(() => {
        const button = Array.from(
            view.querySelectorAll<HTMLElement>("nav button")
        ).find((el) => words(el) === name);
        button.focus();
        button.click();
    });
const selectedTile = () =>
    view.querySelector('[data-tile][aria-pressed="true"]');
const key = (name: string) =>
    act(() => {
        document.activeElement.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: name,
                bubbles: true,
                cancelable: true,
            })
        );
    });
const sam = person("sam");
const leading = (patch = {}) =>
    partyLine({ view: partyOf([person("me", { leader: true }), sam], patch) });

beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(view);
    window.ResizeObserver ??= class {
        observe() {}
        disconnect() {}
        unobserve() {}
    };
});
beforeEach(() => {
    jest.clearAllMocks();
    mockLine = partyLine();
    mockActivity = null;
    root = createRoot(view);
});
afterEach(() => {
    act(() => root.unmount());
    jest.useRealTimers();
});
afterAll(() => view.remove());

test("the last game stays selected after a single handoff and the controls wake up", async () => {
    const finish = jest.fn(),
        overlay = document.createElement("div");
    mockReturn.mockReturnValueOnce({ game: "hotfoot", finish, overlay });
    await act(async () => {
        root.render(<Home {...props} />);
    });
    expect(mockLand).toHaveBeenCalledTimes(1);
    expect(mockLand.mock.calls[0][0]).toBe(overlay);
    expect(title()).toBe("Hotfoot");
    expect(view.querySelector("[data-console-input]")).toBeNull();
    act(() => mockLand.mock.calls[0][2]());
    expect(finish).toHaveBeenCalledTimes(1);
    expect(title()).toBe("Hotfoot");
    expect(view.querySelector("[data-console-input]")).not.toBeNull();
});

test("activating a tab puts the keyboard on its remembered thumbnail", () => {
    render({
        cards: [gallery, { ...gallery, id: "two", title: "Two", href: "/two" }],
    });
    tab("Games");
    expect(document.activeElement).toBe(selectedTile());
    key("ArrowRight");
    expect(title()).toBe("Hotfoot");
    tab("Galleries");
    expect(document.activeElement).toBe(selectedTile());
    key("ArrowRight");
    expect(title()).toBe("Two");
    tab("Games");
    expect(title()).toBe("Hotfoot");
    expect(document.activeElement).toBe(selectedTile());
    tab("Galleries");
    expect(title()).toBe("Two");
    expect(document.activeElement).toBe(selectedTile());
    key("ArrowLeft");
    expect(title()).toBe("Loft");
    expect(props.enterLobby).not.toHaveBeenCalled();
});

test("a delayed gallery list only takes focus if the user is still waiting", () => {
    render({ cards: [], loading: true });
    tab("Galleries");
    render();
    expect(document.activeElement).toBe(selectedTile());
    render({ cards: [], loading: true });
    tab("Galleries");
    const filter = view.querySelector<HTMLElement>(
        '.gallery-categories [aria-pressed="true"]'
    );
    filter.focus();
    render();
    expect(document.activeElement).toBe(filter);
});

test("only the controller changing a gallery, filter or destination gets feedback", () => {
    jest.useFakeTimers();
    const buttons = Array.from({ length: 17 }, () => ({
        pressed: false,
        value: 0,
    }));
    const motor = jest.fn(
        async (_type: string, _params: { duration: number }) => {}
    );
    const pad = {
        id: "Xbox",
        index: 0,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons,
        vibrationActuator: { playEffect: motor },
    };
    const previous = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => [pad],
    });
    function press(button: number) {
        for (const pressed of [true, false]) {
            buttons[button] = { pressed, value: Number(pressed) };
            // Let React commit the selection before the next animation frame.
            act(() => jest.advanceTimersByTime(16));
        }
    }
    const pulses = () => motor.mock.calls.map(([, params]) => params.duration);
    try {
        render();
        tab("Galleries");
        press(15); // one gallery, no change
        expect(pulses()).toEqual([]);
        render({
            cards: [
                gallery,
                { ...gallery, id: "two", title: "Two", href: "/two" },
            ],
        });
        press(15);
        expect(title()).toBe("Two");
        expect(pulses()).toEqual([22]);
        key("ArrowLeft");
        expect(title()).toBe("Loft");
        view.querySelector<HTMLElement>(
            '.gallery-categories [aria-pressed="true"]'
        ).focus();
        press(0);
        expect(pulses()).toEqual([22]);
        view.querySelector<HTMLElement>(
            '.gallery-categories [aria-label="Latest"]'
        ).focus();
        press(0);
        expect(props.changeGalleryCategory).toHaveBeenCalledWith("latest");
        expect(pulses()).toEqual([22, 22]);
        main().focus();
        press(0);
        tab("Games");
        press(15);
        expect(title()).toBe("Hotfoot");
        expect(document.activeElement).toBe(selectedTile());
        press(14);
        expect(title()).toBe("Luna");
        main().focus();
        press(0);
        expect(pulses()).toEqual([22, 22, 110, 110]);
        act(() => main().click());
        setHapticsEnabled(false, false);
        press(0);
        expect(pulses()).toEqual([22, 22, 110, 110]);
    } finally {
        setHapticsEnabled(true, false);
        if (previous) Object.defineProperty(navigator, "getGamepads", previous);
        else Reflect.deleteProperty(navigator, "getGamepads");
    }
});

test("the understated avatar confirmation expires and errors keep their own treatment", () => {
    jest.useFakeTimers();
    render();
    act(() => mockStage.onMessage("Avatar saved", "saved"));
    expect(mockStage.confirmation).toBe("Avatar saved");
    expect(view.querySelector(".notice")).toBeNull();
    act(() => jest.advanceTimersByTime(1900));
    expect(mockStage.confirmation).toBeFalsy();
    act(() => mockStage.onMessage("Couldn’t save"));
    expect(view.querySelector(".notice")?.textContent).toBe("Couldn’t save");
    expect(mockStage.confirmation).toBeFalsy();
});
test("ranks the games for whoever is here, and keeps the one on the page", () => {
    render();
    expect(shelf()).toEqual(["Luna", "Hotfoot", "Hoops"]);
    expect(title()).toBe("Luna");
    // A friend joins: what suits two comes first, and Luna stays on the page.
    mockLine = leading();
    render();
    expect(shelf()).toEqual(["Hotfoot", "Hoops", "Luna"]);
    expect(title()).toBe("Luna");
    expect(
        view
            .querySelector('[data-tile][aria-pressed="true"]')
            .getAttribute("aria-label")
    ).toBe("Luna");
    // Live counts alone move nothing any more once a game is picked.
    key("ArrowLeft");
    expect(title()).toBe("Hoops");
    mockActivity = {
        "luna-luna-1987": {
            humans: 9,
            looking: 0,
            seats: 0,
            playing: 0,
            waiting: true,
        },
    };
    render();
    expect(shelf()).toEqual(["Hotfoot", "Hoops", "Luna"]);
});

test("says who is in the game now, and asks only while games are on show", () => {
    mockActivity = {
        "luna-luna-1987": {
            humans: 3,
            looking: 0,
            seats: 0,
            playing: 0,
            waiting: false,
        },
    };
    render();
    expect(mockWatch).toHaveBeenLastCalledWith(true);
    // Apart from how many it takes, which the seats say.
    const line = view.querySelector(".hero .players");
    expect(line.textContent).toBe("3 playing now");
    expect(line.querySelector("[data-live]").textContent).toBe("3 playing now");
    tab("Galleries");
    expect(mockWatch).toHaveBeenLastCalledWith(false);
    expect(view.querySelector(".hero .players")).toBeNull();
    tab("Games");
    render({ paused: true });
    expect(mockWatch).toHaveBeenLastCalledWith(false);
});

test("the main button plays, finds a match, or visits", () => {
    render();
    expect(words(main())).toBe("Play");
    expect(main().getAttribute("href")).toBe("/games/luna-luna-1987");
    key("ArrowRight");
    expect(title()).toBe("Hotfoot");
    expect(words(main())).toBe("Find match");
    expect(main().getAttribute("href")).toBe("/games/hotfoot?match=1");
    key("ArrowRight");
    expect(words(main())).toBe("Play");
    expect(note().textContent).toBe("Needs 4 players");
    tab("Galleries");
    expect(words(main())).toBe("Visit");
    expect(note()).toBeNull();
});

test("the leader takes everyone along, and hears when that failed", async () => {
    jest.useFakeTimers();
    const line = leading();
    line.play.mockRejectedValueOnce(new Error("Too many requests, slow down."));
    mockLine = line;
    render();
    // For two there is Hotfoot. Luna is for one.
    expect(title()).toBe("Hotfoot");
    expect(words(main())).toBe("Play together");
    expect(note().textContent).toBe("1 of 2 ready");
    await act(async () => main().click());
    expect(line.play).toHaveBeenCalledWith({
        id: "hotfoot",
        title: "Hotfoot",
        href: "/games/hotfoot",
    });
    const alert = () => view.querySelector('footer [role="alert"]');
    expect(alert().textContent).toContain("Too many requests, slow down.");
    // It was about that game, and goes with it.
    key("ArrowRight");
    expect(alert()).toBeNull();
    key("ArrowLeft");
    await act(async () => main().click());
    expect(line.play).toHaveBeenCalledTimes(2);
    expect(words(main())).toBe("Starting…");
    await act(async () => main().click());
    expect(line.play).toHaveBeenCalledTimes(2);
    // Still here after a while: it can be asked again.
    act(() => jest.advanceTimersByTime(8000));
    expect(words(main())).toBe("Play together");
    key("ArrowLeft");
    expect(title()).toBe("Luna");
    expect(words(main())).toBe("Play alone");
    expect(note().textContent).toBe("Single player, you are 2");
});

test("a party preview follows the leader on Games without playing or changing readiness", () => {
    const line = partyLine({
        view: partyOf([person("sam", { leader: true }), person("me")]),
    });
    const show = (id: string) => {
        mockLine = {
            ...line,
            status: "connected",
            view: { ...line.view, previewCardId: id },
        };
        render();
    };
    show("hotfoot");
    expect(title()).toBe("Hotfoot");
    show("private-id");
    expect(title()).toBe("Hotfoot");
    show("luna-luna-1987");
    expect(title()).toBe("Luna");
    key("ArrowRight");
    const local = title();
    show("luna-luna-1987");
    expect(title()).toBe(local);
    tab("Galleries");
    show("hotfoot");
    expect(title()).toBe("Loft");
    expect(line.play).not.toHaveBeenCalled();
    expect(line.setReady).not.toHaveBeenCalled();
});

test("a member gets ready, can still play alone, and follows the others", async () => {
    const line = partyLine({
        view: partyOf([person("sam", { leader: true }), person("me")]),
    });
    mockLine = line;
    render();
    expect(words(main())).toBe("Play alone");
    expect(note().textContent).toBe("I’m ready");
    await act(async () => note().click());
    expect(line.setReady).toHaveBeenCalledWith(true);
    mockLine = {
        ...line,
        view: {
            ...line.view,
            play: {
                id: "one",
                destination: {
                    id: "hotfoot",
                    title: "Hotfoot",
                    href: "/games/hotfoot",
                },
                href: "/games/hotfoot?room=friday",
                players: 1,
                joined: false,
            },
        },
    };
    render();
    expect(words(main())).toBe("Join Hotfoot");
    expect(main().getAttribute("href")).toBe("/games/hotfoot?room=friday");
});

test("on an older lobby the leader's party goes by a trip", () => {
    mockLine = { ...leading(), lasting: false };
    render({ hosting: { id: "friday", games: true } });
    expect(words(main())).toBe("Play together");
    act(() => main().click());
    expect(props.warmLobby).toHaveBeenCalled();
    expect(props.enterLobby).toHaveBeenCalledWith(games[2], "friday");
    render({ hosting: { id: "friday", games: false } });
    expect(words(main())).toBe("Play alone");
});

test("shows the party on the stage, and a + while there is a place left", () => {
    render();
    expect(mockStage.party).toEqual([]);
    // Everyone in the lobby, until the connection knows who is not a friend.
    expect(mockStage.invite.count).toBe(12);
    render({ invitable: 4 });
    expect(mockAround).toHaveBeenLastCalledWith(false);
    expect(mockStage.invite.count).toBe(4);
    act(() => mockStage.invite.open());
    expect(props.openSocial).toHaveBeenLastCalledWith("party");
    mockLine = leading();
    render();
    expect(mockStage.party).toHaveLength(2);
    act(() => mockStage.onPerson("online-sam"));
    expect(props.openSocial).toHaveBeenLastCalledWith("party", "online-sam");
    const crowd = Array.from({ length: 7 }, (_, i) => person("p" + i));
    mockLine = partyLine({ view: partyOf([person("me"), ...crowd]) });
    render();
    expect(mockStage.invite).toBeUndefined();
    // The panel has the lobby's own link where the lobby has no parties.
    mockLine = partyLine({ supported: false });
    render();
    expect(mockStage.invite).toBeDefined();
    expect(mockStage.party).toEqual([]);
});

test("a game's seats fill with the party, and a free one opens it", () => {
    const seats = () => view.querySelector<HTMLElement>("[data-play-seats]");
    const count = (selector: string) =>
        view.querySelectorAll(".hero .seat" + selector).length;
    render();
    // Luna is for one: a seat for the visitor, and nobody to ask.
    expect([count(""), count("[data-free]")]).toEqual([1, 0]);
    expect(seats()).toBeNull();
    key("ArrowRight");
    expect(title()).toBe("Hotfoot");
    expect([count(""), count("[data-free]")]).toEqual([2, 1]);
    expect(seats().querySelector("strong").textContent).toBe("With friends");
    expect(seats().getAttribute("aria-label")).toBe(
        "With friends or in a match. 2 or 4 players. Invite friends"
    );
    act(() => seats().click());
    expect(props.openSocial).toHaveBeenLastCalledWith("party");
    mockLine = leading();
    render();
    expect([count(""), count("[data-free]")]).toEqual([3, 1]);
    expect(seats().getAttribute("aria-label")).toContain("Room for 2 more");
    // Sam has no picture, so the face is that of the avatar on the floor.
    const faces = view.querySelectorAll(".hero .seat img");
    expect(faces).toHaveLength(2);
    expect(faces[1].getAttribute("src")).toMatch(/^\/models\/regulars\//);
    // Nobody can be asked where there is no lobby to ask them in.
    mockLine = null;
    render();
    expect(seats()).toBeNull();
    expect(count("[data-free]")).toBe(0);
});

test("an eight-player game offers just one more place on Home", () => {
    render({
        games: [
            game("hotfoot", "Open", {
                min: 1,
                max: 8,
                solo: true,
                matchmaking: false,
                formats: [],
            }),
        ],
    });
    const seats = view.querySelector("[data-play-seats]");
    expect(seats.querySelectorAll(".seat")).toHaveLength(2);
    expect(seats.querySelectorAll("[data-free]")).toHaveLength(1);
    expect(seats.querySelector("strong").textContent).toBe(
        "Solo or with friends"
    );
    expect(seats.getAttribute("aria-label")).toContain("1 to 8 players");
});

test("every shortcut on the page does what it stands beside", () => {
    // Chat is present before any messages arrive.
    render();
    expect(view.querySelector("[data-console-chat]")).toBeTruthy();
    const shown = (name: string) =>
        view.querySelector(`[data-hint="${name}"]`)?.textContent;
    expect(shown("party")).toBe("P");
    key("p");
    expect(props.openSocial).toHaveBeenLastCalledWith("party");
    expect(shown("chat")).toBe("T");
    key("t");
    expect(props.openSocial).toHaveBeenLastCalledWith("chat");
    expect(shown("search")).toBe("/");
    key("/");
    expect(props.setPanel).toHaveBeenLastCalledWith("search");
    expect(shown("details")).toBe("I");
    key("i");
    expect(props.setPanel).toHaveBeenLastCalledWith("details");
    expect(shown("sections")).toBe("Q");
    key("e");
    expect(words(view.querySelector('nav [aria-pressed="true"]'))).toBe(
        "Galleries"
    );
    key("q");
    expect(words(view.querySelector('nav [aria-pressed="true"]'))).toBe(
        "Games"
    );
    expect(shown("select")).toBe("↵");
    const pressed = jest.fn((event: Event) => event.preventDefault());
    main().addEventListener("click", pressed);
    key("Enter");
    expect(pressed).toHaveBeenCalledTimes(1);
    // On the floor too, and once a key is used, even where the first thing
    // the page saw was a finger.
    const invite = view.querySelector("[data-hint-here] [data-hint]");
    expect(invite.textContent).toBe("P");
    expect(invite.getAttribute("data-device")).toBe("keyboard");
    act(() => {
        document.dispatchEvent(new Event("pointerdown"));
    });
    expect(invite.hasAttribute("data-device")).toBe(false);
});

test("Back has its key where there is somewhere to go back to", () => {
    render();
    tab("Create");
    const back = Array.from(
        view.querySelectorAll<HTMLElement>("footer button")
    ).find((el) => words(el) === "Back");
    expect(back.querySelector("[data-hint]").textContent).toBe("Esc");
    key("Escape");
    expect(title()).toBe("Luna");
});

test("measures the page while it is the one on show", () => {
    render();
    const [ref, enabled] = mockMeasure.mock.calls.at(-1);
    expect(ref.current).toBe(view.querySelector("[data-machine]"));
    expect(enabled).toBe(true);
    render({ paused: true });
    expect(mockMeasure.mock.calls.at(-1)[1]).toBe(false);
});
