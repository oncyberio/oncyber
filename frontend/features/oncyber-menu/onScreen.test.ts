/** @jest-environment jsdom */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import {
    forgetOnScreen,
    isPart,
    onScreen,
    putOnScreen,
    readParts,
    starts,
    useOnScreen,
    type Here,
    type Part,
} from "./onScreen";

const game: Here = { place: "/games/joga", kind: "game" };
const gallery: Here = { place: "/spaces/one", kind: "gallery" };
const hangout: Here = { place: "/spaces/cafe", kind: "hangout" };
const PARTS: Part[] = ["emotes", "account", "people", "party", "settings"];
const begins = (here: Here) => PARTS.filter((part) => starts(part, here));

beforeEach(() => {
    localStorage.clear();
    forgetOnScreen();
});

it("leaves a game its screen, and gives our own places what they had", () => {
    expect(begins(game)).toEqual([]);
    expect(begins(gallery)).toEqual(["account"]);
    expect(begins(hangout)).toEqual(["emotes", "account"]);
});

it("begins a game with what its maker asks for", () => {
    expect(begins({ ...game, screen: ["people", "party"] })).toEqual([
        "people",
        "party",
    ]);
    // Also with nothing at all.
    expect(begins({ ...game, screen: [] })).toEqual([]);
});

it("takes from a game only the parts there are", () => {
    expect(readParts(["people", "wallet", 3, null, "controls"])).toEqual([
        "people",
    ]);
    expect(readParts([])).toEqual([]);
    // Nonsense is no wish at all: the game begins like any other.
    expect(readParts("people")).toBeUndefined();
    expect(readParts(undefined)).toBeUndefined();
});

it("keeps to what the visitor did when a game asks for more", () => {
    const asks: Here = { ...game, screen: ["party"] };
    putOnScreen("party", asks, false);
    putOnScreen("people", game, true);
    expect(onScreen("party", asks)).toBe(false);
    expect(onScreen("people", asks)).toBe(true);
});

it("pins a panel in this place, and in no other", () => {
    putOnScreen("people", game, true);
    expect(onScreen("people", game)).toBe(true);
    expect(onScreen("people", gallery)).toBe(false);
    expect(onScreen("people", { ...game, place: "/games/hoop" })).toBe(false);
});

it("is as it was left the next time", () => {
    putOnScreen("settings", game, true);
    putOnScreen("account", gallery, false);
    forgetOnScreen();
    expect(onScreen("settings", game)).toBe(true);
    expect(onScreen("account", gallery)).toBe(false);
    expect(onScreen("account", game)).toBe(false);
    putOnScreen("settings", game, false);
    putOnScreen("account", gallery, true);
    forgetOnScreen();
    expect(onScreen("settings", game)).toBe(false);
    expect(onScreen("account", gallery)).toBe(true);
});

it("remembers only what differs from how a place begins", () => {
    putOnScreen("people", game, true);
    putOnScreen("people", game, false);
    expect(localStorage.getItem("oncyber:on-screen")).toBe("[]");
});

it("remembers the places last changed, and not every one ever visited", () => {
    for (let i = 0; i < 70; i++)
        putOnScreen("people", { ...game, place: `game ${i}` }, true);
    forgetOnScreen();
    expect(onScreen("people", { ...game, place: "game 0" })).toBe(false);
    expect(onScreen("people", { ...game, place: "game 10" })).toBe(true);
    expect(onScreen("people", { ...game, place: "game 69" })).toBe(true);
});

it("starts from nothing where something else is stored", () => {
    for (const other of [
        "{",
        "null",
        "7",
        '["chat","sofa",3]',
        '[["/spaces/one",{"sofa":true,"emotes":"yes"}]]',
    ]) {
        localStorage.setItem("oncyber:on-screen", other);
        forgetOnScreen();
        expect(onScreen("emotes", gallery)).toBe(false);
        expect(onScreen("account", gallery)).toBe(true);
    }
});

it("holds for this visit where nothing can be stored", () => {
    const set = jest
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
            throw new Error("QuotaExceededError");
        });
    putOnScreen("emotes", gallery, true);
    expect(onScreen("emotes", gallery)).toBe(true);
    set.mockRestore();
});

it("tells whoever draws a part when it is switched", () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    let screen: ReturnType<typeof useOnScreen>;
    const Reader = () => ((screen = useOnScreen(gallery)), null);
    const root = createRoot(document.createElement("div"));
    act(() => root.render(createElement(Reader)));
    expect(screen.has("emotes")).toBe(false);
    act(() => screen.put("emotes", true));
    expect(screen.has("emotes")).toBe(true);
    act(() => putOnScreen("emotes", gallery, false));
    expect(screen.has("emotes")).toBe(false);
    act(() => root.unmount());
});

it("keeps chat available and controls in the main menu even after an old pin", () => {
    expect(
        ["chat", "people", "controls", "voice", "more", null].filter(isPart)
    ).toEqual(["people"]);
    localStorage.setItem(
        "oncyber:on-screen",
        JSON.stringify([
            [game.place, { controls: true, chat: false, people: true }],
        ])
    );
    forgetOnScreen();
    expect(onScreen("people", game)).toBe(true);
    putOnScreen("party", game, true);
    expect(JSON.parse(localStorage.getItem("oncyber:on-screen"))).toEqual([
        [game.place, { people: true, party: true }],
    ]);
});
