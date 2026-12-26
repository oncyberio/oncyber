import type { LandingCard } from "@features/landing-carousel/types";
import { gameIdOf, partyFit, rankGames, type Discovery } from "./rankGames";

/**
 * The game to go to from this one: the best for the party among the rest,
 * going round the list so that two presses don't lead back and forth
 * between the same two. Null when none of the others suits them.
 */
export function nextGame<
    T extends Pick<LandingCard, "href" | "players" | "play">
>(games: readonly T[], current: string, discovery: Discovery): T | null {
    const at = games.findIndex((card) => gameIdOf(card) === current);
    const rest = [...games.slice(at + 1), ...games.slice(0, Math.max(0, at))];
    const [first] = rankGames(rest, discovery);
    return first && partyFit(first, discovery.partySize).fits ? first : null;
}
