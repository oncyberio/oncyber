import { relayMetrics } from "../match/transportMetrics";
import { MatchSignals, matchRoute } from "../match/signaling";
import { Client, Room } from "colyseus";

import { MATCH_BURST, MATCH_MAX_BYTES, MATCH_RATE, isGameRoom, isPartyRoom } from "../match/limits";
import { PacketBudget, seatId } from "../match/roster";
import { MatchTables, TableChanges, TableMail } from "../match/tables";
import { assetUrl } from "./MatchChannelHandler";

// Matchmaking in a game's room, public or a party's: players gather at a
// table for the game or for one part of it ("boats"), the room counts down
// and starts the match, then relays the table's packets between its
// players only. The rules are match/tables.ts, the same file the games
// runtime runs in memory (games/runtime/src/tables.ts).
//
// From a client: "game-table" ({ op: "join" | "leave" | "start" | "end" |
// "rematch" | "sync", ... }) and "game-table-data" ({ data, to? }). To a client:
// "game-table" (their table, or what is gathering for an activity),
// "game-table-data" ([from, data]) and "game-table-limit" ({ dropped }).
//
// The room relays packets without reading them, within the match channel's
// limits per sender. Who wins is the game's business: a table's host ends
// the match with a small result the room passes on unread.

/** Table requests a second from one session, with a burst. */
export const TABLE_OP_RATE = 5;
export const TABLE_OP_BURST = 10;
const KEY = /^[A-Za-z0-9_-]{16,80}$/;

type Budget = { ops: PacketBudget; data: PacketBudget; dropped: number; toldAt: number };

function decoded(value: unknown) {
    const raw = typeof value === "string" ? value.slice(0, 400) : "";
    try {
        return decodeURIComponent(raw);
    } catch (err) {
        return raw;
    }
}

export class MatchTablesHandler {
    readonly tables = new MatchTables();
    private budgets = new Map<string, Budget>();
    private timer: { clear(): void } | null = null;

    private signals: MatchSignals;

    private telemetry: ReturnType<typeof relayMetrics>;

    private constructor(private room: Room, label: string) {
        this.telemetry = relayMetrics(label, "game-table-data");
        // Tables in a public room seat people who never chose each other.
        this.signals = new MatchSignals(room, "game-table-rtc", matchRoute(isPartyRoom(label)), (session) => {
            const table = this.tables.tableOf(session);
            const member = this.tables.memberOf(session);
            return table && member ? { id: member.id, scope: table.id } : null;
        });
        room.onMessage("game-table", (client, message) => this.request(client, message));
        room.onMessage("game-table-data", (client, message) => this.relay(client, message));
        this.timer = room.clock.setInterval(() => this.publish(this.tables.tick(Date.now())), 250);
    }

    /** Null for a room that isn't a game's: galleries keep no tables. */
    static for(room: Room, label: unknown) {
        return isGameRoom(label) ? new MatchTablesHandler(room, String(label)) : null;
    }

    join(client: Client, options: any) {
        const now = Date.now();
        const key = typeof options?.matchKey === "string" && KEY.test(options.matchKey) ? options.matchKey : "";
        this.signals.join(client.sessionId);
        if (!this.budgets.has(client.sessionId)) this.telemetry.presence(1);
        this.budgets.set(client.sessionId, {
            ops: new PacketBudget(TABLE_OP_RATE, TABLE_OP_BURST, now),
            data: new PacketBudget(MATCH_RATE, MATCH_BURST, now),
            dropped: 0,
            toldAt: 0,
        });
        this.publish(
            this.tables.enter(client.sessionId, key ? seatId(key) : client.sessionId, {
                name: decoded(options?.username).slice(0, 24),
                pfp: assetUrl(options?.avatar),
                avatarUrl: assetUrl(options?.VRM),
            })
        );
    }

    leave(client: Client, consented: boolean) {
        this.signals.leave(client.sessionId);
        if (this.budgets.delete(client.sessionId)) this.telemetry.presence(-1);
        this.publish(this.tables.exit(client.sessionId, consented, Date.now()));
    }

    dispose() {
        this.timer?.clear();
        this.telemetry.presence(-this.budgets.size);
        this.budgets.clear();
    }

    private sessions() {
        return this.room.clients.map((c) => c.sessionId);
    }

    private request(client: Client, message: any) {
        const now = Date.now();
        if (!this.budgets.get(client.sessionId)?.ops.take(now)) return;
        this.post(this.tables.request(client.sessionId, message, this.sessions(), now));
    }

    private publish(changes: TableChanges) {
        if (changes.changed.length || changes.ended.length || changes.rematches?.length) this.post(this.tables.announce(changes, this.sessions(), Date.now()));
    }

    private post(mail: TableMail) {
        if (!mail.length) return;
        const clients = new Map(this.room.clients.map((c) => [c.sessionId, c]));
        for (const [session, message] of mail) clients.get(session)?.send("game-table", message.self ? { ...message, ...this.signals.notice } : message);
    }

    private relay(client: Client, message: any) {
        const now = Date.now();
        const state = this.budgets.get(client.sessionId);
        const to = typeof message?.to === "string" ? message.to : "";
        const route = this.tables.recipients(client.sessionId, to);
        if (!route || !state) return;
        const data = message?.data;
        let allowed = Array.isArray(data) && state.data.take(now);
        if (allowed) {
            try {
                allowed = JSON.stringify(data).length <= MATCH_MAX_BYTES;
            } catch (err) {
                allowed = false;
            }
        }
        if (!allowed) {
            this.telemetry.reject();
            state.dropped += 1;
            if (now - state.toldAt >= 1000) {
                client.send("game-table-limit", { dropped: state.dropped });
                state.dropped = 0;
                state.toldAt = now;
            }
            return;
        }
        const envelope = this.signals.enabled ? [route.from, data, this.tables.tableOf(client.sessionId).id] : [route.from, data];
        let deliveries = 0;
        for (const session of route.sessions) {
            const recipient = this.room.clients.find((c) => c.sessionId === session);
            if (!recipient) continue;
            recipient.send("game-table-data", envelope);
            deliveries++;
        }
        this.telemetry.relay({ data, ...(to.length <= 80 && to ? { to } : {}) }, envelope, deliveries);
    }
}
