import { gamePlay } from "./gamePlay";
import { playerCounts, playWith, type PlayText } from "./playWith";

const say = ({ text, values = {} }: PlayText) =>
    text.replace(/\{(\w+)\}/g, (_, key) => String(values[key]));
const sign = (game: Parameters<typeof gamePlay>[0], here?: number) => {
    const { how, many, short, seats } = playWith(gamePlay(game), here);
    return [say(how), say(many), say(short), seats];
};
const alone = { min: 1, max: 1 };
const eight = { min: 1, max: 8 };
const three = { min: 1, max: 3 };

test("a game for one says so", () => {
    expect(sign({ players: alone })).toEqual(["Solo", "1 player", "Solo", 1]);
    expect(sign({ players: null })).toEqual(["Solo", "1 player", "Solo", 1]);
    // A party of three doesn't change what the game is.
    expect(sign({ players: alone }, 3)).toEqual([
        "Solo",
        "1 player",
        "Solo",
        1,
    ]);
});

test("a game for one or more has a seat for everyone", () => {
    expect(sign({ players: eight, partySizes: [2, 3, 4, 5, 6, 7, 8] })).toEqual(
        ["Solo or with friends", "1 to 8 players", "1–8", 8]
    );
    // A crowded world still takes a party of eight.
    expect(sign({ players: { min: 1, max: 40 } })[3]).toBe(8);
});

test("a game that needs others says how many", () => {
    expect(sign({ players: { min: 2, max: 2 }, partySizes: [2] })).toEqual([
        "With friends",
        "2 players",
        "2",
        2,
    ]);
    expect(sign({ players: { min: 2, max: 4 }, partySizes: [2, 4] })).toEqual([
        "With friends",
        "2 or 4 players",
        "2 or 4",
        4,
    ]);
    expect(sign({ players: { min: 3, max: 6 } })).toEqual([
        "With friends",
        "3 to 6 players",
        "3–6",
        6,
    ]);
});

test("sizes with a gap are named, and shortened on a tile", () => {
    const game = { players: eight, partySizes: [2, 4, 8] };
    expect(playerCounts(gamePlay(game))).toEqual([1, 2, 4, 8]);
    expect(sign(game)).toEqual([
        "Solo or with friends",
        "1, 2, 4 or 8 players",
        "1–8",
        8,
    ]);
});

test("a match with strangers is one more way in", () => {
    const match = { players: three, matchmaking: true };
    expect(sign(match)[0]).toBe("Solo, with friends or in a match");
    const table = { players: { min: 2, max: 4 }, matchmaking: true };
    expect(sign(table).slice(0, 2)).toEqual([
        "With friends or in a match",
        "2 to 4 players",
    ]);
});

test("a party hears how many more can come", () => {
    const game = { players: eight };
    expect(sign(game, 3).slice(0, 2)).toEqual([
        "Room for 5 more",
        "1 to 8 players",
    ]);
    expect(sign(game, 8)[0]).toBe("Everyone fits");
    // Too many for it: the button beside it says that.
    expect(sign({ players: three }, 5)[0]).toBe("Solo or with friends");
});
