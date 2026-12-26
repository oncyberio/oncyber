import { useRef } from "react";
import { rankGames } from "@features/games/discovery/rankGames";
import type { GamesActivity } from "@features/games/discovery/gameActivity";
import type { LandingCard } from "../types";

export interface ShelfOrder {
    /** The cards' ids, in the order that is on the page. */
    ids: string[];
    /** For how many people, and whether live counts had their say. */
    size: number;
    live: boolean;
}
interface Now {
    /** Everyone who would play, 1 for the visitor alone. */
    partySize: number;
    activity: GamesActivity | null;
    /** The pointer is over the shelf. */
    held?: boolean;
    /** The visitor has picked a card. */
    touched?: boolean;
}

/**
 * The shelf's next order: the games that suit whoever is here come first
 * (docs/games/discovery.md). It is made when the page opens and when the
 * number of people changes, and once more when the first live counts arrive
 * and nobody has picked a card yet. Counts never move a card after that, and
 * nothing moves under a pointer: the order is asked for again when it leaves.
 */
export function nextOrder(
    before: ShelfOrder | undefined,
    games: readonly LandingCard[],
    { partySize, activity, held, touched }: Now
): ShelfOrder {
    const same =
        before?.ids.length === games.length &&
        games.every(({ id }) => before.ids.includes(id));
    if (same) {
        const others = before.size !== partySize;
        const first = !before.live && !!activity && !touched;
        if (held || (!others && !first)) return before;
    }
    return {
        ids: rankGames(games, { partySize, activity }).map(({ id }) => id),
        size: partySize,
        live: !!activity || (same && before.live),
    };
}

/** The games in that order, kept from one drawing to the next. */
export function useShelfOrder(games: readonly LandingCard[], now: Now) {
    const order = useRef<ShelfOrder>();
    const shown = useRef<{ games: typeof games; order: ShelfOrder }>();
    const cards = useRef<LandingCard[]>([]);
    order.current = nextOrder(order.current, games, now);
    if (
        shown.current?.games !== games ||
        shown.current.order !== order.current
    ) {
        shown.current = { games, order: order.current };
        cards.current = order.current.ids.map((id) =>
            games.find((card) => card.id === id)
        );
    }
    return cards.current;
}
