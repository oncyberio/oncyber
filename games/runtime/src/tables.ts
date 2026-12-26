/**
 * Matchmaking tables: the rules for gathering players in a room, counting
 * down and starting a match. One table gathers for an activity at a time:
 * the game itself (""), or a named part of it ("boats"). Pure state with
 * no sockets or timers; the caller passes the time.
 *
 * The room's server runs these rules for everyone
 * (multiplayer/src/rooms/cyber/match/tables.ts is a byte copy; a test
 * there fails when the two differ). The runtime runs the same rules in
 * memory for a game outside a room and for tests (matchmaking.ts), so a
 * game is written once against one behaviour.
 *
 * This file imports nothing, on purpose.
 */

/** "" is the game itself; otherwise a short name for a part of it. */
export const TABLE_ACTIVITY = /^[a-z0-9][a-z0-9-]{0,31}$/;
/** Tables a room keeps at once, gathering and playing together. */
export const TABLES_MAX = 16;
/** Players at one table, at most. */
export const TABLE_SEATS = 8;
/** The countdown a game may ask for, in milliseconds. */
export const TABLE_COUNTDOWN_MIN_MS = 3_000;
export const TABLE_COUNTDOWN_MAX_MS = 60_000;
export const TABLE_COUNTDOWN_MS = 15_000;
/** Whoever joins last still gets this long to see the countdown. */
export const TABLE_GRACE_MS = 3_000;
/** How long a dropped player's place in a running match is held. */
export const TABLE_AWAY_MS = 20_000;
/** A match nobody ends is ended by the room after this long. */
export const TABLE_PLAY_MS = 15 * 60_000;
/** Characters of JSON a result may be. */
export const TABLE_RESULT_BYTES = 1000;
/** How long the players of a finished match may ask for another. */
export const TABLE_REMATCH_MS = 45_000;
/** Once one asks, strangers can't take the place for this long. */
export const TABLE_REMATCH_HOLD_MS = 20_000;
/** Enough of them agreed: how long the others still have to say yes. */
export const TABLE_REMATCH_GRACE_MS = 8_000;
/** Activities one visitor can be kept told about. */
export const TABLE_WATCHED = 16;
/** Coalesce changes to a table's public display between room ticks. */
const DISPLAY_INTERVAL_MS = 250;

/** An explicit room-wide snapshot. Never derive this from private packets. */
export function readTableDisplay(input: any) {
    const table: unknown = input?.table;
    const value: unknown = input?.value;
    return typeof table === "string" &&
        /^t[1-9][0-9]{0,30}$/.test(table) &&
        typeof value === "string" &&
        /^[ -~]{1,256}$/.test(value)
        ? { table, value }
        : null;
}

export interface TableProfile {
    name: string;
    pfp: string;
    avatarUrl: string;
}
export interface TableMember extends TableProfile {
    /** Stable for the visit where the page has a seat key, else the session. */
    id: string;
    /** Current session id in the room, "" while away. */
    session: string;
    state: "here" | "away";
    order: number;
    awayUntil: number;
    /** Keeps their seat past the countdown, for as long as it takes. */
    wait?: boolean;
}
/** A finished match whose players may start another together. */
export interface TableRematch {
    /** The table that ended. */
    table: string;
    options: TableOptions;
    /** Who played it, by id, in their old order. */
    players: { id: string; name: string }[];
    /** Who asked for another, by id. */
    wants: string[];
    /** Fewest who must agree: the game's `min`, and never one alone. */
    needs: number;
    /** When it is started with whoever agreed; 0 until enough did. */
    goAt: number;
    /** The place is kept for them until then; 0 when it is not. */
    heldUntil: number;
    until: number;
}
export interface Table {
    id: string;
    activity: string;
    phase: "gathering" | "playing";
    min: number;
    max: number;
    /** Another table may gather for this activity while this one plays. */
    parallel: boolean;
    /** Waits for `min` players with no time limit, then starts. */
    open: boolean;
    countdownMs: number;
    members: TableMember[];
    host: string;
    /** 0 while the table waits for players with no countdown. */
    startsAt: number;
    startedAt: number;
    endsAt: number;
    seed: number;
    nextOrder: number;
    display?: { value: string; nextAt: number; pending?: string };
}
export type TableEndReason = "finished" | "alone" | "timeout" | "empty";
export interface TableEnd {
    table: Table;
    why: TableEndReason;
    result: unknown;
    /** Who was at the table when it ended. */
    members: TableMember[];
}
export type TableRefusal = "busy" | "full" | "limit" | "invalid" | "seated";
/** "gone": too few of its players are left. "started": they play again. */
export type TableRematchClosed = "timeout" | "gone" | "started";
export interface TableChanges {
    changed: Table[];
    ended: TableEnd[];
    /** A display-only change doesn't resend the roster to the players. */
    noticeOnly?: Set<Table>;
    /** News of a rematch, for those who played the match that ended. */
    rematches?: { offer: TableRematch; closed?: TableRematchClosed }[];
    /** A join the rules turned down, for the one who asked. */
    refused?: { activity: string; why: TableRefusal };
}
/** [session, message] pairs: what to send to whom, in order. */
export type TableMail = [string, Record<string, unknown>][];
export interface TableOptions {
    activity: string;
    min: number;
    max: number;
    countdownMs: number;
    parallel: boolean;
    open: boolean;
    /** Only when asked for: this player waits past the countdown. */
    wait?: boolean;
}

const whole = (value: unknown, low: number, high: number, fallback: number) =>
    typeof value === "number" && Number.isFinite(value)
        ? Math.min(high, Math.max(low, Math.round(value)))
        : fallback;

/** What a game asked for, held to the limits; null for a bad activity. */
export function readTableOptions(value: any): TableOptions | null {
    const activity = value?.activity ?? "";
    if (
        typeof activity !== "string" ||
        (activity !== "" && !TABLE_ACTIVITY.test(activity))
    )
        return null;
    const max = whole(value?.max, 2, TABLE_SEATS, TABLE_SEATS);
    return {
        activity,
        max,
        min: whole(value?.min, 1, max, 2),
        countdownMs: whole(
            typeof value?.countdown === "number"
                ? value.countdown * 1000
                : undefined,
            TABLE_COUNTDOWN_MIN_MS,
            TABLE_COUNTDOWN_MAX_MS,
            TABLE_COUNTDOWN_MS
        ),
        parallel: value?.parallel === true,
        open: value?.open === true,
        ...(value?.wait === true ? { wait: true } : {}),
    };
}

/** A result as the room passes it on: small JSON, or null. */
export function readTableResult(value: unknown): unknown {
    if (value === undefined || value === null) return null;
    try {
        const text = JSON.stringify(value);
        return text.length <= TABLE_RESULT_BYTES ? JSON.parse(text) : null;
    } catch {
        return null;
    }
}

export class MatchTables {
    tables: Table[] = [];
    /** Matches that just ended, while their players may play again. */
    rematches: TableRematch[] = [];
    private people = new Map<
        string,
        { id: string; profile: TableProfile; watching: Set<string> }
    >();
    private count = 0;
    private random: () => number;

    constructor(random: () => number = Math.random) {
        this.random = random;
    }

    /** The table a session sits at, or null. */
    tableOf(session: string) {
        return (
            this.tables.find((t) =>
                t.members.some((m) => m.session === session)
            ) ?? null
        );
    }

    memberOf(session: string) {
        return (
            this.tableOf(session)?.members.find((m) => m.session === session) ??
            null
        );
    }

    /**
     * A session arrives in the room. With the id of a player who dropped
     * out of a running match it takes that place back.
     */
    enter(session: string, id: string, profile: TableProfile): TableChanges {
        // Two tabs can carry one id (a duplicated tab): the second is a
        // player of its own, never the first one's seat.
        const held = [...this.people.values()].some((p) => p.id === id);
        const own = id && !held ? id : session;
        this.people.set(session, { id: own, profile, watching: new Set() });
        const out: TableChanges = { changed: [], ended: [] };
        for (const table of this.tables) {
            const member = table.members.find(
                (m) => m.id === own && m.state === "away"
            );
            if (!member) continue;
            Object.assign(member, profile, {
                session,
                state: "here",
                awayUntil: 0,
            });
            this.settle(table);
            out.changed.push(table);
        }
        return out;
    }

    /** A session is gone from the room. */
    exit(session: string, consented: boolean, now: number): TableChanges {
        const out = this.vacate(session, consented, now);
        const id = this.people.get(session)?.id;
        this.people.delete(session);
        if (id) this.unwant(id, out);
        return out;
    }

    /** Sit at the table gathering for an activity, or open one. */
    join(session: string, asked: unknown, now: number): TableChanges {
        const out: TableChanges = { changed: [], ended: [] };
        const person = this.people.get(session);
        const options = readTableOptions(asked);
        const refuse = (why: TableRefusal) => {
            out.refused = { activity: options?.activity ?? "", why };
            return out;
        };
        if (!person || !options) return refuse("invalid");
        const seated = this.tableOf(session);
        if (seated)
            return seated.activity === options.activity
                ? { changed: [seated], ended: [] }
                : refuse("seated");
        const { activity } = options;
        let table = this.tables.find(
            (t) => t.activity === activity && t.phase === "gathering"
        );
        if (table && table.members.length >= table.max) return refuse("full");
        if (!table) {
            // Players who are agreeing on another match have the place
            // first; one of them who asks for a seat may still open it.
            if (
                this.tables.some(
                    (t) => t.activity === activity && !t.parallel
                ) ||
                (!options.parallel && this.held(activity, person.id))
            )
                return refuse("busy");
            if (this.tables.length >= TABLES_MAX) return refuse("limit");
            table = this.open(options);
        }
        this.seat(table, session, now, options.wait);
        out.changed.push(table);
        this.follow(table, person.id, now, out);
        this.unwant(person.id, out);
        return out;
    }

    /** An empty table gathering for an activity. */
    private open(options: TableOptions): Table {
        const table: Table = {
            id: `t${++this.count}`,
            activity: options.activity,
            phase: "gathering",
            min: options.min,
            max: options.max,
            parallel: options.parallel,
            open: options.open,
            countdownMs: options.countdownMs,
            members: [],
            host: "",
            startsAt: 0,
            startedAt: 0,
            endsAt: 0,
            seed: 0,
            nextOrder: 1,
        };
        this.tables.push(table);
        return table;
    }

    private seat(table: Table, session: string, now: number, wait?: boolean) {
        const person = this.people.get(session);
        table.members.push({
            ...person.profile,
            id: person.id,
            session,
            state: "here",
            order: table.nextOrder++,
            awayUntil: 0,
            ...(wait ? { wait } : {}),
        });
        const soon = now + TABLE_GRACE_MS;
        const { length } = table.members;
        if (table.open) {
            // An open table starts a moment after it has enough players.
            if (!table.startsAt && length >= table.min) table.startsAt = soon;
        }
        // A full table starts after the grace; a late joiner still
        // gets it.
        else if (length >= table.max)
            table.startsAt = Math.min(table.startsAt || soon, soon);
        else if (this.waits(table)) table.startsAt = 0;
        else
            table.startsAt = Math.max(
                table.startsAt || now + table.countdownMs,
                soon
            );
        this.settle(table);
    }

    /** Too few to play, and everyone there would rather wait for more. */
    private waits(table: Table) {
        return (
            table.members.length < table.min &&
            (table.open || table.members.every((m) => m.wait))
        );
    }

    /** Whether others are agreeing on another match in this place. */
    private held(activity: string, id = "") {
        return this.rematches.some(
            (r) =>
                r.heldUntil > 0 &&
                r.options.activity === activity &&
                !r.players.some((p) => p.id === id)
        );
    }

    /** The session a player is in the room with now, "" when gone. */
    private sessionOf(id: string) {
        for (const [session, person] of this.people)
            if (person.id === id) return session;
        return "";
    }

    /** Who of an ended match is still in the room and not seated again. */
    private free(offer: TableRematch) {
        return offer.players.filter(({ id }) => {
            const session = this.sessionOf(id);
            return !!session && !this.tableOf(session);
        });
    }

    /**
     * A player of an ended match sat down again on their own (the game's
     * "Play again"): whoever asked for a rematch sits with them.
     */
    private follow(table: Table, id: string, now: number, out: TableChanges) {
        const offer = this.rematches.find(
            (r) =>
                r.options.activity === table.activity &&
                r.players.some((p) => p.id === id)
        );
        const others = offer?.wants.filter((want) => want !== id) ?? [];
        if (!others.length || table.max - table.members.length < others.length)
            return;
        for (const other of others)
            this.seat(table, this.sessionOf(other), now, offer.options.wait);
        this.rematches.splice(this.rematches.indexOf(offer), 1);
        (out.rematches ??= []).push({ offer, closed: "started" });
    }

    /** They sat down elsewhere or left: no longer waiting for the others. */
    private unwant(id: string, out: TableChanges) {
        for (const offer of [...this.rematches]) {
            if (!offer.players.some((p) => p.id === id)) continue;
            offer.wants = offer.wants.filter((w) => w !== id);
            if (offer.wants.length < offer.needs) offer.goAt = 0;
            if (!offer.wants.length) offer.heldUntil = 0;
            const gone = this.free(offer).length < offer.needs;
            if (gone) this.rematches.splice(this.rematches.indexOf(offer), 1);
            (out.rematches ??= []).push({
                offer,
                ...(gone ? { closed: "gone" as const } : {}),
            });
        }
    }

    /** A player of a match that ended asks for another, or thinks again. */
    rematch(session: string, message: any, now: number): TableChanges {
        const out: TableChanges = { changed: [], ended: [] };
        const id = this.people.get(session)?.id;
        const offer = this.rematches.find((r) => r.table === message?.table);
        if (
            !id ||
            !offer ||
            now >= offer.until ||
            this.tableOf(session) ||
            !offer.players.some((p) => p.id === id)
        )
            return out;
        const wants = offer.wants.includes(id);
        if (message.want === false) {
            if (wants) this.unwant(id, out);
            return out;
        }
        if (!wants) offer.wants.push(id);
        if (offer.wants.length === 1 && !offer.options.parallel)
            offer.heldUntil = Math.min(
                offer.until,
                now + TABLE_REMATCH_HOLD_MS
            );
        if (offer.wants.length >= offer.needs && !offer.goAt)
            offer.goAt = Math.min(now + TABLE_REMATCH_GRACE_MS, offer.until);
        if (!this.again(offer, now, out))
            (out.rematches ??= []).push({ offer });
        return out;
    }

    /**
     * Seat everyone who agreed at one table, ahead of anyone else: as soon
     * as all who are left agreed, or when the others' time is up. False
     * while it can't be done yet (another match has the place).
     */
    private again(offer: TableRematch, now: number, out: TableChanges) {
        const { wants, needs, options } = offer;
        if (
            wants.length < needs ||
            (now < offer.goAt && wants.length < this.free(offer).length)
        )
            return false;
        const { activity } = options;
        let table = this.tables.find(
            (t) => t.activity === activity && t.phase === "gathering"
        );
        if (table && table.max - table.members.length < wants.length) {
            // Someone sat down first and there isn't room for all of them.
            if (!options.parallel) return false;
            table = undefined;
        }
        if (!table) {
            if (
                this.tables.length >= TABLES_MAX ||
                (!options.parallel &&
                    this.tables.some((t) => t.activity === activity))
            )
                return false;
            table = this.open(options);
        }
        for (const { id } of offer.players)
            if (wants.includes(id))
                this.seat(table, this.sessionOf(id), now, options.wait);
        // They have agreed already: no second countdown to sit through.
        table.startsAt = now + TABLE_GRACE_MS;
        this.rematches.splice(this.rematches.indexOf(offer), 1);
        out.changed.push(table);
        (out.rematches ??= []).push({ offer, closed: "started" });
        return true;
    }

    /** What the players of an ended match hear about playing again. */
    rematchView(offer: TableRematch, now: number, closed?: TableRematchClosed) {
        return {
            table: offer.table,
            needs: offer.needs,
            endsIn: Math.max(0, offer.until - now),
            wants: [...offer.wants],
            players: this.free(offer).map(({ id, name }) => ({ id, name })),
            ...(closed ? { closed } : {}),
        };
    }

    /** Get up from the table, on purpose. */
    leave(session: string, now: number): TableChanges {
        return this.vacate(session, true, now);
    }

    /** The host starts now, without waiting for the countdown. */
    start(session: string, now: number): TableChanges {
        const out: TableChanges = { changed: [], ended: [] };
        const table = this.tableOf(session);
        const member = this.memberOf(session);
        if (
            !table ||
            !member ||
            table.phase !== "gathering" ||
            table.host !== member.id ||
            table.members.length < table.min
        )
            return out;
        this.begin(table, now);
        out.changed.push(table);
        return out;
    }

    /** The host ends the match for everyone, with a small result. */
    end(session: string, result: unknown, now: number): TableChanges {
        const out: TableChanges = { changed: [], ended: [] };
        const table = this.tableOf(session);
        const member = this.memberOf(session);
        if (
            !table ||
            !member ||
            table.phase !== "playing" ||
            table.host !== member.id
        )
            return out;
        out.ended.push(
            this.close(table, "finished", readTableResult(result), now)
        );
        return out;
    }

    private display(session: string, message: any, now: number): TableChanges {
        const out: TableChanges = { changed: [], ended: [] };
        const table = this.tableOf(session);
        const snapshot = readTableDisplay(message);
        if (
            !table ||
            !snapshot ||
            table.id !== snapshot.table ||
            table.activity !== message.activity ||
            table.phase !== "playing" ||
            table.parallel ||
            now >= table.endsAt ||
            !table.host ||
            !table.members.some(
                (m) =>
                    m.id === table.host &&
                    m.session === session &&
                    m.state === "here"
            )
        )
            return out;
        const last = table.display;
        if (last) {
            // A return to the visible position cancels a pending update.
            if (snapshot.value === last.value) {
                delete last.pending;
                return out;
            }
            if (now < last.nextAt) {
                last.pending = snapshot.value;
                return out;
            }
        }
        table.display = {
            value: snapshot.value,
            nextAt: now + DISPLAY_INTERVAL_MS,
        };
        out.changed.push(table);
        out.noticeOnly = new Set([table]);
        return out;
    }

    /** Call about four times a second: countdowns, drops and time limits. */
    tick(now: number): TableChanges {
        const out: TableChanges = { changed: [], ended: [] };
        for (const table of [...this.tables]) {
            if (table.phase === "gathering") {
                if (!table.startsAt || now < table.startsAt) continue;
                if (table.members.length >= table.min) {
                    this.begin(table, now);
                    out.changed.push(table);
                    continue;
                }
                // Whoever asked to keep waiting keeps the seat; it is the
                // others whose time is up.
                const staying = table.members.filter((m) => m.wait);
                if (!staying.length) {
                    out.ended.push(this.close(table, "alone", null));
                    continue;
                }
                const members = table.members.filter((m) => !m.wait);
                table.members = staying;
                table.startsAt = 0;
                this.settle(table);
                out.changed.push(table);
                out.ended.push({
                    table: { ...table, members },
                    why: "alone",
                    result: null,
                    members,
                });
                continue;
            }
            const before = table.members.length;
            table.members = table.members.filter(
                (m) => m.state === "here" || m.awayUntil > now
            );
            if (!table.members.length)
                out.ended.push(this.close(table, "empty", null));
            else if (now >= table.endsAt)
                out.ended.push(this.close(table, "timeout", null, now));
            else {
                const pending =
                    table.display && now >= table.display.nextAt
                        ? table.display.pending
                        : undefined;
                if (pending)
                    table.display = {
                        value: pending,
                        nextAt: now + DISPLAY_INTERVAL_MS,
                    };
                if (table.members.length !== before) {
                    this.settle(table);
                    out.changed.push(table);
                } else if (pending) {
                    out.changed.push(table);
                    (out.noticeOnly ??= new Set()).add(table);
                }
            }
        }
        for (const offer of [...this.rematches])
            if (now >= offer.until) {
                this.rematches.splice(this.rematches.indexOf(offer), 1);
                if (offer.wants.length)
                    (out.rematches ??= []).push({ offer, closed: "timeout" });
            } else {
                if (offer.heldUntil && now >= offer.heldUntil) {
                    offer.heldUntil = 0;
                    (out.rematches ??= []).push({ offer });
                }
                if (offer.goAt) this.again(offer, now, out);
            }
        return out;
    }

    /** What a member is told about their table. */
    view(table: Table, now: number) {
        return {
            activity: table.activity,
            table: table.id,
            phase: table.phase,
            ...(table.parallel ? { parallel: true } : {}),
            host: table.host,
            min: table.min,
            max: table.max,
            startsIn:
                table.phase === "gathering" && table.startsAt
                    ? Math.max(0, table.startsAt - now)
                    : 0,
            // Waiting for players with no countdown running.
            open: table.phase === "gathering" && !table.startsAt,
            elapsed: table.phase === "playing" ? now - table.startedAt : 0,
            seed: table.seed,
            members: table.members.map(
                ({ id, session, state, order, name, pfp, avatarUrl }) => ({
                    id,
                    session,
                    state,
                    order,
                    name,
                    pfp,
                    avatarUrl,
                })
            ),
        };
    }

    /**
     * What everyone else in the room is told about an activity. `id` is
     * who is told: a place held for a rematch is not busy for its players.
     */
    notice(activity: string, now: number, id = "") {
        const open = this.tables.find(
            (t) => t.activity === activity && t.phase === "gathering"
        );
        const playing = this.tables.filter(
            (t) => t.activity === activity && t.phase === "playing"
        );
        const shown = playing.find((t) => !t.parallel && t.display);
        return {
            activity,
            phase: "idle" as const,
            ...(shown?.display
                ? { display: { table: shown.id, value: shown.display.value } }
                : {}),
            waiting: open
                ? {
                      count: open.members.length,
                      max: open.max,
                      startsIn: open.startsAt
                          ? Math.max(0, open.startsAt - now)
                          : 0,
                      open: !open.startsAt,
                      names: open.members.map((m) => m.name).slice(0, 8),
                  }
                : null,
            playing: playing.reduce((n, t) => n + t.members.length, 0),
            // A new table can't gather while one that isn't parallel plays,
            // or while its last players agree on another match.
            busy:
                !open &&
                (playing.some((t) => !t.parallel) || this.held(activity, id)),
        };
    }

    /**
     * A request from a session ({ op: "join" | "leave" | "start" | "end" | "display" |
     * "rematch" | "sync", ... }) and who hears what because of it: [session, message]
     * pairs, in the order to send them. `sessions` is everyone in the room.
     * Asking about an activity (joining it, or "sync") is also how a session
     * comes to hear who is waiting for it from then on.
     */
    request(
        session: string,
        message: any,
        sessions: Iterable<string>,
        now: number
    ): TableMail {
        const op = message?.op;
        if (op === "display")
            return this.announce(
                this.display(session, message, now),
                sessions,
                now
            );
        const watching = this.people.get(session)?.watching;
        const about = readTableOptions(message)?.activity;
        if (
            watching &&
            about !== undefined &&
            (op === "join" || op === "sync") &&
            watching.size < TABLE_WATCHED
        )
            watching.add(about);
        if (op === "join") {
            const changes = this.join(session, message, now);
            const mail = this.announce(changes, sessions, now);
            if (changes.refused)
                mail.push([
                    session,
                    {
                        ...this.notice(
                            changes.refused.activity,
                            now,
                            this.people.get(session)?.id
                        ),
                        why: changes.refused.why,
                    },
                ]);
            return mail;
        }
        if (op === "leave") {
            const seat = this.tableOf(session);
            const mail = this.announce(this.leave(session, now), sessions, now);
            // Their table may have gone with them: say what is left anyway.
            if (seat && !mail.some(([to]) => to === session))
                mail.push([session, this.notice(seat.activity, now)]);
            return mail;
        }
        if (op === "rematch")
            return this.announce(
                this.rematch(session, message, now),
                sessions,
                now
            );
        if (op === "start")
            return this.announce(this.start(session, now), sessions, now);
        if (op === "end")
            return this.announce(
                this.end(session, message?.result, now),
                sessions,
                now
            );
        if (op === "sync") {
            const table = this.tableOf(session);
            const member = this.memberOf(session);
            const activity =
                typeof message?.activity === "string"
                    ? message.activity.slice(0, 32)
                    : "";
            return [
                [
                    session,
                    table && member && table.activity === activity
                        ? { ...this.view(table, now), self: member.id }
                        : this.notice(
                              activity,
                              now,
                              this.people.get(session)?.id
                          ),
                ],
            ];
        }
        return [];
    }

    /**
     * Who hears what after a change. A table's players hear its state;
     * the others who asked about the activity hear what is gathering for it.
     */
    announce(
        changes: TableChanges,
        sessions: Iterable<string>,
        now: number
    ): TableMail {
        const mail: TableMail = [];
        const activities = new Set<string>();
        for (const table of changes.changed) {
            activities.add(table.activity);
            if (changes.noticeOnly?.has(table)) continue;
            const view = this.view(table, now);
            for (const member of table.members)
                if (member.state === "here")
                    mail.push([member.session, { ...view, self: member.id }]);
        }
        for (const { table, why, result, members } of changes.ended) {
            activities.add(table.activity);
            const offer = this.rematches.find((r) => r.table === table.id);
            const view = {
                ...this.view(table, now),
                phase: "ended" as const,
                why,
                result,
                ...(offer ? { rematch: this.rematchView(offer, now) } : {}),
            };
            for (const member of members)
                if (member.state === "here")
                    mail.push([member.session, { ...view, self: member.id }]);
        }
        const told = new Set<string>();
        for (const { offer, closed } of changes.rematches ?? []) {
            const { activity } = offer.options;
            if (!offer.options.parallel) activities.add(activity);
            const rematch = this.rematchView(offer, now, closed);
            for (const { id } of offer.players) {
                const to = this.sessionOf(id);
                // Whoever is seated has moved on, or is playing again.
                if (!to || this.tableOf(to)) continue;
                told.add(activity + " " + to);
                mail.push([to, { ...this.notice(activity, now, id), rematch }]);
            }
        }
        // Local rooms pass an iterator, which must survive multiple activities.
        const audience = activities.size > 1 ? [...sessions] : sessions;
        for (const activity of activities) {
            const notice = this.notice(activity, now);
            // A final move can be followed immediately by end(). Send it
            // to watchers before clearing the display, never to the players.
            const last = changes.ended.find(
                ({ table, why }) =>
                    table.activity === activity &&
                    why === "finished" &&
                    table.display?.pending
            );
            const final: typeof notice | null = last?.table.display?.pending
                ? {
                      activity,
                      phase: "idle",
                      waiting: null,
                      busy: true,
                      playing: last.members.length,
                      display: {
                          table: last.table.id,
                          value: last.table.display.pending,
                      },
                  }
                : null;
            for (const session of audience) {
                const person = this.people.get(session);
                if (!person?.watching.has(activity)) continue;
                if (told.has(activity + " " + session)) continue;
                const seat = this.tableOf(session);
                if (seat?.activity === activity) continue;
                if (
                    final &&
                    last &&
                    !last.members.some((m) => m.session === session)
                )
                    mail.push([session, final]);
                mail.push([
                    session,
                    notice.busy && this.rematches.length
                        ? this.notice(activity, now, person.id)
                        : notice,
                ]);
            }
        }
        return mail;
    }

    /** The sessions a table packet from this one goes to, and its sender. */
    recipients(session: string, to = "") {
        const table = this.tableOf(session);
        const sender = this.memberOf(session);
        if (!table || !sender) return null;
        return {
            from: sender.id,
            sessions: table.members
                .filter(
                    (m) =>
                        m.id !== sender.id &&
                        m.state === "here" &&
                        (!to || m.id === to)
                )
                .map((m) => m.session),
        };
    }

    private begin(table: Table, now: number) {
        table.phase = "playing";
        table.startedAt = now;
        table.endsAt = now + TABLE_PLAY_MS;
        table.seed = Math.floor(this.random() * 0x100000000) >>> 0;
        this.settle(table);
    }

    private close(table: Table, why: TableEndReason, result: unknown, now = 0) {
        this.tables.splice(this.tables.indexOf(table), 1);
        // A match that was played to its end can be played again.
        const needs = Math.max(2, table.min);
        if (now && table.members.length >= needs) {
            const { activity, min, max, countdownMs, parallel, open } = table;
            this.rematches.push({
                table: table.id,
                options: { activity, min, max, countdownMs, parallel, open },
                players: table.members.map(({ id, name }) => ({ id, name })),
                wants: [],
                needs,
                goAt: 0,
                heldUntil: 0,
                until: now + TABLE_REMATCH_MS,
            });
            if (this.rematches.length > TABLES_MAX) this.rematches.shift();
        }
        return { table, why, result, members: table.members };
    }

    private vacate(
        session: string,
        consented: boolean,
        now: number
    ): TableChanges {
        const out: TableChanges = { changed: [], ended: [] };
        const table = this.tableOf(session);
        const member = this.memberOf(session);
        if (!table || !member) return out;
        // Nothing is at stake before the start: a drop there is a leave.
        if (consented || table.phase === "gathering")
            table.members.splice(table.members.indexOf(member), 1);
        else
            Object.assign(member, {
                session: "",
                state: "away",
                awayUntil: now + TABLE_AWAY_MS,
            });
        if (!table.members.length)
            out.ended.push(this.close(table, "empty", null));
        else {
            // Short of players again, those who wait go back to waiting.
            if (table.phase === "gathering" && this.waits(table))
                table.startsAt = 0;
            this.settle(table);
            out.changed.push(table);
        }
        return out;
    }

    /** Exactly one host: the earliest arrival still here. */
    private settle(table: Table) {
        const host = table.members.find((m) => m.id === table.host);
        if (host?.state === "here") return;
        table.host = table.members.find((m) => m.state === "here")?.id ?? "";
    }
}
