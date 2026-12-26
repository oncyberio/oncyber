import { staffPickGameCards } from "../interface/staffPickCards";
import { publicGameEntry } from "../publish/searchGames";
import { gamePlay, readGamePlay } from "./gamePlay";
import { recommendedGames } from "./recommendedGames";
import {
    actionHref,
    asksForMatch,
    gameIdOf,
    partyFit,
    playOf,
    primaryAction,
    rankGames,
} from "./rankGames";

const game = (
    id: string,
    players: [number, number],
    partySizes: number[] = [],
    matchmaking = false
) => ({
    id,
    href: `/games/${id}`,
    players: { min: players[0], max: players[1] },
    play: gamePlay({
        players: { min: players[0], max: players[1] },
        partySizes,
        matchmaking,
    }),
});
const puzzle = game("puzzle", [1, 1]);
const duel = game("duel", [2, 2], [2], true);
const hoops = game("hoops", [1, 4], [2, 4], true);
const tag = game("tag", [1, 8], [2, 3, 4, 5, 6, 7, 8]);
const trio = game("trio", [3, 6], [3, 4, 5, 6]);
const shelf = [trio, duel, puzzle, hoops, tag];
const order = (cards: { id: string }[]) => cards.map((card) => card.id);
const live = (waiting: boolean, looking = waiting ? 1 : 0) => ({
    humans: 9,
    looking,
    seats: looking,
    playing: 0,
    waiting,
});

describe("what a game says about itself", () => {
    it("comes from the party block and the player counts", () => {
        expect(hoops.play).toEqual({
            min: 1,
            max: 4,
            solo: true,
            matchmaking: true,
            formats: [2, 4],
        });
        // Two strangers can meet in it, so someone alone can come.
        expect(duel.play).toMatchObject({ min: 1, max: 2, solo: false });
        expect(trio.play).toMatchObject({ min: 3, max: 6, solo: false });
    });

    it("is read cautiously from a record made before it", () => {
        expect(gamePlay({ players: { min: 1, max: 40 } })).toEqual({
            min: 1,
            max: 8,
            solo: true,
            matchmaking: false,
            formats: [],
        });
        expect(gamePlay({ players: null, partySizes: null })).toEqual({
            min: 1,
            max: 1,
            solo: true,
            matchmaking: false,
            formats: [],
        });
        expect(
            gamePlay({ players: { min: 1, max: 3 }, partySizes: [8, 2, 2, 0] })
                .formats
        ).toEqual([2]);
    });

    it("survives the feed to the landing's card, and nothing malformed does", () => {
        const entry = {
            ...hoops,
            title: "Hoops",
            tagline: "",
            description: "",
            thumbnail: "",
            partySizes: [2, 4],
            matchmaking: true,
            tags: [],
        } as any;
        const [card] = staffPickGameCards(
            JSON.parse(JSON.stringify([publicGameEntry(entry)]))
        );
        expect(card.play).toEqual(hoops.play);
        for (const bad of [null, {}, { min: 1, max: 99, formats: [] }, "4"])
            expect(readGamePlay(bad)).toBeUndefined();
        // An older feed: the counts alone, and still a play.
        const [old] = staffPickGameCards([
            { id: "old", title: "Old", players: { min: 1, max: 2 } },
        ]);
        expect(old.play).toMatchObject({ solo: true, max: 2, formats: [] });
    });
});

describe("the order games are offered in", () => {
    it("alone: games to play alone first, then those that find a match", () => {
        expect(order(rankGames(shelf, { partySize: 1 }))).toEqual([
            "puzzle",
            "hoops",
            "tag",
            "duel",
            "trio",
        ]);
    });

    it("alone: someone waiting for a match comes before all", () => {
        expect(
            order(
                rankGames(shelf, {
                    partySize: 1,
                    activity: { duel: live(true) },
                })
            )[0]
        ).toBe("duel");
    });

    it("two: 1 v 1 and co-op first, a solo game last", () => {
        expect(order(rankGames(shelf, { partySize: 2 }))).toEqual([
            "duel",
            "hoops",
            "tag",
            "trio",
            "puzzle",
        ]);
    });

    it("more: games that take the whole party, too small ones last", () => {
        expect(order(rankGames(shelf, { partySize: 3 }))).toEqual([
            "trio",
            "tag",
            "hoops",
            "duel",
            "puzzle",
        ]);
        expect(order(rankGames(shelf, { partySize: 8 }))[0]).toBe("tag");
    });

    it("never drops, copies or changes a card", () => {
        const odd = [
            { id: "space", href: "/spaces/x" },
            { id: "old", href: "/games/old" },
            ...shelf,
        ];
        for (const partySize of [0, 1, 2, 3, 8, 40, NaN]) {
            const ranked = rankGames(odd, { partySize });
            expect(ranked).toHaveLength(odd.length);
            for (const card of odd) expect(ranked).toContain(card);
        }
    });

    it("keeps the order given for ties and through live counts that move", () => {
        const same = [tag, game("b", [1, 8], [2]), game("a", [1, 8], [2])];
        expect(order(rankGames(same, { partySize: 1 }))).toEqual([
            "tag",
            "b",
            "a",
        ]);
        const at = (humans: number) =>
            order(
                rankGames(shelf, {
                    partySize: 1,
                    activity: {
                        tag: { ...live(false), humans },
                        hoops: { ...live(false, 2), humans: 1 },
                    },
                })
            );
        expect(at(1)).toEqual(at(900));
        expect(at(1)).toEqual(order(rankGames(shelf, { partySize: 1 })));
    });
});

describe("what the button says", () => {
    const label = (card: any, partySize: number) =>
        primaryAction(card, { partySize }).label;

    it("follows the party and the game", () => {
        expect(label(puzzle, 1)).toBe("Play");
        expect(label(hoops, 1)).toBe("Find match");
        expect(label(duel, 1)).toBe("Find match");
        expect(label(hoops, 2)).toBe("Play together");
        expect(label(tag, 5)).toBe("Play together");
    });

    it("says why when the party can't play it as they are", () => {
        expect(primaryAction(duel, { partySize: 3 })).toEqual({
            kind: "play",
            label: "Play",
            reason: "Up to 2 players",
        });
        expect(primaryAction(puzzle, { partySize: 2 }).reason).toBe(
            "Single player"
        );
        expect(partyFit(hoops, 3).reason).toBe("For 2 or 4 players");
        expect(partyFit(trio, 1).reason).toBe("Needs 3 players");
        expect(partyFit(hoops, 2)).toEqual({ fits: true, reason: "" });
    });

    it("opens a search for a match, and only then", () => {
        expect(actionHref(duel, { kind: "find-match" })).toBe(
            "/games/duel?match=1"
        );
        expect(actionHref(duel, { kind: "play" })).toBe("/games/duel");
        expect(
            actionHref({ href: "/games/a?x=1#top" }, { kind: "find-match" })
        ).toBe("/games/a?x=1&match=1#top");
        expect(asksForMatch("?match=1")).toBe(true);
        for (const search of ["", "?match=0", "?matched=1"])
            expect(asksForMatch(search)).toBe(false);
    });
});

it("goes round the games for the next one, among those that suit", () => {
    const next = (current: string, partySize: number) =>
        recommendedGames(shelf, current, { partySize })[0]?.id ?? null;
    expect(next("tag", 1)).toBe("puzzle");
    // From puzzle on to hoops, not back to the game before.
    expect(next("puzzle", 1)).toBe("hoops");
    expect([next("duel", 2), next("hoops", 2), next("tag", 2)]).toEqual([
        "hoops",
        "tag",
        "duel",
    ]);
    expect(next("tag", 7)).toBeNull();
    expect(next("not-listed", 8)).toBe("tag");
    expect(recommendedGames([], "tag", { partySize: 1 })).toEqual([]);
});

it("pairs the two sports, only when published and the whole group fits", () => {
    const football = game("hotfoot", [1, 8], [2, 3, 4]);
    const basketball = game("hoop3000", [1, 4], [2, 4]);
    const games = [football, tag, puzzle, basketball, basketball, football];
    const picks = (from: string, partySize: number) =>
        order(recommendedGames(games, from, { partySize }));
    expect(picks("hotfoot", 2)).toEqual(["hoop3000", "tag"]);
    expect(picks("hoop3000", 1)).toEqual(["hotfoot", "tag"]);
    expect(picks("hotfoot", 3)).toEqual(["tag"]);
    expect(recommendedGames([football], "hotfoot", { partySize: 2 })).toEqual(
        []
    );
});

it("favours shared tags among equal fits, skipping unknown and undersized groups", () => {
    const same = { ...hoops, tags: ["game", "sports"] };
    const games = [
        { ...tag, tags: ["game", "sports"] },
        { id: "old", href: "/games/old" },
        game("needs-three", [3, 5]),
        duel,
        same,
        same,
    ];
    expect(order(recommendedGames(games, "tag", { partySize: 2 }))).toEqual([
        "hoops",
        "duel",
    ]);
    expect(
        recommendedGames(games.slice(0, 3), "tag", { partySize: 2 })
    ).toEqual([]);
});

it("knows a card's game by where it goes", () => {
    expect(gameIdOf({ href: "/games/luna-luna?x=1" })).toBe("luna-luna");
    expect(gameIdOf({ href: "/spaces/x" })).toBeNull();
    expect(gameIdOf({ href: "/games/%E0%A4%A" })).toBeNull();
    expect(playOf({ href: "/spaces/x" })).toBeNull();
});
