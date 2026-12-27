/** @jest-environment jsdom */
import "@features/content-host/menuVisitor.testSetup";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import Router from "next/router";
import { Simulate } from "react-dom/test-utils";
import { padPress, pressArrow, pressKey } from "@features/controller/pagePad";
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
jest.mock("@features/games/discovery/useGameActivity", () => ({
    useGameActivity: () => null,
}));
jest.mock("@features/landing-carousel/data", () => ({
    fetchLandingFeed: async () => ({
        cards: [
            {
                id: "hoop3000",
                href: "/games/hoop3000",
                title: "Hoop3000",
                room: "game",
                imageUrls: ["/court.jpg"],
                tags: ["basketball"],
            },
            {
                id: "kite-hall",
                title: "Kite Hall",
                href: "/kite-hall",
                room: "white-cube",
                imageUrls: ["/kite-cover.jpg"],
                tags: [],
            },
        ],
    }),
}));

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
const words = () => [
    ...menu().querySelectorAll<HTMLElement>(
        '[data-zone="words"] [data-menu-row]'
    ),
];
const rows = () => words().map((one) => one.firstElementChild.textContent);
const sidebar = () =>
    document.querySelector<HTMLDialogElement>("dialog[data-invite-friends]");
const row = (label: string) => {
    const root = sidebar() ?? menu();
    return [...root.querySelectorAll<HTMLElement>("button, a")].find(
        (one) =>
            one.getAttribute("aria-label") === label ||
            one.querySelector(".label, .name, :scope > span:not(.icon)")
                ?.textContent === label ||
            one.textContent === label
    );
};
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
        const target = document.activeElement ?? document.body;
        target.dispatchEvent(event);
        // A tap of Escape resumes on release. A hold can leave the place.
        if (code === "Escape" && !init.repeat)
            target.dispatchEvent(
                new KeyboardEvent("keyup", {
                    key: code,
                    code,
                    bubbles: true,
                })
            );
    });
    return event;
};
const open = (page?: Parameters<typeof openOncyberMenu>[0]) =>
    act(async () => openOncyberMenu(page));

let written: string[];
let writeText: jest.Mock;
const fetched = jest.fn();
const oldFetch = globalThis.fetch;
const oldMatchMedia = window.matchMedia;
const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
const clipboardItem = Object.getOwnPropertyDescriptor(
    globalThis,
    "ClipboardItem"
);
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
    jest.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
        {},
    ] as any);
    window.matchMedia = jest.fn((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
    })) as any;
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
    globalThis.fetch = oldFetch;
    window.matchMedia = oldMatchMedia;
    if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
    if (clipboardItem)
        Object.defineProperty(globalThis, "ClipboardItem", clipboardItem);
    else Reflect.deleteProperty(globalThis, "ClipboardItem");
});

describe("opening and closing", () => {
    test("O opens it over a place, on Resume, and O or Escape closes it", async () => {
        show();
        frame().focus();
        const event = await key("KeyO");
        expect(event.defaultPrevented).toBe(true);
        expect(menu().getAttribute("aria-label")).toBe("Oncyber menu");
        expect(menu().dataset.state).toBe("menu");
        expect(menu().querySelector(".status").textContent).toBe("Kite Race");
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

    test("recognizes Home from its page and uses the lobby’s own way back", async () => {
        place = null;
        show();
        const world = document.body.appendChild(document.createElement("div"));
        world.innerHTML = `<div data-machine="home-console"></div>`;
        await key("KeyO");
        expect(rows()).toEqual(["Home", "Friends", "Controls"]);
        expect(menu().querySelector(".tiles")).toBeNull();
        await key("Escape");
        world.remove();
        const back = jest.fn();
        place = {
            title: "Lobby",
            keyboard: true,
            leave: back,
            leaveLabel: "Back to Home",
        };
        show();
        await key("KeyO");
        expect(menu().querySelector(".status").textContent).toBe("Lobby");
        await press("Back to Home");
        expect(back).toHaveBeenCalledTimes(1);
        expect(menu()).toBeNull();
    });

    test("a press beside a panel only closes that panel", async () => {
        show();
        await open("controls");
        await act(async () => menu().click());
        expect(menu().dataset.state).toBe("menu");
        expect(place.resume).not.toHaveBeenCalled();
        await press("Close menu");
        expect(menu()).toBeNull();
        expect(place.resume).toHaveBeenCalledTimes(1);
    });

    test("focusing another place keeps the cover in its thumbnail until travel", async () => {
        show();
        await open();
        const card = row("Kite Hall");
        expect(card.getAttribute("href")).toBe("/kite-hall");
        await act(async () => card.focus());
        expect(document.activeElement).toBe(card);
        expect(menu().querySelector(".status").textContent).toBe("Kite Race");
        expect(card.querySelector("img")).toBeTruthy();
        expect(
            [...menu().querySelectorAll("img")].filter((img) =>
                img.src.includes("kite-cover")
            )
        ).toEqual([card.querySelector("img")]);
        expect(goToExperience).not.toHaveBeenCalled();
        await press("Kite Hall");
        expect(goToExperience).toHaveBeenCalledWith(
            "/kite-hall",
            expect.any(Function)
        );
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

describe("finding places inside Start", () => {
    const oldSearch = jest.fn();
    const field = () =>
        menu().querySelector<HTMLInputElement>("[data-place-search] input");
    const type = (value: string) =>
        act(() => {
            const input = field();
            input.value = value;
            Simulate.change(input);
        });
    const titles = () =>
        [...menu().querySelectorAll(".tiles a")].map((one) =>
            one.getAttribute("aria-label")
        );
    beforeEach(() => {
        place.tools = [
            { id: "search", label: "Search worlds", onClick: oldSearch },
        ];
    });

    test("/ edits the existing shelf. Escape restores the words and never leaves the game", async () => {
        show();
        await open();
        const before = titles();
        expect(before).toEqual(["Hoop3000", "Kite Hall"]);
        const opener = document.activeElement;
        expect((await key("Slash", { key: "/" })).defaultPrevented).toBe(true);
        const input = field();
        expect(document.activeElement).toBe(input);
        expect(menu().hasAttribute("data-hold-back")).toBe(false);
        for (const code of ["KeyO", "KeyC", "KeyP", "KeyM", "KeyH"]) {
            expect((await key(code)).defaultPrevented).toBe(false);
        }
        expect(soundStore().get().muted).toBe(false);
        type("kitE");
        expect(titles()).toEqual(["Kite Hall"]);
        expect(field()).toBe(input);
        expect(menu().dataset.state).toBe("menu");
        expect(menu().querySelector("[data-start-account]")).toBeTruthy();
        expect(menu().querySelector("[data-menu-back]")).toBeTruthy();
        type("none yet");
        expect(titles()).toEqual([]);
        expect(menu().querySelector(".tiles [role=status]").textContent).toBe(
            "No results"
        );
        await key("Enter");
        expect(document.activeElement).toBe(input);
        expect(goToExperience).not.toHaveBeenCalled();
        await key("Escape");
        expect(titles()).toEqual(before);
        expect(field()).toBeNull();
        expect(document.activeElement).toBe(opener);
        expect(oldSearch).not.toHaveBeenCalled();
        expect(place.leave).not.toHaveBeenCalled();
        expect(place.resume).not.toHaveBeenCalled();
    });

    test("a tap, cancel and the back corner all keep the current world", async () => {
        show();
        await open();
        await press("Search worlds");
        type("court");
        await press("Cancel");
        expect(field()).toBeNull();
        await press("Search worlds");
        expect(field().value).toBe("");
        type("hall");
        await press("Back to the menu");
        expect(field()).toBeNull();
        expect(titles()).toHaveLength(2);
        expect(oldSearch).not.toHaveBeenCalled();
        expect(goToExperience).not.toHaveBeenCalled();
    });

    test("the controller reaches a filtered result and B cancels without leaving", async () => {
        show();
        await open();
        const icon = row("Search worlds");
        await act(async () => {
            icon.focus();
            padPress(icon);
        });
        expect(field()).toBe(document.activeElement);
        type("hall");
        await act(async () => {
            pressArrow("down");
        });
        expect(document.activeElement).toBe(row("Kite Hall"));
        await act(async () => {
            pressKey("Escape");
        });
        expect(document.activeElement).toBe(row("Search worlds"));
        await act(async () => padPress(row("Search worlds")));
        type("kite");
        await act(async () => padPress(field()));
        expect(document.activeElement).toBe(row("Kite Hall"));
        await act(async () => padPress(row("Kite Hall")));
        expect(goToExperience).toHaveBeenCalledWith(
            "/kite-hall",
            expect.any(Function)
        );
        expect(oldSearch).not.toHaveBeenCalled();
    });

    test("Enter follows the leader's normal party action, never the old search", async () => {
        mockLine = party({
            view: view([
                person("ada", { self: true, leader: true }),
                person("bo"),
            ]),
        });
        show();
        await open();
        await press("Search worlds");
        type("basketball");
        expect(titles()).toEqual(["Hoop3000"]);
        await key("Enter", { isComposing: true });
        expect(mockLine.play).not.toHaveBeenCalled();
        await key("Enter");
        expect(mockLine.play).toHaveBeenCalledWith({
            id: "hoop3000",
            title: "Hoop3000",
            href: "/games/hoop3000",
        });
        expect(mockLine.play).toHaveBeenCalledTimes(1);
        expect(goToExperience).not.toHaveBeenCalled();
        expect(oldSearch).not.toHaveBeenCalled();
    });

    test("a place without its own search can still filter its thumbnails", async () => {
        place.tools = [];
        show();
        await open();
        await press("Search worlds");
        type("kite");
        expect(titles()).toEqual(["Kite Hall"]);
        await key("Escape");
        expect(field()).toBeNull();
        expect(titles()).toEqual(["Hoop3000", "Kite Hall"]);
    });

    test("a concealed search tool cannot be reached with /", async () => {
        place.tools[0].concealed = true;
        show();
        await open();
        await key("Slash", { key: "/" });
        expect(field()).toBeNull();
        expect(row("Search worlds")).toBeUndefined();
        expect(oldSearch).not.toHaveBeenCalled();
    });
});

describe("its rows", () => {
    test("Resume, Invite friends, Controls and Leave are the main words", async () => {
        mockLine = party();
        show();
        await open();
        expect(rows()).toEqual([
            "Resume",
            "Invite friends",
            "Controls",
            "Leave",
        ]);
        expect(row("Settings")).toBeUndefined();
        expect(row("Sound").dataset.tool).toBe("sound");
        await press("Resume");
        expect(menu()).toBeNull();
        expect(place.resume).toHaveBeenCalledTimes(1);
    });

    test("Leave takes the place's own way out and stays in the party", async () => {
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
        expect(rows().at(-1)).toBe("Back to lobby");
    });

    test("off the map Home is still the way back", async () => {
        place = null;
        show();
        await open();
        await press("Back to Home");
        expect(Router.push).toHaveBeenCalledWith("/");
    });

    test("without party support P opens Friends and the lobby link still works", async () => {
        mockLine = party({ supported: false });
        show();
        await open("party");
        expect(menu().dataset.state).toBe("menu");
        expect(row("Party")).toBeUndefined();
        expect(row("Friends")).toBeTruthy();
        await key("KeyP");
        expect(sidebar()).toBeTruthy();
        await press("Copy lobby link");
        expect(written).toEqual([`${location.origin}/?lobby=1`]);
        expect(mockLine.create).not.toHaveBeenCalled();
    });

    test("the arrows reach a panel and Escape restores its opener", async () => {
        mockLine = party({ view: view([person("ada", { self: true })]) });
        place.settingsRows = [
            { id: "space", label: "Space settings", run() {} },
        ];
        show();
        await open();
        await key("ArrowDown");
        expect(document.activeElement).toBe(row("Party"));
        await key("ArrowRight");
        expect(menu().dataset.state).toBe("party");
        await key("ArrowLeft");
        expect(document.activeElement).toBe(row("Party"));
        await key("End");
        expect(document.activeElement).toBe(row("Leave"));
        await key("Home");
        expect(document.activeElement).toBe(row("Resume"));
        for (const [code, page] of [
            ["KeyP", "party"],
            ["KeyC", "controls"],
            ["KeyS", "settings"],
        ]) {
            const opener = document.activeElement;
            await key(code);
            expect(menu().dataset.state).toBe(page);
            expect(
                menu()
                    .querySelector('[data-zone="words"]')
                    .hasAttribute("inert")
            ).toBe(true);
            await key("Escape");
            expect(menu().dataset.state).toBe("menu");
            expect(document.activeElement).toBe(opener);
        }
        await key("Escape", { repeat: true });
        expect(menu()).toBeTruthy();
    });

    test("Start and Select resume and invite, Controls has C, leaving takes no single pad button", async () => {
        mockLine = party();
        place.settingsRows = [
            { id: "space", label: "Space settings", run() {} },
        ];
        show();
        await open();
        const named = [
            ...menu().querySelectorAll<HTMLElement>("[aria-keyshortcuts]"),
        ];
        expect(
            named.map((one) => [
                one.classList.contains("find")
                    ? "search"
                    : one.dataset.menuRow ?? one.dataset.tool,
                one.getAttribute("aria-keyshortcuts"),
                one.dataset.menuPad,
            ])
        ).toEqual([
            ["search", "/", undefined],
            ["resume", "Escape", "button-start"],
            ["party", "P", "button-select"],
            ["controls", "C", undefined],
            ["leave", "H", undefined],
            ["sound", "M", undefined],
            ["settings", "S", "button-y"],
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
        place.tools = [{ id: "more", label: "More", onClick: more }];
        show();
        await open();
        expect(rows()).toContain("Stop looking for players");
        expect(row("More").dataset.tool).toBe("more");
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
        expect(row("Party").querySelector(".faces").children).toHaveLength(3);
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
        expect(document.activeElement).toBe(row("Invite friends"));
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
        expect(row("Invite friends")).toBeTruthy();
        expect(row("Leave party")).toBeTruthy();
    });

    test("the invite link is Home's, copied during the press", async () => {
        mockLine = party({ view: three() });
        show();
        await open("party");
        await press("Invite friends");
        expect(sidebar()).toBeTruthy();
        await press("Copy invite link");
        expect(written).toEqual([`${location.origin}/?party=abc-123`]);
        expect(row("Link copied")).toBeTruthy();
    });

    test("a browser that won't copy shows the link", async () => {
        writeText.mockRejectedValue(new Error("denied"));
        mockLine = party({ view: three() });
        show();
        await open("party");
        await press("Invite friends");
        await press("Copy invite link");
        const field = sidebar().querySelector("input");
        expect(field.readOnly).toBe(true);
        field.focus();
        expect(field.selectionEnd).toBe(field.value.length);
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
        expect(row("Invite friends")).toBeTruthy();
        expect(menu().contains(document.activeElement)).toBe(true);
        await press("Invite friends");
        expect(row("Copy invite link")).toBeTruthy();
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
        const join = row("Join your party") as HTMLAnchorElement;
        expect(join.getAttribute("href")).toBe(play.href);
        expect(join.querySelector(".note").textContent).toBe("Hoops");
        // News, not where the menu starts.
        expect(document.activeElement).toBe(row("Resume"));
        await press("Join your party");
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
        expect(row("Join your party")).toBeUndefined();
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
        expect(row("Invite friends").querySelector(".count").textContent).toBe(
            "1"
        );
        await key("KeyP");
        expect(sidebar().textContent).toContain(
            "Bo invited you to Bo's party."
        );
        expect(document.activeElement).toBe(row("Join party"));
        await press("Not now");
        expect(mockLine.answer).toHaveBeenCalledWith("i1", false);
        await press("Join party");
        expect(mockLine.answer).toHaveBeenCalledWith("i1", true);
        expect(menu().dataset.state).toBe("friends");
        expect(place.resume).not.toHaveBeenCalled();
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
        expect(menu()).toBeNull();
        const copy = row("Invite with a link");
        await act(async () => {
            copy.click();
            // Handed over in the press itself, before the party exists.
            expect(write).toHaveBeenCalledTimes(1);
        });
        expect(mockLine.create).toHaveBeenCalledTimes(1);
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
        expect(row("Link copied")).toBeTruthy();
        expect(writeText).not.toHaveBeenCalled();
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
                outgoing: [],
                blocked: [],
                code: "FRIEND",
                privacy: {
                    presence: "friends",
                    activity: "friends",
                    friendRequests: "everyone",
                },
            }),
        });
        show();
        await open();
        await press("Friends");
        expect(sidebar()).toBeTruthy();
        expect(JSON.parse(fetched.mock.calls[0][1].body)).toEqual({
            operation: "snapshot",
        });
        expect(
            [...sidebar().querySelectorAll(".option.still")].map((one) => [
                one.querySelector("bdi").textContent,
                one.querySelector("small").textContent,
            ])
        ).toEqual([
            ["Mia", "Online"],
            ["Zed", "Offline"],
        ]);
        const manage = row("Friends and requests");
        expect(manage.querySelector("small").textContent).toBe("1");
        await act(async () => manage.click());
        const panel = document.querySelector("dialog[data-friends]");
        expect(sidebar()).toBeNull();
        expect(panel.textContent).toContain("Lou");
        await act(async () =>
            panel
                .querySelector<HTMLButtonElement>('[aria-label="Back"]')
                .click()
        );
        expect(document.querySelector("dialog[data-friends]")).toBeNull();
        expect(sidebar()).toBeTruthy();
        expect(menu().dataset.state).toBe("friends");
        await key("Escape");
        expect(sidebar()).toBeNull();
        expect(menu().dataset.state).toBe("menu");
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
        expect(sidebar().textContent).toContain(says);
    });

    test("a site without friends doesn't speak of them; people here stay", async () => {
        fetched.mockResolvedValue({
            ok: false,
            status: 503,
            json: async () => ({ error: "SOCIAL_NOT_CONFIGURED" }),
        });
        const openPeople = jest.fn();
        place.tools = [
            { id: "people", label: "People", badge: 8, onClick: openPeople },
        ];
        show();
        await open();
        await press("Friends");
        expect(sidebar().textContent).not.toContain("Your friends");
        await key("Escape");
        expect(sidebar()).toBeNull();
        expect(row("People").querySelector("small").textContent).toBe("8");
        await press("People");
        expect(openPeople).toHaveBeenCalledTimes(1);
        expect(menu()).toBeNull();
    });
});

describe("settings", () => {
    test("the sound, by its row and by M anywhere in the menu", async () => {
        show();
        await open();
        const sound = row("Sound");
        expect(sound.getAttribute("aria-checked")).toBe("true");
        await press("Sound");
        expect(soundStore().get().muted).toBe(true);
        expect(row("Sound off").getAttribute("aria-checked")).toBe("false");
        await key("KeyM");
        expect(soundStore().get().muted).toBe(false);
        await key("KeyC");
        expect(menu().dataset.state).toBe("controls");
        await key("KeyM");
        expect(soundStore().get().muted).toBe(true);
        // Home's own sounds aren't this switch's.
        place = { ...place, sound: undefined };
        show();
        await key("KeyM");
        expect(soundStore().get().muted).toBe(true);
        await key("Escape");
        expect(row("Sound")).toBeUndefined();
        expect(row("Sound off")).toBeUndefined();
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
        await open();
        await press("Settings");
        expect(menu().dataset.state).toBe("settings");
        expect(menu().querySelector("[data-pin]")).toBeTruthy();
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

    test("Controls opens the controller guide with none connected, and the way back", async () => {
        show();
        await open();
        await key("KeyC");
        expect(menu().dataset.state).toBe("controls");
        expect(menu().querySelector("[data-pin]")).toBeNull();
        expect(row("Controller").textContent).toContain("Set one up");
        await press("Controller");
        const panel = () =>
            document.querySelector<HTMLElement>("[data-controller-panel]");
        expect(oncyberMenuOpen()).toBe(false);
        expect(panel().querySelector("[data-controller-guide]")).toBeTruthy();
        const back = panel().querySelector<HTMLElement>(
            '[aria-label="Back to Controls"]'
        );
        await act(async () => back.click());
        expect(panel()).toBeNull();
        expect(menu().dataset.state).toBe("controls");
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
