import { ARENA_HTTP_URL } from "@utils/arena/constants";
import type { GamePlay } from "./gamePlay";

/**
 * Who is in a game right now: people, never its attendants, and never what
 * it could hold. The room server counts them (GET /games/activity,
 * multiplayer/src/rooms/cyber/match/activity.ts); capacity is worded apart
 * (`capacityText`) so the two are not mistaken for each other.
 */
export interface GameCounts {
    /** People connected to the game, in public or with friends. */
    humans: number;
    /** People waiting for a public match to start. */
    looking: number;
    /** Seats free at those tables. */
    seats: number;
    /** People in a public match. */
    playing: number;
}
export interface GameActivity extends GameCounts {
    /**
     * Someone is looking for a match, held steady: it turns on when two
     * answers in a row say so and off after three that don't, so one person
     * coming and going never reshuffles a shelf.
     */
    waiting: boolean;
}
export type GamesActivity = Record<string, GameActivity>;

const count = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value > 0
        ? Math.min(Math.floor(value), 1_000_000)
        : 0;

/** The server's answer, or null when it is not one (an older server). */
export function readGamesActivity(
    value: any
): Record<string, GameCounts> | null {
    if (
        value?.success !== true ||
        !value.games ||
        typeof value.games !== "object" ||
        Array.isArray(value.games)
    )
        return null;
    return Object.fromEntries(
        Object.entries<any>(value.games).map(([id, game]) => [
            id,
            {
                humans: count(game?.humans),
                looking: count(game?.looking),
                seats: count(game?.seats),
                playing: count(game?.playing),
            },
        ])
    );
}

const TURNS_ON = 2;
const TURNS_OFF = 3;

/** Remembers the last answers to say `waiting` without flapping. */
export class SteadyActivity {
    private games: Map<string, { waiting: boolean; against: number }> | null =
        null;

    next(counts: Record<string, GameCounts>): GamesActivity {
        const before = this.games;
        const now = new Map<string, { waiting: boolean; against: number }>();
        const out: GamesActivity = {};
        const ids = new Set([
            ...Object.keys(counts),
            ...Array.from(before?.keys() ?? []),
        ]);
        ids.forEach((id) => {
            const game = counts[id];
            const seen = !!game?.looking;
            // The first answer stands as it is: nothing is on screen yet.
            const was = before?.get(id) ?? {
                waiting: before ? false : seen,
                against: 0,
            };
            const against = seen === was.waiting ? 0 : was.against + 1;
            const flips = against >= (was.waiting ? TURNS_OFF : TURNS_ON);
            const waiting = flips ? !was.waiting : was.waiting;
            if (game || waiting)
                now.set(id, { waiting, against: flips ? 0 : against });
            if (game) out[id] = { ...game, waiting };
            else if (waiting)
                out[id] = {
                    humans: 0,
                    looking: 0,
                    seats: 0,
                    playing: 0,
                    waiting,
                };
        });
        this.games = now;
        return out;
    }
}

/** This server has no such address: ask again much later. */
export class NoActivity extends Error {}

export async function fetchGamesActivity(
    signal?: AbortSignal
): Promise<Record<string, GameCounts>> {
    const response = await fetch(`${ARENA_HTTP_URL}/games/activity`, {
        signal,
        credentials: "omit",
    });
    if (response.status === 404) throw new NoActivity();
    const counts = response.ok
        ? readGamesActivity(await response.json())
        : null;
    if (!counts) throw new Error("No activity");
    return counts;
}

const people = (n: number) => (n > 999 ? "999+" : `${n}`);

/**
 * The live line: "12 playing now · 2 looking for a match · 3 seats open".
 * Whoever is looking is not counted as playing too. "" when nobody is
 * there or nothing is known, so an empty game is not advertised as one.
 */
export function activityText(activity: GameCounts | null | undefined): string {
    if (!activity) return "";
    const { humans, looking, seats } = activity;
    const others = Math.max(0, humans - looking);
    return [
        others > 0 && `${people(others)} playing now`,
        looking > 0 && `${people(looking)} looking for a match`,
        looking > 0 &&
            seats > 0 &&
            `${people(seats)} ${seats === 1 ? "seat" : "seats"} open`,
    ]
        .filter(Boolean)
        .join(" · ");
}

/** What a game holds, never who is there: "Up to 8 players". */
export function capacityText(play: GamePlay | null | undefined): string {
    if (!play) return "";
    return play.max === 1
        ? "Single player"
        : play.min === play.max
        ? `${play.max} players`
        : `Up to ${play.max} players`;
}
