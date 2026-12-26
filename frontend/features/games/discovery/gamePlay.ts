/**
 * Who a game is for: what its card says about playing alone, with friends
 * and against strangers. Derived from what game.json already declares (the
 * party block and `listing.players`, docs/games/listing.md) plus the one
 * thing only the game knows, `party.matchmaking`. The home ranks its
 * shelf by it (rankGames.ts).
 */
export interface GamePlay {
    /** Smallest group that can come: 1 where a lone visitor has something to do. */
    min: number;
    /** Largest party that can play together, up to 8. */
    max: number;
    /** One person can play it with nobody else. */
    solo: boolean;
    /** It seats strangers together: a lone visitor can find a match. */
    matchmaking: boolean;
    /** Party sizes with something of their own (1 v 1, co-op, teams), 2 to 8. */
    formats: number[];
}

/** The page caps a party at eight (room/gameParty.ts). */
export const PARTY_MAX = 8;

interface Declared {
    players?: { min: number; max: number } | null;
    partySizes?: readonly number[] | null;
    matchmaking?: boolean;
}

const whole = (value: unknown, low: number, high: number): value is number =>
    Number.isInteger(value) &&
    (value as number) >= low &&
    (value as number) <= high;

/**
 * What a record says, read cautiously: one published before
 * `party.matchmaking` existed offers none, and one with no usable player
 * counts is a game for one.
 */
export function gamePlay(game: Declared): GamePlay {
    const low = whole(game.players?.min, 1, 500) ? game.players.min : 1;
    const high = whole(game.players?.max, low, 500) ? game.players.max : low;
    const formats = Array.from(
        new Set(
            (Array.isArray(game.partySizes) ? game.partySizes : []).filter(
                (size) => whole(size, 2, Math.min(PARTY_MAX, high))
            )
        )
    ).sort((a, b) => a - b);
    const solo = low === 1;
    const matchmaking = game.matchmaking === true;
    return {
        min: solo || matchmaking ? 1 : formats[0] ?? Math.min(low, PARTY_MAX),
        max: formats.at(-1) ?? Math.min(high, PARTY_MAX),
        solo,
        matchmaking,
        formats,
    };
}

/** A `play` that came over the network, or undefined when it is not one. */
export function readGamePlay(value: any): GamePlay | undefined {
    if (
        !whole(value?.min, 1, PARTY_MAX) ||
        !whole(value.max, value.min, PARTY_MAX) ||
        !Array.isArray(value.formats)
    )
        return undefined;
    return {
        min: value.min,
        max: value.max,
        solo: value.solo === true,
        matchmaking: value.matchmaking === true,
        formats: value.formats.filter((size: unknown) =>
            whole(size, 2, PARTY_MAX)
        ),
    };
}
