import { PARTY_MAX, type GamePlay } from "./gamePlay";

/** An English text to translate, and what stands in its {braces}. */
export interface PlayText {
    text: string;
    values?: Record<string, string | number>;
}
/**
 * How a game can be played, for the sign on its card and its tile: what
 * someone has to know before they ask a friend along. Who is in it now is
 * said apart (gameActivity.ts).
 */
export interface PlayWith {
    /** Alone, with friends, against strangers. In a party: who still fits. */
    how: PlayText;
    /** For how many: "1 to 6 players", "2 or 4 players". */
    many: PlayText;
    /** The same on a tile: "Solo", "1–6", "2 or 4". */
    short: PlayText;
    /** Places at its largest table, the visitor's included. */
    seats: number;
}

const range = (low: number, high: number) =>
    Array.from({ length: Math.max(0, high - low + 1) }, (_, i) => low + i);

/** Every number of people it can be played by, the smallest first. */
export function playerCounts({
    solo,
    matchmaking,
    min,
    max,
    formats,
}: GamePlay) {
    const together = formats.length
        ? formats
        : // Alone at a table for strangers is not yet a match.
          range(Math.max(2, matchmaking ? 2 : min), Math.min(max, PARTY_MAX));
    return solo || !together.length ? [1, ...together] : [...together];
}

/** `here` is everyone who would play now, the visitor included. */
export function playWith(play: GamePlay, here = 1): PlayWith {
    const counts = playerCounts(play);
    const [low] = counts;
    const high = counts[counts.length - 1];
    const unbroken = high - low === counts.length - 1;
    const list = counts.slice(0, -1).join(", ");
    return {
        how: howItIsPlayed(play, high, here),
        many:
            high === 1
                ? { text: "1 player" }
                : low === high
                ? { text: "{count} players", values: { count: high } }
                : unbroken
                ? { text: "{low} to {high} players", values: { low, high } }
                : {
                      text: "{list} or {last} players",
                      values: { list, last: high },
                  },
        short:
            high === 1
                ? { text: "Solo" }
                : low === high
                ? { text: `${high}` }
                : unbroken || counts.length > 2
                ? { text: `${low}–${high}` }
                : { text: "{list} or {last}", values: { list, last: high } },
        seats: high,
    };
}

function howItIsPlayed(
    { solo, matchmaking }: GamePlay,
    seats: number,
    here: number
): PlayText {
    if (seats === 1) return { text: "Solo" };
    if (here > 1 && here < seats)
        return {
            text: "Room for {count} more",
            values: { count: seats - here },
        };
    if (here === seats) return { text: "Everyone fits" };
    return {
        text: solo
            ? matchmaking
                ? "Solo, with friends or in a match"
                : "Solo or with friends"
            : matchmaking
            ? "With friends or in a match"
            : "With friends",
    };
}
