/** @jest-environment jsdom */
import catalogue from "@components/_3DExhibit-v2/three/factory/player/vrms.json";
import { padOwner } from "../../../games/runtime/src/players";
import { resetPadState } from "../../../games/runtime/src/pad";
import {
    addLocalPlayer,
    ASK_MS,
    AWAY_MS,
    joinAsked,
    joinLocalPlayer,
    LOCAL_AVATARS,
    localPlayers,
    readLocalPlayers,
    removeLocalPlayer,
    resetLocalPlayers,
    setLocalLimit,
    stepLocalPlayers,
} from "./localPlayers";

const A = 0;
const B = 1;
const LEFT = 14;
const RIGHT = 15;
let pads: any[];
let now = 0;
const plug = (index: number, id = `Pad ${index}`) =>
    (pads[index] = {
        id,
        index,
        connected: true,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({
            pressed: false,
            value: 0,
        })),
    });
const step = (ms = 16) => stepLocalPlayers((now += ms));
const press = (index: number, button: number) => {
    pads[index].buttons[button] = { pressed: true, value: 1 };
    step();
    pads[index].buttons[button] = { pressed: false, value: 0 };
    step();
};
beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    resetPadState();
    resetLocalPlayers();
    pads = [];
    plug(0);
    plug(1);
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => pads,
    });
    jest.spyOn(performance, "now").mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

test("their avatars are the catalogue's own", () => {
    const known = Object.values(catalogue) as any[];
    for (const { id, name, url, image } of LOCAL_AVATARS)
        expect(known.find((one) => one.id === id)).toMatchObject({
            name,
            url,
            image,
        });
});

test("Home confirms once and hands the player's pad and avatar to games", () => {
    press(0, A);
    pads[1].buttons[A] = { pressed: true, value: 1 };
    stepLocalPlayers((now += 16), true);
    expect(localPlayers().asking).toBeNull();
    joinLocalPlayer(1, "regulars-orbit");
    step();
    expect(localPlayers().asking).toBeNull();
    expect(padOwner(1)).toBe("player-2");
    expect(JSON.parse(sessionStorage.getItem("oncyber:local-players"))).toEqual(
        [{ slot: 2, pad: 1, padId: "Pad 1", avatar: "regulars-orbit" }]
    );
    expect(() => joinLocalPlayer(1, "regulars-tide")).toThrow();
    expect(() => joinLocalPlayer(9, "regulars-tide")).toThrow();
    removeLocalPlayer(2);
    expect(sessionStorage.getItem("oncyber:local-players")).toBeNull();
});

test("a reconnect on Home cannot take the host's identical controller", () => {
    plug(0, "Wireless Controller");
    plug(1, "Wireless Controller");
    stepLocalPlayers(now, true);
    joinLocalPlayer(1, "regulars-orbit");
    pads.pop();
    stepLocalPlayers((now += 16), true);
    expect(localPlayers().players[0].pad).toBe(-1);
    expect(padOwner(0)).toBe("");
    plug(3, "Wireless Controller");
    stepLocalPlayers((now += 16), true);
    expect(localPlayers().players[0].pad).toBe(3);
    expect(padOwner(3)).toBe("player-2");
});

test("a second controller is asked about, and joins with its own button", () => {
    press(0, A);
    expect(localPlayers().asking).toBeNull();
    // Its first press already moves nobody.
    expect(padOwner(1)).toBeNull();
    press(1, A);
    // The press that brought up the question doesn't answer it.
    expect(localPlayers().asking).toMatchObject({ slot: 2, pad: 1 });
    expect(padOwner(1)).toBeNull();
    const first = localPlayers().asking.avatar;
    press(1, RIGHT);
    expect(localPlayers().asking.avatar).not.toBe(first);
    press(1, LEFT);
    expect(localPlayers().asking.avatar).toBe(first);
    press(0, A);
    expect(localPlayers().asking).not.toBeNull();
    press(1, A);
    expect(localPlayers()).toMatchObject({
        asking: null,
        players: [{ slot: 2, pad: 1, avatar: first }],
    });
    expect(padOwner(1)).toBe("player-2");
    expect(JSON.parse(sessionStorage.getItem("oncyber:local-players"))).toEqual(
        localPlayers().players
    );
});

test("the same person's other controller is left alone after they say so", () => {
    press(0, A);
    press(1, A);
    press(1, B);
    press(1, A);
    expect(localPlayers()).toMatchObject({ asking: null, players: [] });
    expect(padOwner(1)).toBe("");
});

test("a question nobody answers goes away, and comes back on a press", () => {
    press(0, A);
    press(1, A);
    step(ASK_MS + 1);
    expect(localPlayers().asking).toBeNull();
    press(1, A);
    expect(localPlayers().asking).not.toBeNull();
});

test("with the keyboard and one controller, the controller can be given", () => {
    pads.length = 1;
    press(0, A);
    addLocalPlayer();
    expect(localPlayers().adding).toBe(true);
    press(0, A);
    expect(localPlayers().asking).toMatchObject({ slot: 2, pad: 0 });
    joinAsked();
    expect(localPlayers().players).toHaveLength(1);
});

test("an unplugged controller has a while to come back", () => {
    press(0, A);
    press(1, A);
    joinAsked();
    const [, second] = pads;
    pads.length = 1;
    step();
    expect(localPlayers().players[0].pad).toBe(-1);
    step(AWAY_MS - 100);
    pads[2] = { ...second, index: 2 };
    step();
    expect(localPlayers().players[0].pad).toBe(2);
    pads.length = 1;
    step();
    step(AWAY_MS + 100);
    expect(localPlayers().players).toEqual([]);
});

test("nobody is asked where the world takes one, and four is the most", () => {
    setLocalLimit(1);
    press(0, A);
    press(1, A);
    expect(localPlayers().asking).toBeNull();
    setLocalLimit(4);
    [2, 3, 4].forEach((index) => plug(index));
    for (const index of [1, 2, 3]) {
        press(index, A);
        joinAsked();
    }
    press(4, A);
    expect(localPlayers()).toMatchObject({ asking: null });
    expect(localPlayers().players.map((one) => one.slot)).toEqual([2, 3, 4]);
    expect(new Set(localPlayers().players.map((one) => one.avatar)).size).toBe(
        3
    );
    removeLocalPlayer(3);
    press(2, A);
    expect(localPlayers().asking).toBeNull();
    press(4, A);
    expect(localPlayers().asking).toMatchObject({ slot: 3 });
});

test("what is kept for the tab is checked when it is read", () => {
    expect(readLocalPlayers("junk")).toEqual([]);
    expect(
        readLocalPlayers([
            { slot: 2, pad: 1, padId: "x", avatar: "https://bad.example" },
            { slot: 2, pad: 3 },
            { slot: 9 },
            null,
        ])
    ).toEqual([{ slot: 2, pad: 1, padId: "x", avatar: LOCAL_AVATARS[0].id }]);
});
