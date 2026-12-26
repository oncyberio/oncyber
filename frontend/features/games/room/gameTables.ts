import type { TransportMonitor } from "../health/transportHealth";
import { MatchMesh, type IceConfig } from "./matchMesh";
import { readMatchRoute, type MatchRoute } from "./matchRoute";
import type { TableWatch } from "./tableWatch";
/**
 * The page's half of matchmaking (docs/games/matchmaking.md): a game asks
 * to gather players for itself or for one part of it, the game's room
 * (multiplayer/src/rooms/cyber/events/MatchTablesHandler.ts) runs the
 * countdown and the match, and this passes both ways between the room and
 * the game's frame. It works in any game room, public or a party's.
 *
 * From the game: `table` ({ op: "join" | "leave" | "start" | "end" |
 * "sync" | "display" | "rematch", ... }) and `table-data` ({ data, to? }).
 * To the game: `table` ({ state }, or the page's own { find } and { stop },
 * tableWatch.ts), `table-data` ({ from, data }) and
 * `table-limit` ({ dropped }).
 *
 * The room checks everything. The page drops only what could never pass
 * (a packet too large, a flood), and answers for the room while there is
 * none: `{ activity, offline: true }`, so a game plays on alone at once.
 */
import {
    MATCH_BURST,
    MATCH_RATE,
    readMatchSend,
    type MatchRoom,
} from "./gameMatch";

/** The room's own limit on requests (MatchTablesHandler.ts). */
export const TABLE_OP_RATE = 5;
export const TABLE_OP_BURST = 10;
/** Activities the page keeps in step for one game. */
const WATCHED_MAX = 16;
const TABLE_OPS = [
    "join",
    "leave",
    "start",
    "end",
    "sync",
    "display",
    "rematch",
];
const ACTIVITY = /^[a-z0-9][a-z0-9-]{0,31}$/;
const RESULT_BYTES = 1000;

/**
 * The activity a `table` message from the frame asks about, or null. The
 * page keeps these from the moment the frame can speak (GamePage.tsx).
 */
export function tableActivity(message: unknown): string | null {
    const request = readTableRequest(message);
    if (request?.op === "display") return null;
    const activity = request?.activity;
    return typeof activity === "string" ? activity : null;
}

/** A `table` message from the frame as the room takes it, or null. */
export function readTableRequest(message: any): Record<string, unknown> | null {
    const op = message?.op;
    if (!TABLE_OPS.includes(op)) return null;
    const out: Record<string, unknown> = { op };
    if (op === "join" || op === "sync" || op === "display") {
        const activity =
            op === "display" ? message.activity : message.activity ?? "";
        if (
            typeof activity !== "string" ||
            (activity !== "" && !ACTIVITY.test(activity))
        )
            return null;
        out.activity = activity;
    }
    if (op === "display") {
        if (
            typeof message.table !== "string" ||
            !/^t[1-9][0-9]{0,30}$/.test(message.table) ||
            typeof message.value !== "string" ||
            !/^[ -~]{1,256}$/.test(message.value)
        )
            return null;
        out.table = message.table;
        out.value = message.value;
    }
    if (op === "join") {
        for (const key of ["min", "max", "countdown"])
            if (Number.isFinite(message[key])) out[key] = message[key];
        if (message.parallel === true) out.parallel = true;
        if (message.open === true) out.open = true;
        if (message.wait === true) out.wait = true;
    }
    if (op === "rematch") {
        if (
            typeof message.table !== "string" ||
            !/^t[1-9][0-9]{0,30}$/.test(message.table)
        )
            return null;
        out.table = message.table;
        if (message.want === false) out.want = false;
    }
    if (op === "end" && message.result !== undefined) {
        try {
            if (JSON.stringify(message.result).length <= RESULT_BYTES)
                out.result = message.result;
        } catch {
            // A result that isn't JSON is no result.
        }
    }
    return out;
}

class Budget {
    private tokens: number;
    private last = 0;
    constructor(private rate: number, private burst: number) {
        this.tokens = burst;
    }
    take(now: number) {
        this.tokens = Math.min(
            this.burst,
            this.tokens + ((now - this.last) / 1000) * this.rate
        );
        this.last = now;
        if (this.tokens < 1) return false;
        this.tokens -= 1;
        return true;
    }
}

export class TablesBridge {
    private room: MatchRoom | null = null;
    private mesh?: MatchMesh;
    private expiry?: ReturnType<typeof setTimeout>;
    private active: { activity: string; table: string } | null = null;
    private abandoned?: string;
    private ops = new Budget(TABLE_OP_RATE, TABLE_OP_BURST);
    private packets = new Budget(MATCH_RATE, MATCH_BURST);
    // What the game has asked about: told again when the room changes.
    private watched = new Set<string>();
    private dropped = 0;
    private toldAt = 0;
    private watcher?: TableWatch;

    constructor(
        /** `table`, `table-data` and `table-limit`, to the game's frame. */
        private post: (kind: string, data: object) => void,
        private now: () => number = () => Date.now(),
        ice?: IceConfig,
        private telemetry?: TransportMonitor,
        /** What `rtc` means from a room that names no route. */
        private unsaid: MatchRoute = "relay"
    ) {
        if (ice)
            this.mesh = new MatchMesh(
                false,
                ice,
                (from, data) =>
                    post("table-data", { from, data, ...this.active }),
                () => this.attach(null),
                this.telemetry
            );
    }

    /** The page's own reading of the tables (tableWatch.ts). */
    observe(watcher: TableWatch) {
        this.watcher = watcher;
        watcher.attach({
            post: (data) => this.post("table", data),
            ask: (request) => this.request(request),
        });
    }

    dispose() {
        this.watcher?.attach(null);
        this.watcher = undefined;
        clearTimeout(this.expiry);
        this.mesh?.close();
        this.room = null;
    }

    directStats() {
        return this.mesh?.stats() ?? [];
    }

    /** Call with the room each time it connects, and null when it drops. */
    attach(room: MatchRoom | null, reconnecting = false) {
        if (!room && reconnecting && this.expiry) return;
        clearTimeout(this.expiry);
        this.expiry = undefined;
        this.room = room;
        if (room) this.mesh?.attach(room);
        else if (reconnecting && this.mesh?.canContinue()) {
            this.mesh.offline();
            // The room holds a seat for 20 s. Never extend this grace just
            // because another reconnect attempt failed.
            this.expiry = setTimeout(() => this.attach(null), 20_000);
            return;
        } else this.mesh?.close();
        if (!room) {
            this.telemetry?.matchSeats(0, "table");
            this.active = null;
            this.watcher?.lost();
            for (const activity of this.watched) this.offline(activity);
            return;
        }
        room.onMessage("game-table", (message) => {
            if (this.room !== room || typeof message?.activity !== "string")
                return;
            // A rejoin can restore a held seat before our leave is applied.
            // Do not reconnect to it, even briefly.
            if (message.activity === this.abandoned) {
                if (message.self && message.phase !== "ended") return;
                this.abandoned = undefined;
            }
            if (
                message.self &&
                message.table &&
                Array.isArray(message.members) &&
                (message.phase === "gathering" || message.phase === "playing")
            ) {
                this.telemetry?.matchSeats(
                    message.members.filter(
                        (member) =>
                            member?.state === "here" &&
                            member?.seat !== "spectator"
                    ).length,
                    "table"
                );
                this.active = {
                    activity: message.activity,
                    table: message.table,
                };
                const route = readMatchRoute(message, this.unsaid);
                if (route)
                    this.mesh?.roster(
                        message.table,
                        message.self,
                        message.members,
                        route
                    );
                else this.mesh?.clear();
            } else if (
                message.activity === this.active?.activity &&
                ["ended", "idle"].includes(message.phase)
            ) {
                this.mesh?.clear();
                this.telemetry?.matchSeats(0, "table");
                this.active = null;
            }
            this.watcher?.heard(message);
            const { rtc, route, ...state } = message;
            this.post("table", { state });
        });
        room.onMessage("game-table-data", (message) => {
            if (this.room !== room || !Array.isArray(message)) return;
            const [from, data, table] = message;
            if (table !== undefined && table !== this.active?.table) return;
            if (typeof from === "string" && Array.isArray(data)) {
                this.telemetry?.room("match", "Received", message);
                if (this.mesh) this.mesh.receive(from, data);
                else this.post("table-data", { from, data, ...this.active });
            }
        });
        room.onMessage("game-table-limit", (message) => {
            if (this.room === room) {
                const dropped = Number(message?.dropped) || 1;
                this.telemetry?.drop("remote", dropped);
                this.post("table-limit", { dropped });
            }
        });
        // A new connection: the room says where each activity stands now
        // (a seat held through a drop comes back with it).
        if (this.abandoned !== undefined) {
            this.forward({ op: "leave" });
            this.forward({ op: "sync", activity: this.abandoned });
        }
        for (const activity of this.watched)
            if (activity !== this.abandoned)
                this.forward({ op: "sync", activity });
    }

    /**
     * What the game asked about before this bridge was there to hear it
     * (a game can load ahead of its room): the room is asked where each
     * stands as soon as it connects, so that first question is answered.
     */
    watch(activities: Iterable<string>) {
        for (const activity of activities) {
            if (this.watched.size >= WATCHED_MAX) return;
            if (this.watched.has(activity)) continue;
            this.watched.add(activity);
            if (this.room) this.forward({ op: "sync", activity });
        }
    }

    /** A `table` message from the game's frame. True when it was sent on. */
    request(message: unknown) {
        const request = readTableRequest(message);
        if (!request) return false;
        this.watcher?.requested(message);
        const activity = request.activity;
        if (
            request.op !== "display" &&
            typeof activity === "string" &&
            this.watched.size < WATCHED_MAX
        )
            this.watched.add(activity);
        if (!this.room) {
            if (request.op === "leave" || request.op === "end") {
                if (this.active) this.abandoned = this.active.activity;
                this.attach(null);
                return false;
            }
            if (this.expiry && this.active?.activity === activity) return false;
            if (request.op !== "display" && typeof activity === "string")
                this.offline(activity);
            return false;
        }
        if (!this.ops.take(this.now())) return false;
        if (request.op === "leave") {
            this.telemetry?.matchSeats(0, "table");
            this.active = null;
            this.mesh?.clear();
        }
        return this.forward(request);
    }

    /** A `table-data` message from the frame. True when it was sent on. */
    data(message: unknown) {
        const now = this.now();
        const allowed = this.packets.take(now);
        const packet = readMatchSend(message);
        if ((!this.room && !this.mesh?.canContinue()) || !packet || !allowed) {
            // Offline packets are simply lost; only a live refusal is news.
            if (this.room) this.refuse(now);
            return false;
        }
        try {
            if (this.mesh?.send(packet)) return true;
            if (!this.room) return false;
            delete packet.sure;
            this.room.send("game-table-data", packet);
            if (!this.mesh) this.telemetry?.fallback("policy");
            this.telemetry?.room("match", "Sent", packet);
            return true;
        } catch {
            return false;
        }
    }

    private forward(request: Record<string, unknown>) {
        try {
            this.room?.send("game-table", request);
            return !!this.room;
        } catch {
            return false;
        }
    }

    private offline(activity: string) {
        this.post("table", { state: { activity, offline: true } });
    }

    private refuse(now: number) {
        this.telemetry?.drop("local");
        this.dropped += 1;
        if (now - this.toldAt < 1000) return;
        this.post("table-limit", { dropped: this.dropped });
        this.dropped = 0;
        this.toldAt = now;
    }
}
