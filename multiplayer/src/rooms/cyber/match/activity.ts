import { Request, Response } from "express";
import rateLimit from "express-rate-limit";

import type { MatchTables } from "./tables";

// Who is in the games right now, as numbers only: people connected to each
// game, and what its open tables offer. The site shows them beside a game
// (frontend/features/games/discovery), so nothing here may name a person,
// a room or a party. A party's room counts its people and nothing else:
// its tables are not open to strangers, so they are never "looking".

/** What the outside is told about one game. */
export interface GameActivityCounts {
    /** People connected, once each. Attendants a game draws aren't people. */
    humans: number;
    /** People waiting at a public table for a match to start. */
    looking: number;
    /** Free seats at those tables. */
    seats: number;
    /** People in a public match now. */
    playing: number;
}

/** How one person is told from another. Kept in memory, never sent out. */
export interface Person {
    /** The account, verified where the room can. */
    account?: string;
    /** This browser's key for the day: two tabs of a guest are one person. */
    browser?: string;
}

export interface CountedRoom {
    label: string;
    /** By session id. */
    people: Map<string, Person>;
    tables: () => MatchTables | null;
}

/** Every room of this process whose label is a game's. */
const rooms = new Set<CountedRoom>();

const BROWSER = /^[A-Za-z0-9_-]{16,64}$/;
/** An id a game may have: words joined by single dashes. */
const GAME = /^(?=.{2,41}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PARTY = /^oncyber-(.+?)-party-[A-Za-z0-9_-]{16,80}$/;
/** A public room: `oncyber-<id>-social-v1`, or a game's own `oncyber-<id>-v1`. */
const PUBLIC = /^oncyber-(.+?)(?:-social)?-v\d{1,4}$/;
/** Rooms spelled like a game's that are not one. */
const NOT_GAMES = new Set(["lobby"]);
/** Anyone may ask the server for a room by any name, so the list is bounded. */
const GAMES_MAX = 300;

/**
 * The game a room's label names, and whether it is a party's room; null for
 * every other room. A branch or draft build's room (`<id>--dev-...`) is no
 * game's: its testers are not its players.
 */
export function gameOfRoom(label: unknown): { game: string; party: boolean } | null {
    if (typeof label !== "string" || label.length > 200) return null;
    const party = PARTY.exec(label);
    const game = (party ?? PUBLIC.exec(label))?.[1];
    return game && GAME.test(game) && !NOT_GAMES.has(game) ? { game, party: !!party } : null;
}

export function readPerson(options: any, verified?: string): Person {
    const claimed = typeof options?.userId === "string" ? options.userId.slice(0, 128) : "";
    // A guest's id is made for one page load: it says nothing of who it is.
    const account = verified || (claimed.startsWith("guest-") ? "" : claimed);
    const browser = typeof options?.browserKey === "string" && BROWSER.test(options.browserKey) ? options.browserKey : "";
    return {
        ...(account ? { account: /^0x[0-9a-f]{40}$/i.test(account) ? account.toLowerCase() : account } : {}),
        ...(browser ? { browser } : {}),
    };
}

/** Count a room until the returned function is called. Null when it isn't a game's. */
export function countRoom(room: CountedRoom): (() => void) | null {
    if (!gameOfRoom(room.label)) return null;
    rooms.add(room);
    return () => rooms.delete(room);
}

/** Counts people once, whether by their account or their browser. */
class Crowd {
    private seen = new Set<string>();
    count = 0;
    add(person: Person | undefined, session: string) {
        const keys = [person?.account && `a:${person.account}`, person?.browser && `b:${person.browser}`].filter(Boolean) as string[];
        if (!keys.length) keys.push(`s:${session}`);
        if (!keys.some((key) => this.seen.has(key))) this.count++;
        for (const key of keys) this.seen.add(key);
    }
}

export function gamesActivity(from: Iterable<CountedRoom> = rooms): Record<string, GameActivityCounts> {
    const games = new Map<string, { humans: Crowd; looking: Crowd; playing: Crowd; seats: number }>();
    for (const room of from) {
        const named = gameOfRoom(room.label);
        if (!named || !room.people.size) continue;
        let game = games.get(named.game);
        if (!game) games.set(named.game, (game = { humans: new Crowd(), looking: new Crowd(), playing: new Crowd(), seats: 0 }));
        for (const [session, person] of room.people) game.humans.add(person, session);
        if (named.party) continue;
        for (const table of room.tables()?.tables ?? []) {
            const crowd = table.phase === "gathering" ? game.looking : game.playing;
            for (const { session, state } of table.members) if (state === "here") crowd.add(room.people.get(session), session);
            if (table.phase === "gathering") game.seats += Math.max(0, table.max - table.members.length);
        }
    }
    return Object.fromEntries(
        [...games]
            .map(([id, g]): [string, GameActivityCounts] => [id, { humans: g.humans.count, looking: g.looking.count, seats: g.seats, playing: g.playing.count }])
            .sort((a, b) => b[1].humans - a[1].humans)
            .slice(0, GAMES_MAX)
    );
}

/** The counts are taken at most this often, however many ask. */
export const ACTIVITY_CACHE_MS = 2_000;
let taken: { at: number; games: Record<string, GameActivityCounts> } | null = null;

/** `GET /games/activity`: `{ success, games: { "<id>": counts } }`. */
export function activityRoute(_req: Request, res: Response) {
    const now = Date.now();
    if (!taken || now - taken.at >= ACTIVITY_CACHE_MS || now < taken.at) taken = { at: now, games: gamesActivity() };
    res.setHeader("Cache-Control", `public, max-age=${ACTIVITY_CACHE_MS / 1000}`);
    res.json({ success: true, games: taken.games });
}

/**
 * A page asks four times a minute. The limit is per visitor as the nearest
 * proxy names them, and leaves room for an office or a school behind one
 * address; past it the page simply asks less often.
 */
export const activityLimiter = rateLimit({
    windowMs: 60_000,
    max: 240,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
        const header = (name: string) => String(req.headers[name] ?? "");
        return header("fly-client-ip") || header("x-forwarded-for").split(",").pop().trim() || req.ip;
    },
});
