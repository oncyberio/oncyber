import { navigate, Navigation, samplePad, wrap } from "./navigation";
import { gameShelf, homeQuery, LUNA } from "./catalog";
import {
    staffPickGameCard,
    type StaffPickGame,
} from "@features/games/interface/staffPickCards";

const home: Navigation = {
    view: "home",
    shelf: "Galleries",
    previous: "Galleries",
};
it.each(["game", "Templates"] as const)(
    "returns through Create from %s, preserving the starting shelf",
    (target) => {
        let state = navigate(navigate(home, "create"), target);
        state = navigate(state, "back");
        expect(state.view).toBe("create");
        expect(navigate(state, "back")).toEqual(home);
    }
);
it("goes from a template grid to the template shelf before leaving Create", () => {
    const templates = navigate(home, "Templates");
    expect(navigate(navigate(templates, "grid"), "back")).toEqual(templates);
    expect(navigate(navigate(home, "Games"), "back").shelf).toBe("Games");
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
    [8, "s"],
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
    const luna = game(LUNA.split("/").pop());
    const linked = game("linked");
    expect(gameShelf([first], [linked])).toEqual([first, linked]);
    expect(gameShelf([first, luna], [luna, linked])).toEqual([
        luna,
        first,
        linked,
    ]);
    expect(luna.imageUrls).toEqual(["/luna-luna-1987.jpg"]);
});
