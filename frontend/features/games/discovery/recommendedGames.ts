import type { LandingCard } from "@features/landing-carousel/types";
import {
    gameIdOf,
    partyFit,
    playOf,
    rankGames,
    type Discovery,
} from "./rankGames";

type Card = Pick<LandingCard, "href" | "players" | "play"> &
    Partial<Pick<LandingCard, "tags">>;

// Joga3000 keeps its original address. Each sport offers the other even
// when the game just played is missing from this page's public feed.
const partners = new Map([
    ["hotfoot", "hoop3000"],
    ["hoop3000", "hotfoot"],
]);

/**
 * Up to two games for the whole group, with related games ahead of
 * equally good fits. Break remaining ties by going round the shelf.
 */
export function recommendedGames<T extends Card>(
    games: readonly T[],
    current: string,
    discovery: Discovery
): T[] {
    const at = games.findIndex((card) => gameIdOf(card) === current);
    const rest = [...games.slice(at + 1), ...games.slice(0, Math.max(0, at))];
    const { partySize } = discovery;
    const seen = new Set([current]);
    const eligible = rest.filter((card) => {
        const id = gameIdOf(card);
        if (!id || seen.has(id) || !partyFit(card, partySize).fits)
            return false;
        // A game with unknown capacity or a minimum above the party size
        // can stay on a general shelf, but we can't promise to take them.
        const play = playOf(card);
        if (partySize > 1 && (!play || play.min > partySize)) return false;
        seen.add(id);
        return true;
    });
    const tags = new Set(games[at]?.tags);
    tags.delete("game");
    const shared = (card: T) =>
        card.tags?.filter((tag) => tags.has(tag)).length ?? 0;
    eligible.sort((a, b) => shared(b) - shared(a));
    const ranked = rankGames(eligible, discovery);
    const partner = partners.get(current);
    const first = partner && ranked.find((card) => gameIdOf(card) === partner);
    if (first)
        return [first, ...ranked.filter((card) => card !== first)].slice(0, 2);
    return ranked.slice(0, 2);
}
