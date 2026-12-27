import { spaceKind } from "@features/content-host/spaceKind";
import type { GamesActivity } from "@features/games/discovery/gameActivity";
import { gameIdOf, rankGames } from "@features/games/discovery/rankGames";
import { isGame } from "@features/landing-carousel/console/catalog";
import { fetchLandingFeed } from "@features/landing-carousel/data";
import type { LandingCard } from "@features/landing-carousel/types";

/** Where to go next, along the top of the Start screen. */
export const PLACES = 5;
const GAMES = 3;

export interface PlacesFor {
    /** The place the visitor is in, by its address and its id. */
    path: string;
    id?: string;
    /** The game the party is in, which comes first. */
    partyGame?: string;
    partySize: number;
    activity?: GamesActivity | null;
}

/**
 * Up to three games, ranked for this many people, then somewhere to meet
 * and galleries to look around. Never the place the visitor is in.
 */
export function pickPlaces(
    cards: readonly LandingCard[],
    { path, id, partyGame, partySize, activity }: PlacesFor
): LandingCard[] {
    const seen = new Set<string>();
    const others = cards.filter((card) => {
        const at = card.href.split(/[?#]/)[0];
        const taken = at === path || (!!id && card.id === id) || seen.has(at);
        seen.add(at);
        return !taken && (card.imageUrls.length > 0 || isGame(card));
    });
    const ranked = rankGames(others.filter(isGame), { partySize, activity });
    const theirs = ranked.filter((card) => gameIdOf(card) === partyGame);
    const games = [
        ...theirs,
        ...ranked.filter((card) => !theirs.includes(card)),
    ].slice(0, GAMES);
    const spaces = others.filter((card) => !isGame(card));
    const hangout = spaces.find((card) => spaceKind(card) === "hangout");
    return [
        ...games,
        ...(hangout ? [hangout] : []),
        ...spaces.filter((card) => card !== hangout),
    ].slice(0, PLACES);
}

const FRESH_MS = 5 * 60_000;
let kept: { at: number; cards: Promise<LandingCard[]> } | undefined;

/** The staff's picks, and popular spaces where those are few. */
export function loadPlaces(now = Date.now()): Promise<LandingCard[]> {
    if (kept && now - kept.at < FRESH_MS) return kept.cards;
    const cards = (async () => {
        const staff = await fetchLandingFeed("staff");
        const spaces = staff.cards.filter((card) => !isGame(card));
        if (spaces.length >= PLACES - GAMES) return staff.cards;
        const popular = await fetchLandingFeed("most-visited").catch(() => ({
            cards: [],
        }));
        return [...staff.cards, ...popular.cards];
    })();
    kept = { at: now, cards };
    // The next time the menu opens it asks again.
    cards.catch(() => (kept = undefined));
    return cards;
}

/** For tests: nothing asked for yet. */
export const forgetPlaces = () => void (kept = undefined);
