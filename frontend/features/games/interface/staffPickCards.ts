import type { LandingCard } from "@features/landing-carousel/types";
import { gamePlay, readGamePlay, type GamePlay } from "../discovery/gamePlay";

/** What the landing needs of a staff-picked game (pages/api/exhibit.ts). */
export interface StaffPickGame {
    id: string;
    title: string;
    tagline: string;
    description: string;
    thumbnail: string;
    players: { min: number; max: number };
    /** Who it is for (discovery/gamePlay.ts); absent from an older feed. */
    play?: GamePlay;
    tags: string[];
    house?: boolean;
}

/** The staff pick id of a game, beside the spaces' own ids. */
export const GAME_PICK_PREFIX = "game:";

export const gamePickId = (id: string) => `${GAME_PICK_PREFIX}${id}`;

/** A saved pick or short address must not restore a retired catalog entry. */
export function catalogGameId(id: string | null): id is string {
    return !!id && id !== "party-plaza" && id !== "wonder-pier";
}

/** The game's id when a staff pick id names a game, else null. */
export function pickedGameId(pick: unknown): string | null {
    return typeof pick === "string" && pick.startsWith(GAME_PICK_PREFIX)
        ? pick.slice(GAME_PICK_PREFIX.length) || null
        : null;
}

const players = ({ min = 1, max = min } = {} as StaffPickGame["players"]) =>
    min === max
        ? `${min} player${min === 1 ? "" : "s"}`
        : `${min} to ${max} players`;

/** A staff-picked game as a landing card. */
export function staffPickGameCard(game: StaffPickGame): LandingCard {
    // Feed and search responses can have incomplete optional metadata.
    // Keep the card playable without passing non-text tags into the shelf.
    const tags = Array.isArray(game.tags)
        ? game.tags.filter((tag) => typeof tag === "string" && tag.trim())
        : [];
    const range =
        Number.isInteger(game.players?.min) &&
        Number.isInteger(game.players?.max) &&
        game.players.min > 0 &&
        game.players.max >= game.players.min
            ? game.players
            : undefined;
    const play =
        readGamePlay(game.play) ??
        (range ? gamePlay({ players: range }) : undefined);
    return {
        id: `game-${game.id}`,
        title: game.title,
        href: `/games/${game.id}`,
        actionLabel: `Enter ${game.title}`,
        description:
            typeof game.description === "string" ? game.description : "",
        creator: "",
        owner: "",
        room: "game",
        ...(range ? { players: range } : {}),
        ...(play ? { play } : {}),
        ...(game.house === true ? { house: true } : {}),
        visits: 0,
        chains: [],
        collections: [],
        tags: ["game", ...tags],
        imageUrls:
            typeof game.thumbnail === "string" && game.thumbnail
                ? [game.thumbnail]
                : [],
        portrait: false,
        buildStatus: [
            typeof game.tagline === "string" && game.tagline,
            players(range),
        ]
            .filter(Boolean)
            .join(" · "),
        destinationStatus: "Game",
    };
}

/** Staff-picked games from a feed response, as cards; none when absent. */
export function staffPickGameCards(games: unknown): LandingCard[] {
    return Array.isArray(games)
        ? games
              .filter(
                  (game): game is StaffPickGame =>
                      !!game &&
                      typeof game.id === "string" &&
                      catalogGameId(game.id) &&
                      typeof game.title === "string"
              )
              .map(staffPickGameCard)
        : [];
}
