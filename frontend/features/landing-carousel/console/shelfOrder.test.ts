import type { LandingCard } from "../types";
import { nextOrder } from "./shelfOrder";

const game = (id: string, max: number, formats: number[], solo = true) =>
    ({
        id: "game-" + id,
        title: id,
        href: "/games/" + id,
        play: {
            min: solo ? 1 : 2,
            max,
            solo,
            matchmaking: !solo,
            formats,
        },
    } as unknown as LandingCard);
const puzzle = game("puzzle", 1, []);
const duel = game("duel", 2, [2], false);
const teams = game("teams", 8, [4, 6, 8]);
const shelf = [duel, teams, puzzle];
const names = (order: { ids: string[] }) =>
    order.ids.map((id) => id.replace("game-", ""));
const live = (id: string) => ({
    [id]: { humans: 3, looking: 1, seats: 1, playing: 2, waiting: true },
});
const alone = { partySize: 1, activity: null };

test("puts first what suits whoever is here, and hides nothing", () => {
    const one = nextOrder(undefined, shelf, alone);
    expect(names(one)).toEqual(["teams", "puzzle", "duel"]);
    const two = nextOrder(one, shelf, { partySize: 2, activity: null });
    expect(names(two)).toEqual(["duel", "teams", "puzzle"]);
    const four = nextOrder(two, shelf, { partySize: 4, activity: null });
    expect(names(four)).toEqual(["teams", "duel", "puzzle"]);
    // Back to one: the order they had alone.
    expect(names(nextOrder(four, shelf, alone))).toEqual(names(one));
});

test("live counts order it once, while nobody has picked a card", () => {
    const quiet = nextOrder(undefined, shelf, alone);
    const waiting = { partySize: 1, activity: live("duel") };
    const first = nextOrder(quiet, shelf, waiting);
    expect(names(first)[0]).toBe("duel");
    // From now on people come and go without moving anything.
    expect(
        nextOrder(first, shelf, { partySize: 1, activity: live("teams") })
    ).toBe(first);
    // Once a card is picked the shelf stays as it is.
    expect(nextOrder(quiet, shelf, { ...waiting, touched: true })).toBe(quiet);
});

test("nothing moves under the pointer, and it moves when that leaves", () => {
    const one = nextOrder(undefined, shelf, alone);
    const two = { partySize: 2, activity: null };
    const held = nextOrder(one, shelf, { ...two, held: true });
    expect(held).toBe(one);
    expect(names(nextOrder(held, shelf, two))[0]).toBe("duel");
});

test("a shelf with other games is ordered at once", () => {
    const one = nextOrder(undefined, [duel, puzzle], alone);
    const more = nextOrder(one, shelf, { ...alone, held: true });
    expect(names(more)).toEqual(["teams", "puzzle", "duel"]);
    expect(nextOrder(undefined, [], alone).ids).toEqual([]);
});
