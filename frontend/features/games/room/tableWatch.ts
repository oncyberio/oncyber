/**
 * What the page itself makes of the matchmaking it carries between a game
 * and its room (gameTables.ts): whether the visitor is looking for players,
 * which match they just played, and who would play it again. The page
 * draws its small "Looking for players" line and the actions after a match
 * from this, and sends the visitor's answers back. Pure: no DOM, no React.
 *
 * A game built before any of this says none of it, and nothing is drawn.
 */

/** The visitor is waiting for a match to start. */
export interface TableSearch {
    activity: string;
    /** Players at the table; 0 while in line for one. */
    count: number;
    /** How many the match needs. */
    min: number;
    max: number;
    /** When it starts, on this page's clock; 0 with no countdown yet. */
    startsAt: number;
    /** A match is on, and they are in line for the next one. */
    queued: boolean;
}
export interface RematchOffer {
    needs: number;
    /** Ids of those who asked for another, and whether that is the visitor. */
    wants: string[];
    wanted: boolean;
    /** Who played it and is still here to ask, the visitor left out. */
    here: string[];
    endsAt: number;
    closed: "" | "timeout" | "gone" | "started";
}
/** The match that just ended, until another begins. */
export interface PlayedMatch {
    activity: string;
    table: string;
    self: string;
    others: { id: string; session: string; name: string }[];
    /** Null where the room or the game doesn't offer one. */
    rematch: RematchOffer | null;
}
export interface TableWatchState {
    search: TableSearch | null;
    match: PlayedMatch | null;
    /** A match is being played now. */
    playing: boolean;
}

/** What the bridge does for the page. */
export interface TableLine {
    /** A `table` message to the game's frame. */
    post(data: object): void;
    /** A request to the room in the visitor's name. */
    ask(request: Record<string, unknown>): void;
}

/** A game asks about each of its activities as it starts: wait for them all. */
const SETTLE_MS = 400;
/** A game that hasn't given up the seat by now has it given up for it. */
const STOP_MS = 800;

const NOTHING: TableWatchState = { search: null, match: null, playing: false };
const text = (value: unknown, max: number) =>
    typeof value === "string" ? value.slice(0, max) : "";
const count = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value > 0
        ? value
        : 0;
const list = (value: unknown): any[] =>
    Array.isArray(value) ? value.slice(0, 8) : [];

export class TableWatch {
    state: TableWatchState = NOTHING;
    private listeners = new Set<() => void>();
    private line: TableLine | null = null;
    /** What the game last asked for when it sat the visitor down. */
    private joined = {
        activity: "",
        wait: false,
        pill: true,
        rematch: true,
    };
    private asked = new Set<string>();
    /** The visitor came by "Find match" and hasn't been seated yet. */
    private wanted = false;
    private found: string | null = null;
    private open = false;
    private seated = "";
    private finding?: ReturnType<typeof setTimeout>;
    private stopping?: ReturnType<typeof setTimeout>;

    constructor(private now: () => number = () => Date.now()) {}

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };
    read = () => this.state;

    private set(next: Partial<TableWatchState>) {
        const state = { ...this.state, ...next };
        if (JSON.stringify(state) === JSON.stringify(this.state)) return;
        this.state = state;
        this.listeners.forEach((listener) => listener());
    }

    /** The bridge to a room, and null when the page lets it go. */
    attach(line: TableLine | null) {
        this.line = line;
        this.lost();
    }

    /** The room is gone: whoever was waiting is waiting no more. */
    lost() {
        this.asked.clear();
        this.seated = "";
        clearTimeout(this.finding);
        this.quiet();
        this.set(NOTHING);
    }

    private quiet() {
        clearTimeout(this.stopping);
        this.stopping = undefined;
    }

    dispose() {
        this.line = null;
        this.lost();
        this.listeners.clear();
    }

    /** They came to find a match (or didn't): seat them once the game can. */
    findMatch(wanted = true) {
        this.wanted = wanted;
        this.settle();
    }

    /** The game is on screen and the visitor is in it. */
    entered() {
        this.open = true;
        this.settle();
    }

    private settle() {
        clearTimeout(this.finding);
        if (!this.wanted || !this.open || !this.asked.size) return;
        this.finding = setTimeout(() => {
            // The game itself; or its one activity, when it has just that.
            const activity = this.asked.has("")
                ? ""
                : this.asked.size === 1
                ? Array.from(this.asked)[0]
                : null;
            if (!this.wanted || !this.line || activity === null) return;
            this.wanted = false;
            this.found = activity;
            this.line.post({ find: { activity } });
        }, SETTLE_MS);
    }

    /** A `table` message from the game that went on to the room. */
    requested(message: any) {
        if (message?.op === "join") {
            this.joined = {
                activity: text(message.activity ?? "", 32),
                wait: message.wait === true,
                pill: message.pill !== false,
                rematch: message.rematch !== false,
            };
        } else if (message?.op === "leave") {
            this.seated = "";
            this.quiet();
            this.found = null;
            this.set({ search: null });
        }
    }

    /** The page's line is for those who chose to wait, and only once. */
    private shows(activity: string) {
        return (
            this.joined.pill &&
            this.joined.activity === activity &&
            (this.joined.wait || this.found === activity)
        );
    }

    /** What the room said about an activity, on its way to the game. */
    heard(message: any) {
        const activity = text(message?.activity, 32);
        const members = list(message.members).map((m) => ({
            id: text(m?.id, 64),
            session: text(m?.session, 64),
            name: text(m?.name, 24).trim() || "Player",
        }));
        const self = text(message.self, 64);
        if (self && message.phase === "gathering") {
            this.wanted = false;
            this.seated = activity;
            this.set({
                match: null,
                playing: false,
                search:
                    this.shows(activity) && !this.stopping
                        ? {
                              activity,
                              count: members.length,
                              min: count(message.min) || 2,
                              max: count(message.max) || 2,
                              startsAt: count(message.startsIn)
                                  ? this.now() + count(message.startsIn)
                                  : 0,
                              queued: false,
                          }
                        : null,
            });
            return;
        }
        if (self && message.phase === "playing") {
            this.wanted = false;
            this.found = null;
            this.seated = activity;
            this.set({ search: null, match: null, playing: true });
            return;
        }
        if (self && message.phase === "ended") {
            this.seated = "";
            const played =
                message.why === "finished" || message.why === "timeout";
            this.set({
                search: null,
                playing: false,
                match:
                    played && members.length > 1
                        ? {
                              activity,
                              table: text(message.table, 32),
                              self,
                              others: members.filter((m) => m.id !== self),
                              rematch:
                                  message.rematch && this.joined.rematch
                                      ? this.offer(message.rematch, self)
                                      : null,
                          }
                        : null,
            });
            return;
        }
        if (message.phase !== "idle") return;
        if (!this.asked.has(activity)) {
            this.asked.add(activity);
            this.settle();
        }
        const { match, search } = this.state;
        if (
            message.rematch &&
            match?.rematch &&
            match.table === message.rematch.table
        )
            this.set({
                match: {
                    ...match,
                    rematch: this.offer(message.rematch, match.self),
                },
            });
        const refused = message.why === "busy" || message.why === "full";
        if (refused && this.joined.wait && this.shows(activity))
            this.set({
                search: {
                    activity,
                    count: 0,
                    min: 0,
                    max: 0,
                    startsAt: 0,
                    queued: true,
                },
            });
        else if (search?.activity === activity && !search.queued)
            this.set({ search: null });
    }

    private offer(value: any, self: string): RematchOffer {
        const wants = list(value.wants).map((id) => text(id, 64));
        const closed = text(value.closed, 16);
        return {
            needs: count(value.needs) || 2,
            wants,
            wanted: wants.includes(self),
            here: list(value.players)
                .map((player) => text(player?.id, 64))
                .filter((id) => id && id !== self),
            endsAt: this.now() + count(value.endsIn),
            closed:
                closed === "timeout" ||
                closed === "gone" ||
                closed === "started"
                    ? closed
                    : closed
                    ? "gone"
                    : "",
        };
    }

    /** The visitor pressed Cancel. */
    stop() {
        const { search } = this.state;
        if (!search) return;
        this.found = null;
        this.line?.post({ stop: { activity: search.activity } });
        this.quiet();
        // The game gives the seat up; one that doesn't is not waited for.
        this.stopping = setTimeout(() => {
            this.stopping = undefined;
            if (this.seated === search.activity && !this.state.playing)
                this.line?.ask({ op: "leave" });
        }, STOP_MS);
        this.set({ search: null });
    }

    /** The visitor asks for another match, or takes it back. */
    rematch(want = true) {
        const { match } = this.state;
        if (!match?.rematch || match.rematch.closed) return;
        this.line?.ask({
            op: "rematch",
            table: match.table,
            ...(want ? {} : { want: false }),
        });
    }
}
