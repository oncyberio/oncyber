import type {
    PartyDestination,
    PartyLine,
    PartyPlay,
} from "@features/party/partyLine";
import {
    actionHref,
    gameIdOf,
    partyFit,
    primaryAction,
} from "@features/games/discovery/rankGames";
import type { LandingCard } from "../types";
import { isGame } from "./catalog";

/** One quiet thing beside the main button. */
export type HomeNote =
    /** The others are in a game already, and this visitor is not. */
    | { kind: "join"; title: string; href: string }
    /** A member says that they are ready, then waits for the leader. */
    | { kind: "ready"; ready: boolean; leader: string }
    /** For the leader: how many of the party are ready. */
    | { kind: "count"; ready: number; count: number }
    /** Why it isn't for this many people, as they are. */
    | { kind: "reason"; text: string; people: number }
    /** Asks the party along to a gallery, through the lobby. */
    | { kind: "trip" };

/** What the main button does, and what it says. */
export interface HomeAction {
    kind: /** Opens the card, for this visitor. */
    | "go"
        /** The leader takes everyone along. Their pages go by themselves. */
        | "bring"
        /** The same on a lobby that can't: a trip that starts there. */
        | "trip";
    /** An English text to translate, with a game's title in `{title}`. */
    label: string;
    title?: string;
    href: string;
    destination?: PartyDestination;
    note?: HomeNote;
}

type Party = Pick<PartyLine, "view" | "lasting"> | null | undefined;

/** Everyone who would play: the party, and whoever plays on this screen. */
export function playersHere(party: Party, local: number) {
    return Math.max(1, party?.view?.members.length ?? 0) + local;
}

/** The leader is always ready: they are the one who starts. */
export function readyCount(members: PartyLine["view"]["members"]) {
    return members.filter(
        ({ ready, leader, away }) => !away && (ready || leader)
    ).length;
}

const sameGame = (card: LandingCard, { destination }: PartyPlay) =>
    destination.href === card.href ||
    (!!gameIdOf(card) && gameIdOf(card) === gameIdOf(destination));

/**
 * What the one main button of Home does with the selected card, for whoever
 * is here (docs/games/discovery.md has the words for a game). Alone it plays,
 * or finds a match. In a party the leader brings everyone, and anyone else
 * can still play alone, which is then what the button says.
 */
export function homeAction(
    card: LandingCard,
    {
        party,
        local = 0,
        trip = false,
    }: {
        party?: Party;
        /** Players on this screen besides the visitor. */
        local?: number;
        /** The lobby can take the party to this card. */
        trip?: boolean;
    } = {}
): HomeAction {
    const { href } = card;
    const view = party?.view;
    const friends = view?.members.filter((person) => !person.self) ?? [];
    const game = isGame(card);
    const partySize = playersHere(party, local);
    const action = primaryAction(card, { partySize });
    const { fits, reason } = partyFit(card, partySize);
    const why: HomeNote = reason
        ? { kind: "reason", text: reason, people: partySize }
        : undefined;

    if (!friends.length)
        return game
            ? {
                  kind: "go",
                  label: action.label,
                  href: actionHref(card, action),
                  note: why,
              }
            : { kind: "go", label: "Visit", href };

    const { play } = view;
    // A cancelled launch can leave an empty room in the snapshot. The
    // leader needs a fresh call so everyone gets another chance to follow.
    const elsewhere =
        play && !play.joined && (!view.leader || play.players > 0)
            ? play
            : undefined;
    if (elsewhere && sameGame(card, elsewhere))
        return {
            kind: "go",
            label: "Join {title}",
            title: elsewhere.destination.title,
            href: elsewhere.href,
        };
    // What the others are doing matters more than anything else said here.
    const join: HomeNote = elsewhere && {
        kind: "join",
        title: elsewhere.destination.title,
        href: elsewhere.href,
    };
    if (!game)
        return {
            kind: "go",
            label: "Visit",
            href,
            note: join ?? (trip ? { kind: "trip" } : undefined),
        };
    const alone = { kind: "go", label: "Play alone", href } as const;
    if (!party.lasting)
        return trip && fits
            ? { kind: "trip", label: "Play together", href }
            : { ...alone, note: join ?? why };
    if (!view.leader)
        return {
            ...alone,
            note: join ?? {
                kind: "ready",
                ready: view.members.some(({ self, ready }) => self && ready),
                leader: view.members.find(({ leader }) => leader)?.name ?? "",
            },
        };
    if (!fits) return { ...alone, note: join ?? why };
    return {
        kind: "bring",
        label: "Play together",
        href,
        destination: { id: gameIdOf(card), title: card.title, href },
        note: join ?? {
            kind: "count",
            ready: readyCount(view.members),
            count: view.members.length,
        },
    };
}
