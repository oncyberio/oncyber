/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import Router from "next/router";
import type { PartyLine, PartyPerson } from "@features/party/partyLine";
import { soundStore } from "@features/games/contract/gameAudio";
import ControllerHost from "@features/controller/ControllerHost";
import {
    oncyberMenuOpen,
    openOncyberMenu,
} from "@features/controller/controllerStore";
import { goToExperience } from "@utils/experienceNavigation";
import { resetPadState } from "../../../games/runtime/src/pad";
import { useMenuPlace, type MenuPlace } from "./menuPlace";
import { partyState } from "./PartyPage";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let mockLine: PartyLine | null = null;
jest.mock("@features/party/partyLine", () => ({
    usePartyLine: () => mockLine,
}));
const mockRoute = new Set<(url: string) => void>();
jest.mock("next/router", () => ({
    __esModule: true,
    default: {
        push: jest.fn(),
        events: {
            on: (_: string, listener: any) => mockRoute.add(listener),
            off: (_: string, listener: any) => mockRoute.delete(listener),
        },
    },
}));
jest.mock("@utils/experienceNavigation", () => ({ goToExperience: jest.fn() }));
let mockTrip = false;
jest.mock("@utils/lobbyDestinationBridge", () => ({
    isLobbyDestination: () => mockTrip,
}));
jest.mock(
    "@features/social/FriendsPanel",
    () =>
        function FriendsPanel({ onClose }: { onClose(): void }) {
            return (
                <div role="dialog" aria-modal="true" data-friends-panel="">
                    <button onClick={onClose}>Close friends</button>
                </div>
            );
        }
);

const person = (id: string, more: Partial<PartyPerson> = {}): PartyPerson => ({
    id,
    name: id[0].toUpperCase() + id.slice(1),
    avatar: "",
    vrmUrl: "",
    scale: 1,
    self: false,
    leader: false,
    ready: false,
    away: false,
    playing: false,
    ...more,
});
const party = (more: Partial<PartyLine> = {}): PartyLine => ({
    view: null,
    invites: [],
    status: "connected",
    supported: true,
    lasting: true,
    limit: 8,
    create: jest.fn(async () => "p1"),
    joinByCode: jest.fn(async () => {}),
    answer: jest.fn(async () => {}),
    invite: jest.fn(async () => {}),
    leave: jest.fn(async () => {}),
    setReady: jest.fn(async () => {}),
    makeLeader: jest.fn(async () => {}),
    play: jest.fn(async () => {}),
    ...more,
});
const view = (
    members: PartyPerson[],
    more: Partial<PartyLine["view"]> = {}
): PartyLine["view"] => ({
    id: "p1",
    name: "Our party",
    joinCode: "abc-123",
    leader: !!members.find((one) => one.self)?.leader,
    members,
    play: null,
    ...more,
});

let root: Root;
let place: MenuPlace | null;
const frame = () => document.querySelector<HTMLElement>("#frame");
function Page() {
    useMenuPlace(place);
    return <button id="frame">The world</button>;
}
const show = () =>
    act(() =>
        root.render(
            <>
                <ControllerHost />
                <Page />
            </>
        )
    );
const menu = () => document.querySelector<HTMLElement>("[data-oncyber-menu]");
const rows = () =>
    [...menu().querySelectorAll<HTMLElement>(".pages :is(button, a)")].map(
        (one) => one.querySelector(".label")?.textContent ?? one.textContent
    );
const row = (label: string) =>
    [...menu().querySelectorAll<HTMLElement>("button, a")].find(
        (one) =>
            one.querySelector(".label")?.textContent === label ||
            one.getAttribute("aria-label") === label
    );
const press = (label: string) => act(async () => row(label).click());
const key = async (code: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", {
        code,
        key: code.startsWith("Key") ? code.slice(3).toLowerCase() : code,
        bubbles: true,
        cancelable: true,
        ...init,
    });
    await act(async () => {
        (document.activeElement ?? document.body).dispatchEvent(event);
    });
    return event;
};
const open = (page?: Parameters<typeof openOncyberMenu>[0]) =>
    act(async () => openOncyberMenu(page));

let written: string[];
let writeText: jest.Mock;
const fetched = jest.fn();
beforeEach(() => {
    mockLine = null;
    mockTrip = false;
    place = {
        title: "Kite Race",
        leave: jest.fn(),
        resume: jest.fn(() => frame()?.focus()),
        keyboard: true,
        sound: true,
    };
    // jsdom lays nothing out: one element under another, in page order.
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
        function (this: Element) {
            const top =
                [...document.querySelectorAll("*")].indexOf(this) * 10 + 1;
            const box = { left: 0, top, width: 80, height: 8, x: 0, y: top };
            return { ...box, right: 80, bottom: top + 8 } as DOMRect;
        }
    );
    written = [];
    writeText = jest.fn(async (text: string) => void written.push(text));
    Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText },
    });
    fetched.mockReset();
    fetched.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({}),
    });
    (globalThis as any).fetch = fetched;
    root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.restoreAllMocks();
    jest.clearAllMocks();
    soundStore().set({ muted: false });
    resetPadState();
});

describe("opening and closing", () => {
    test("O opens it over a place, on Resume, and O or Escape closes it", async () => {
        show();
        frame().focus();
        const event = await key("KeyO");
        expect(event.defaultPrevented).toBe(true);
        expect(menu().getAttribute("aria-label")).toBe("Oncyber menu");
        expect(menu().dataset.state).toBe("menu");
        expect(menu().querySelector("h2").textContent).toBe("Kite Race");
        expect(document.activeElement).toBe(row("Resume"));
        await key("KeyO");
        expect(menu()).toBeNull();
        expect(place.resume).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(frame());
        await key("KeyO");
        await key("Escape");
        expect(menu()).toBeNull();
        expect(document.activeElement).toBe(frame());
    });

    test("an O is only an O while typing, with a modifier, held, or off the map", async () => {
        show();
        const field = document.body.appendChild(
            document.createElement("input")
        );
        field.focus();
        await key("KeyO");
        frame().focus();
        await key("KeyO", { ctrlKey: true });
        await key("KeyO", { shiftKey: true });
        await key("KeyO", { repeat: true });
        expect(menu()).toBeNull();
        place = null;
        show();
        await key("KeyO");
        expect(menu()).toBeNull();
    });

    test("over the lobby and Home, read from the page itself", async () => {
        place = null;
        show();
        const world = document.body.appendChild(document.createElement("div"));
        world.innerHTML = `<div data-machine="home-console"></div>`;
        await key("KeyO");
        expect(rows()).toEqual(["Resume", "Friends", "Settings"]);
        await key("Escape");
        world.innerHTML = `<div class="lobby-place"><button class="back-button"></button></div>`;
        const back = jest.fn();
        world.querySelector("button").addEventListener("click", back);
        await key("KeyO");
        expect(menu().querySelector("h2").textContent).toBe("Lobby");
        await press("Back to Home");
        expect(back).toHaveBeenCalledTimes(1);
        expect(menu()).toBeNull();
    });

    test("a press beside it closes it; the way back is left to the world", async () => {
        show();
        await open();
        const shade = menu().parentElement;
        await act(async () => {
            menu().dispatchEvent(
                new MouseEvent("pointerdown", { bubbles: true })
            );
        });
        expect(menu()).toBeTruthy();
        await act(async () => {
            shade.dispatchEvent(
                new MouseEvent("pointerdown", { bubbles: true })
            );
        });
        expect(menu()).toBeNull();
    });

    test("it closes as the page under it changes, and not for a new address of the same one", async () => {
        show();
        frame().focus();
        await open("party");
        const go = (url: string) =>
            act(async () => mockRoute.forEach((listener) => listener(url)));
        await go("/?room=two");
        expect(menu()).toBeTruthy();
        await go("/games/kites");
        expect(menu()).toBeNull();
        // The page it was over has nothing left to give the keyboard to.
        expect(place.resume).not.toHaveBeenCalled();
        expect(mockRoute.size).toBe(0);
    });

    test("it lets go of a captured mouse", async () => {
        const exit = jest.fn();
        (document as any).exitPointerLock = exit;
        show();
        await open();
        expect(exit).toHaveBeenCalled();
        delete (document as any).exitPointerLock;
    });
});

describe("its rows", () => {
    test("Resume, Back to Home, Party, Friends, Settings, in that order", async () => {
        mockLine = party();
        show();
        await open();
        expect(rows()).toEqual([
            "Resume",
            "Back to Home",
            "Party",
            "Friends",
            "Settings",
        ]);
        await press("Resume");
        expect(menu()).toBeNull();
        expect(place.resume).toHaveBeenCalledTimes(1);
    });

    test("Back to Home takes the place's own way out and stays in the party", async () => {
        mockLine = party({ view: view([person("ada", { self: true })]) });
        show();
        await open();
        await key("KeyH");
        expect(place.leave).toHaveBeenCalledTimes(1);
        expect(place.resume).not.toHaveBeenCalled();
        expect(mockLine.leave).not.toHaveBeenCalled();
        expect(menu()).toBeNull();
    });

    test("inside a lobby's trip the same row says where it leads", async () => {
        mockTrip = true;
        show();
        await open();
        expect(rows()[1]).toBe("Back to lobby");
    });

    test("off the map Home is still the way back", async () => {
        place = null;
        show();
        await open();
        await press("Back to Home");
        expect(Router.push).toHaveBeenCalledWith("/");
    });

    test("no Party where the site or the page has none", async () => {
        show();
        await open();
        expect(row("Party")).toBeUndefined();
        await key("KeyP");
        expect(menu().dataset.state).toBe("menu");
        mockLine = party({ supported: false });
        show();
        expect(row("Party")).toBeUndefined();
        // Asked for by name, it opens on what there is.
        await open("party");
        expect(menu().dataset.state).toBe("menu");
    });

    test("letters, arrows and Escape", async () => {
        mockLine = party();
        show();
        await open();
        await key("ArrowDown");
        expect(document.activeElement).toBe(row("Back to Home"));
        await key("ArrowUp");
        await key("ArrowUp");
        // Round to the other end, never onto the cross in the corner.
        expect(document.activeElement).toBe(row("Settings"));
        await key("Home");
        expect(document.activeElement).toBe(row("Resume"));
        for (const [code, page] of [
            ["KeyP", "party"],
            ["KeyF", "friends"],
            ["KeyS", "settings"],
        ]) {
            await key(code);
            expect(menu().dataset.state).toBe(page);
            await key("Escape");
            expect(menu().dataset.state).toBe("menu");
            expect(document.activeElement).toBe(
                menu().querySelector(`[data-menu-row="${page}"]`)
            );
        }
        // A key held down does its one thing once.
        await key("Escape", { repeat: true });
        expect(menu()).toBeTruthy();
    });

    test("every shortcut a row names is one that works", async () => {
        mockLine = party();
        show();
        await open();
        const named = [
            ...menu().querySelectorAll<HTMLElement>("[aria-keyshortcuts]"),
        ];
        expect(
            named.map((one) => [
                one.getAttribute("aria-keyshortcuts"),
                one.querySelector(".own").textContent,
            ])
        ).toEqual([
            ["Escape", "Esc"],
            ["H", "H"],
            ["P", "P"],
            ["F", "F"],
            ["S", "S"],
        ]);
        // On a controller. Nothing leaves the place in one press.
        expect(named.map((one) => one.dataset.menuPad)).toEqual([
            "button-start",
            undefined,
            "button-select",
            "button-x",
            "button-y",
        ]);
    });

    test("the world hears nothing typed here, but a chord still reaches the page", async () => {
        show();
        await open();
        const heard = jest.fn();
        const listen = (event: KeyboardEvent) => heard(event.code);
        window.addEventListener("keydown", listen);
        await key("KeyW");
        await key("ArrowDown");
        await key("KeyM", { ctrlKey: true });
        window.removeEventListener("keydown", listen);
        expect(heard.mock.calls).toEqual([["KeyM"]]);
    });

    test("Tab stays inside", async () => {
        show();
        await open();
        const all = menu().querySelectorAll<HTMLElement>("button");
        all[all.length - 1].focus();
        const event = await key("Tab");
        expect(event.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(all[0]);
        await key("Tab", { shiftKey: true });
        expect(document.activeElement).toBe(all[all.length - 1]);
    });

    test("what the place offers right now, then its own More", async () => {
        const run = jest.fn();
        place.rows = [{ id: "stop", label: "Stop looking for players", run }];
        const more = jest.fn();
        const dock = document.body.appendChild(document.createElement("div"));
        dock.innerHTML = `<button data-dock-action="more"></button>`;
        dock.querySelector("button").addEventListener("click", more);
        show();
        await open();
        expect(rows().slice(-2)).toEqual(["Stop looking for players", "More"]);
        await press("Stop looking for players");
        expect(run).toHaveBeenCalledTimes(1);
        expect(place.resume).toHaveBeenCalledTimes(1);
        await open();
        await press("More");
        expect(more).toHaveBeenCalledTimes(1);
        // More has the focus next, not the world.
        expect(place.resume).toHaveBeenCalledTimes(1);
    });

    test("it follows the place while it is open", async () => {
        show();
        await open();
        expect(row("Rematch")).toBeUndefined();
        place = { ...place, rows: [{ id: "r", label: "Rematch", run() {} }] };
        show();
        expect(row("Rematch")).toBeTruthy();
    });
});

describe("the party", () => {
    const three = () =>
        view([
            person("ada", { self: true, leader: true }),
            person("bo", { ready: true }),
            person("cy", { away: true }),
        ]);

    test("how each of them is", () => {
        expect(partyState(person("a", { leader: true, ready: true }))).toBe(
            "Leader · Ready"
        );
        expect(partyState(person("a", { playing: true, ready: true }))).toBe(
            "Playing"
        );
        expect(partyState(person("a", { away: true, playing: true }))).toBe(
            "Away"
        );
        expect(partyState(person("a"))).toBe("");
    });

    test("who is in it, ready, leader and the way out", async () => {
        mockLine = party({ view: three() });
        show();
        await open();
        expect(row("Party").querySelector(".note").textContent).toContain("3");
        await key("KeyP");
        expect(menu().querySelector("header small").textContent).toBe("3 of 8");
        expect(
            [...menu().querySelectorAll("li")].map(
                (one) =>
                    one.querySelector(".who").firstChild.textContent +
                    ":" +
                    one.querySelector(":scope > small").textContent
            )
        ).toEqual(["Ada:Leader", "Bo:Ready", "Cy:Away"]);
        // Not on someone's "Make leader": a stray press would hand it over.
        expect(document.activeElement).toBe(row("Copy invite link"));
        const ready = row("Ready");
        expect(ready.getAttribute("aria-checked")).toBe("false");
        await key("KeyR");
        expect(mockLine.setReady).toHaveBeenCalledWith(true);
        await press("Make Bo the leader");
        expect(mockLine.makeLeader).toHaveBeenCalledWith("bo");
        // Nobody hands it to someone who is away, or to themselves.
        expect(row("Make Cy the leader")).toBeUndefined();
        expect(row("Make Ada the leader")).toBeUndefined();
        await press("Leave party");
        expect(mockLine.leave).toHaveBeenCalledTimes(1);
    });

    test("only the leader hands it over, and an older lobby keeps neither", async () => {
        const members = three().members.map((one) => ({
            ...one,
            self: one.id === "bo",
        }));
        mockLine = party({ view: view(members) });
        show();
        await open("party");
        expect(row("Make Ada the leader")).toBeUndefined();
        expect(row("Ready").getAttribute("aria-checked")).toBe("true");
        mockLine = party({ view: three(), lasting: false });
        show();
        expect(row("Ready")).toBeUndefined();
        expect(row("Make Bo the leader")).toBeUndefined();
        expect(row("Copy invite link")).toBeTruthy();
        expect(row("Leave party")).toBeTruthy();
    });

    test("the invite link is Home's, copied during the press", async () => {
        mockLine = party({ view: three() });
        show();
        await open("party");
        await key("KeyC");
        expect(written).toEqual([`${location.origin}/?party=abc-123`]);
        expect(row("Copy invite link").textContent).toContain("Copied");
    });

    test("a browser that won't copy shows the link", async () => {
        writeText.mockRejectedValue(new Error("denied"));
        mockLine = party({ view: three() });
        show();
        await open("party");
        await press("Copy invite link");
        const field = menu().querySelector("input");
        expect(field.value).toBe(`${location.origin}/?party=abc-123`);
        expect(document.activeElement).toBe(field);
    });

    test("with no party: starting one, then its link", async () => {
        mockLine = party();
        show();
        await open("party");
        expect(document.activeElement).toBe(row("Start a party"));
        await press("Start a party");
        expect(mockLine.create).toHaveBeenCalledTimes(1);
        expect(row("Start a party").textContent).toContain("One moment");
        await press("Start a party");
        expect(mockLine.create).toHaveBeenCalledTimes(1);
        // The party's own view follows, a moment after `create`.
        mockLine = {
            ...mockLine,
            view: view([person("ada", { self: true, leader: true })]),
        };
        await act(async () => openOncyberMenu("party"));
        show();
        await act(async () => {});
        expect(row("Copy invite link")).toBeTruthy();
        expect(menu().contains(document.activeElement)).toBe(true);
    });

    test("a party that can't be started says so beside the row", async () => {
        const create = jest
            .fn()
            .mockRejectedValueOnce(new Error("offline"))
            .mockResolvedValue("p1");
        mockLine = party({ create });
        show();
        await open("party");
        await press("Start a party");
        const error = menu().querySelector('[role="alert"]');
        expect(error.textContent).toContain("Couldn’t start a party");
        await act(async () => error.querySelector("button").click());
        expect(create).toHaveBeenCalledTimes(2);
    });

    test("a game the party is playing without the visitor", async () => {
        const play = {
            id: "x",
            destination: { id: "g", title: "Hoops", href: "/games/hoops" },
            href: "/games/hoops?party=abc-123",
            players: 2,
            joined: false,
        };
        mockLine = party({ view: { ...three(), play } });
        show();
        await open();
        const join = row("Join Hoops") as HTMLAnchorElement;
        expect(join.getAttribute("href")).toBe(play.href);
        expect(join.textContent).toContain("2 of your party");
        // News, not where the menu starts.
        expect(document.activeElement).toBe(row("Resume"));
        await press("Join Hoops");
        expect(goToExperience).toHaveBeenCalledWith(
            play.href,
            expect.any(Function)
        );
        expect(menu()).toBeNull();
        mockLine = party({
            view: { ...three(), play: { ...play, joined: true } },
        });
        show();
        await open();
        expect(row("Join Hoops")).toBeUndefined();
    });
});

describe("friends", () => {
    const invites = [
        {
            id: "i1",
            partyId: "p9",
            partyName: "Bo's party",
            from: { id: "bo", name: "Bo", avatar: "" },
        },
    ];

    test("an invite, taken or left", async () => {
        mockLine = party({ invites });
        show();
        await open();
        expect(row("Friends").textContent).toContain("1 invite");
        await key("KeyF");
        expect(document.activeElement).toBe(row("Join Bo"));
        await press("Not now, Bo");
        expect(mockLine.answer).toHaveBeenCalledWith("i1", false);
        await press("Join Bo");
        expect(mockLine.answer).toHaveBeenCalledWith("i1", true);
        expect(menu().dataset.state).toBe("party");
    });

    test("one press starts a party and copies its link, as Safari wants it", async () => {
        const items: any[] = [];
        (globalThis as any).ClipboardItem = class {
            constructor(public data: Record<string, Promise<Blob>>) {
                items.push(this);
            }
        };
        const write = jest.fn(async ([item]: any[]) => {
            await item.data["text/plain"];
        });
        (navigator as any).clipboard.write = write;
        mockLine = party();
        show();
        await open("friends");
        const copy = row("Copy invite link");
        copy.click();
        // Handed over in the press itself, before the party exists.
        expect(write).toHaveBeenCalledTimes(1);
        await act(async () => {});
        mockLine = {
            ...mockLine,
            view: view([person("ada", { self: true, leader: true })]),
        };
        show();
        await act(async () => {
            await new Promise((done) => setTimeout(done, 0));
        });
        const blob = await items[0].data["text/plain"];
        expect(blob.size).toBe(`${location.origin}/?party=abc-123`.length);
        expect(row("Copy invite link").textContent).toContain("Copied");
        expect(writeText).not.toHaveBeenCalled();
        delete (globalThis as any).ClipboardItem;
    });

    test("the account's friends, and its own panel to manage them", async () => {
        fetched.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({
                friends: [
                    { uid: "1", name: "Zed", online: false },
                    { uid: "2", name: "Mia", online: true },
                ],
                incoming: [{ uid: "3", name: "Lou" }],
            }),
        });
        show();
        await open("friends");
        expect(JSON.parse(fetched.mock.calls[0][1].body)).toEqual({
            operation: "snapshot",
        });
        expect(
            [...menu().querySelectorAll("li")].map((one) => one.textContent)
        ).toEqual(["MiaOnline", "ZedOffline"]);
        expect(row("Add and manage friends").textContent).toContain(
            "1 request"
        );
        await press("Add and manage friends");
        await act(async () => {});
        const panel = document.querySelector("[data-friends-panel]");
        expect(panel).toBeTruthy();
        await act(async () => panel.querySelector("button").click());
        expect(document.querySelector("[data-friends-panel]")).toBeNull();
        expect(menu().dataset.state).toBe("friends");
    });

    test.each([
        [401, {}, "Sign in to keep a list of friends."],
        [503, { error: "SOCIAL_UNAVAILABLE" }, "Couldn’t load your friends."],
    ])("a list that can't be read: %s", async (status, answer, says) => {
        fetched.mockResolvedValue({
            ok: false,
            status,
            json: async () => answer,
        });
        show();
        await open("friends");
        expect(menu().textContent).toContain(says);
    });

    test("a site without friends doesn't speak of them; people here stay", async () => {
        fetched.mockResolvedValue({
            ok: false,
            status: 503,
            json: async () => ({ error: "SOCIAL_NOT_CONFIGURED" }),
        });
        const openPeople = jest.fn();
        place.people = Array.from({ length: 8 }, (_, at) => ({
            id: `${at}`,
            name: `Visitor ${at}`,
        }));
        place.openPeople = openPeople;
        show();
        await open("friends");
        expect(menu().textContent).not.toContain("Your friends");
        expect(menu().querySelectorAll("li")).toHaveLength(6);
        expect(row("Everyone here").textContent).toContain("2 more");
        await press("Everyone here");
        expect(openPeople).toHaveBeenCalledTimes(1);
        expect(menu()).toBeNull();
    });
});

describe("settings", () => {
    test("the sound, by its row and by M anywhere in the menu", async () => {
        show();
        await open("settings");
        const sound = row("Sound");
        expect(sound.getAttribute("aria-checked")).toBe("true");
        await press("Sound");
        expect(soundStore().get().muted).toBe(true);
        expect(row("Sound").getAttribute("aria-checked")).toBe("false");
        await key("KeyM");
        expect(soundStore().get().muted).toBe(false);
        await key("Escape");
        await key("KeyM");
        expect(soundStore().get().muted).toBe(true);
        // Home's own sounds aren't this switch's.
        place = { ...place, sound: undefined };
        show();
        await key("KeyM");
        expect(soundStore().get().muted).toBe(true);
        await key("KeyS");
        expect(row("Sound")).toBeUndefined();
    });

    test("the game's own settings, drawn as More draws them", async () => {
        const change = jest.fn();
        place.settings = {
            items: [
                { id: "blood", label: "Confetti", kind: "toggle", value: true },
                {
                    id: "speed",
                    label: "Speed",
                    kind: "choice",
                    value: "slow",
                    options: [
                        { id: "slow", label: "Slow" },
                        { id: "fast", label: "Fast" },
                    ],
                },
            ],
            change,
        } as any;
        const run = jest.fn();
        place.settingsRows = [{ id: "space", label: "Space settings", run }];
        show();
        await open("settings");
        const toggle = [...menu().querySelectorAll<HTMLElement>("button")].find(
            (one) => one.textContent === "Confetti"
        );
        await act(async () => toggle.click());
        expect(change).toHaveBeenCalledWith("blood", false);
        // The arrows go on past the game's own list.
        toggle.focus();
        await key("ArrowUp");
        expect(document.activeElement).toBe(row("Space settings"));
        await press("Space settings");
        expect(run).toHaveBeenCalledTimes(1);
        expect(menu()).toBeNull();
    });

    test("the controller: its guide with none connected, and the way back", async () => {
        show();
        await open("settings");
        expect(row("Controller").textContent).toContain("Set one up");
        await press("Controller");
        const panel = () =>
            document.querySelector<HTMLElement>("[data-controller-panel]");
        expect(oncyberMenuOpen()).toBe(false);
        expect(panel().querySelector("[data-controller-guide]")).toBeTruthy();
        const back = panel().querySelector<HTMLElement>(
            '[aria-label="Back to Settings"]'
        );
        await act(async () => back.click());
        expect(panel()).toBeNull();
        expect(menu().dataset.state).toBe("settings");
        expect(place.resume).not.toHaveBeenCalled();
        // Closed instead, the world has the keyboard again.
        await press("Controller");
        await act(async () =>
            panel()
                .querySelector<HTMLElement>(
                    '[aria-label="Close controller settings"]'
                )
                .click()
        );
        expect(place.resume).toHaveBeenCalledTimes(1);
    });
});
