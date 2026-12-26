import type { LandingCard } from "@features/landing-carousel/types";
import { gamePlay, type GamePlay } from "./gamePlay";
import type { GameActivity } from "./gameActivity";

/**
 * The order games are offered in for the people who would play them
 * (docs/games/discovery.md): what fits comes first, what doesn't comes last
 * and says why, and nothing is ever hidden. Pure, so the home, a results
 * card and a test all agree.
 */
export interface Discovery {
    /** Everyone in the visitor's party, the visitor included; 1 when alone. */
    partySize: number;
    /** What is live, by game id (useGameActivity). Null while unknown. */
    activity?: Record<string, GameActivity> | null;
}

export type PrimaryActionKind = "play" | "find-match" | "play-together";
export interface PrimaryAction {
    kind: PrimaryActionKind;
    label: "Play" | "Find match" | "Play together";
    /** Why the party can't play it as they are: "Up to 2 players". */
    reason?: string;
}

/** What ranking needs of a card. */
type Card = Pick<LandingCard, "href" | "players" | "play">;

/** The game a card opens, or null for a card that isn't a game's. */
export function gameIdOf(card: Pick<LandingCard, "href">): string | null {
    const id = /^\/games\/([^/?#]+)/.exec(card.href)?.[1];
    try {
        return id ? decodeURIComponent(id) : null;
    } catch {
        return null;
    }
}

/** A card's `play`; from the player counts alone on a card from an older feed. */
export function playOf(card: Card): GamePlay | null {
    return (
        card.play ?? (card.players ? gamePlay({ players: card.players }) : null)
    );
}

const sizeOf = (partySize: number) => Math.max(1, Math.floor(partySize) || 1);

function sizes(list: readonly number[]) {
    return list.length < 2
        ? `${list[0]}`
        : `${list.slice(0, -1).join(", ")} or ${list.at(-1)}`;
}

/** Whether these people can play it as they are, and what to say if not. */
export function partyFit(
    card: Card,
    partySize: number
): { fits: boolean; reason: string } {
    const play = playOf(card);
    const size = sizeOf(partySize);
    const no = (reason: string) => ({ fits: false, reason });
    const yes = { fits: true, reason: "" };
    if (!play) return yes;
    if (size === 1)
        return play.solo || play.matchmaking
            ? yes
            : no(`Needs ${play.min} players`);
    if (size > play.max)
        return no(
            play.max === 1 ? "Single player" : `Up to ${play.max} players`
        );
    // No party sizes said: nothing is known against it.
    if (!play.formats.length || play.formats.includes(size)) return yes;
    return no(`For ${sizes(play.formats)} players`);
}

/** Lower comes first. Whole steps only: a live count never moves a game. */
function tier(card: Card, size: number, live: GameActivity | undefined) {
    const play = playOf(card);
    if (!partyFit(card, size).fits)
        // Too small for them comes after what only wants another number.
        return size > play.max ? 6 : 5;
    if (!play) return 4;
    if (size > 1) return play.formats.includes(size) ? 0 : 3;
    // `waiting` holds steady between polls (gameActivity.ts).
    if (live?.waiting) return 0;
    if (play.solo) return 1;
    return 2;
}

/**
 * The same cards, those that suit the party first:
 *
 * - alone: a game where someone is waiting for a match, then games to play
 *   alone, then those that can find a match;
 * - two or more: games with a format for exactly that many (1 v 1 or
 *   co-op for two), then those that don't say;
 * - last, what they can't play as they are.
 *
 * Ties keep the order given, so a curated shelf stays curated.
 */
export function rankGames<T extends Card>(
    cards: readonly T[],
    { partySize, activity }: Discovery
): T[] {
    const size = sizeOf(partySize);
    return cards
        .map((card, at) => ({
            card,
            at,
            tier: tier(card, size, activity?.[gameIdOf(card) ?? ""]),
        }))
        .sort((a, b) => a.tier - b.tier || a.at - b.at)
        .map(({ card }) => card);
}

/**
 * What the button on a game says. It follows the party and the game, never
 * the live counts: a label that changes under a thumb is worse than a
 * search that takes a while, and the first to look has to be able to.
 */
export function primaryAction(
    card: Card,
    { partySize }: Discovery
): PrimaryAction {
    const size = sizeOf(partySize);
    const { fits, reason } = partyFit(card, size);
    if (!fits) return { kind: "play", label: "Play", reason };
    if (size > 1) return { kind: "play-together", label: "Play together" };
    return playOf(card)?.matchmaking
        ? { kind: FIND, label: "Find match" }
        : { kind: "play", label: "Play" };
}

const FIND: PrimaryActionKind = "find-match";
/** Opens a game looking for a match straight away (room/tableWatch.ts). */
export const FIND_MATCH_PARAM = "match";

/** Where the button goes. */
export function actionHref(
    card: Pick<LandingCard, "href">,
    action: Pick<PrimaryAction, "kind">
): string {
    if (action.kind !== FIND) return card.href;
    const [path, hash = ""] = card.href.split("#");
    return `${path}${path.includes("?") ? "&" : "?"}${FIND_MATCH_PARAM}=1${
        hash && `#${hash}`
    }`;
}

/** Whether an address was opened by "Find match". */
export const asksForMatch = (search: string) =>
    new URLSearchParams(search).get(FIND_MATCH_PARAM) === "1";
