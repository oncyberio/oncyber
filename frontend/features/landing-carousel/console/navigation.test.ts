import { PAD_BUTTONS } from "../../../../games/runtime/src/devices";
import { navigate, Navigation, samplePad, wrap } from "./navigation";
import { shortcuts } from "./shortcuts";
import {
    gameShelf,
    HOME_GAME_IDS,
    homeQuery,
    templateShelves,
} from "./catalog";
import type { LandingCard } from "../types";
import {
    staffPickGameCard,
    type StaffPickGame,
} from "@features/games/interface/staffPickCards";

const home: Navigation = {
    view: "home",
    shelf: "Galleries",
    previous: "Galleries",
};
it.each(["game", "Templates", "Hangouts"] as const)(
    "returns through Create from %s, preserving the starting shelf",
    (target) => {
        let state = navigate(navigate(home, "create"), target);
        state = navigate(state, "back");
        expect(state.view).toBe("create");
        expect(navigate(state, "back")).toEqual(home);
    }
);
it.each(["Templates", "Hangouts"] as const)(
    "goes from the %s grid to its shelf before leaving Create",
    (target) => {
        const templates = navigate(home, target);
        expect(navigate(navigate(templates, "grid"), "back")).toEqual(
            templates
        );
        expect(navigate(navigate(home, "Games"), "back").shelf).toBe("Games");
    }
);
it("curates social spaces without losing Studio cards or promoting locked rooms", () => {
    const room = (slug: string, tags: string[] = []) =>
        ({
            room: slug,
            id: "template-" + slug,
            templateStatus: "free",
            tags,
        } as LandingCard);
    const warehouse = room("cyberwarehouse");
    const loft = room("loft");
    const white = room("white-cube");
    const custom = room("new", ["hangout"]);
    const blank = room("blank");
    const lounge = room("icebreakerlounge");
    lounge.templateStatus = "uncollected";
    const source = [warehouse, white, custom, loft, blank, lounge];
    const { Hangouts, Templates } = templateShelves(source);
    expect(Hangouts).toEqual([loft, warehouse, custom, blank, lounge]);
    expect(Templates).toEqual([white, warehouse, custom, loft, blank, lounge]);
    expect(Hangouts.at(-1)).toBe(lounge);
    expect(source[0]).toBe(warehouse);
    loft.templateStatus = "uncollected";
    expect(templateShelves([blank, loft]).Hangouts[0]).toBe(blank);
});
it("returns from the coding brief to the game methods before Create", () => {
    const game = navigate(home, "game");
    expect(navigate(navigate(game, "brief"), "back")).toEqual(game);
    expect(navigate(navigate(game, "cloud"), "back")).toEqual(game);
});
it("wraps at both ends, including a shelf with no results", () => {
    expect([wrap(-1, 5), wrap(5, 5), wrap(0, 0)]).toEqual([4, 0, 0]);
});

function pad(button = -1, x = 0, y = 0) {
    return {
        buttons: Array.from({ length: 16 }, (_, i) => ({
            pressed: button === i,
            touched: false,
            value: 0,
        })),
        axes: [x, y],
    };
}
it.each([
    [0, "Enter"],
    [1, "Escape"],
    [2, "i"],
    [3, "/"],
    [4, "q"],
    [5, "e"],
    [8, "p"],
    [9, "Menu"],
    [10, "t"],
    [11, "v"],
] as const)("maps gamepad button %i to %s once per press", (i, key) => {
    const pressed = samplePad(pad(i), 100);
    expect(pressed.key).toBe(key);
    expect(samplePad(pad(i), 1000, pressed).key).toBe("");
    const released = samplePad(pad(), 1100, pressed);
    expect(samplePad(pad(i), 1200, released).key).toBe(key);
});
it("does with each button what the hint beside an action says", () => {
    const { browse, save, ...rest } = shortcuts;
    const names: Record<string, string> = { Enter: "Enter", Esc: "Escape" };
    for (const { key, buttons } of Object.values(rest))
        buttons.forEach((button, part) => {
            const written = key.split(" / ")[part];
            expect(
                samplePad(pad(PAD_BUTTONS.indexOf(button as any)), 0).key
            ).toBe(names[written] ?? written.toLowerCase());
        });
});

it("filters stick drift and repeats directions after an initial delay", () => {
    const start = samplePad(pad(-1, 0.45), 0);
    expect(start.key).toBe("");
    const first = samplePad(pad(-1, 0.7), 10, start);
    expect(first.key).toBe("ArrowRight");
    const hold = samplePad(pad(-1, 0.9), 100, first);
    expect(hold.key).toBe("");
    const repeat = samplePad(pad(15), 430, hold);
    expect(repeat.key).toBe("ArrowRight");
    expect(samplePad(pad(14), 435, repeat).key).toBe("ArrowLeft");
});

it.each([
    "lobby",
    "profile",
    "profileLink",
    "category",
    "q",
    "chain",
    "owner",
    "collection",
    "create",
    "templateSearch",
    "spaces",
])("preserves a %s deep link", (name) => {
    expect(homeQuery({ [name]: "1" })).toBe(false);
    expect(homeQuery({})).toBe(true);
    expect(homeQuery({ utm_source: "shared" })).toBe(true);
});

it("uses the real release thumbnail, merges public picks once and never synthesizes an absent Luna", () => {
    const game = (id: string) =>
        staffPickGameCard({
            id,
            title: id,
            thumbnail: "/" + id + ".jpg",
            players: { min: 1, max: 4 },
        } as StaffPickGame);
    const first = game("first");
    const luna = game(HOME_GAME_IDS[0]);
    const football = game("hotfoot");
    const basketball = game("hoop3000");
    const linked = game("linked");
    expect(gameShelf([first], [linked])).toEqual([]);
    expect(gameShelf([basketball], [football])).toEqual([football, basketball]);
    expect(
        gameShelf([first, basketball, luna], [luna, linked, football])
    ).toEqual([luna, football, basketball]);
    expect(luna.imageUrls).toEqual(["/luna-luna-1987.jpg"]);
});
