import { getMessageBytes, Protocol } from "colyseus";
import { performance } from "perf_hooks";

// Process-wide, bounded aggregation. One log per active game/channel per
// minute (not every packet or room). No room, session or player identifiers.
const WINDOW_MS = 60_000;
const MAX_GROUPS = 256;
type Channel = "game-match" | "game-table-data";
type Counters = {
    ingressPackets: number;
    ingressMessageBytes: number;
    egressDeliveries: number;
    egressMessageBytes: number;
    rejected: number;
    encodingErrors: number;
    connectedClientMs: number;
    peakClients: number;
};
const empty = (): Counters => ({
    ingressPackets: 0,
    ingressMessageBytes: 0,
    egressDeliveries: 0,
    egressMessageBytes: 0,
    rejected: 0,
    encodingErrors: 0,
    connectedClientMs: 0,
    peakClients: 0,
});

export function metricGame(label: unknown): string {
    if (typeof label !== "string") return "unknown";
    const party = label.indexOf("-party-");
    const game = party >= 0 ? label.slice(8, party) : label.endsWith("-social-v1") ? label.slice(8, -10) : "";
    return label.startsWith("oncyber-") && /^[a-z0-9][a-z0-9-]{0,62}$/.test(game) ? game : "unknown";
}

export function createRelayMetrics({
    log = (record: object) => console.log(JSON.stringify(record)),
    now = Date.now,
    encode = (channel: Channel, message: unknown) => getMessageBytes[Protocol.ROOM_DATA](channel, message).byteLength,
}: {
    log?: (record: object) => void;
    now?: () => number;
    encode?: (channel: Channel, message: unknown) => number;
} = {}) {
    type Group = { counts: Counters; clients: number; lastAt: number };
    const groups = new Map<string, Group>();
    let started = now(),
        cpu = process.cpuUsage(),
        loop = performance.eventLoopUtilization();
    function group(game: string, channel: Channel) {
        const key = game + "|" + channel;
        if (!groups.has(key) && groups.size >= MAX_GROUPS) return null;
        if (!groups.has(key)) groups.set(key, { counts: empty(), clients: 0, lastAt: now() });
        return groups.get(key)!;
    }
    function accountTime(group: Group, at: number) {
        group.counts.connectedClientMs += Math.max(0, at - group.lastAt) * group.clients;
        group.lastAt = at;
    }
    return {
        presence(game: string, channel: Channel, change: number) {
            const live = group(game, channel);
            if (!live) return;
            accountTime(live, now());
            live.clients = Math.max(0, live.clients + change);
            live.counts.peakClients = Math.max(live.counts.peakClients, live.clients);
        },
        relay(game: string, channel: Channel, inbound: unknown, outbound: unknown, deliveries: number) {
            const row = group(game, channel)?.counts;
            if (!row) return;
            row.ingressPackets++;
            row.egressDeliveries += deliveries;
            try {
                row.ingressMessageBytes += encode(channel, inbound);
                if (deliveries) row.egressMessageBytes += encode(channel, outbound) * deliveries;
            } catch {
                row.encodingErrors++;
            }
        },
        reject(game: string, channel: Channel) {
            const row = group(game, channel)?.counts;
            if (row) row.rejected++;
        },
        flush() {
            const at = now(),
                windowMs = at - started;
            if (windowMs <= 0) return;
            const nextCpu = process.cpuUsage(),
                nextLoop = performance.eventLoopUtilization();
            if (groups.size) {
                const common = { schema: 1, windowMs, region: process.env.FLY_REGION || "local" };
                try {
                    for (const [key, value] of groups) {
                        const [game, channel] = key.split("|");
                        accountTime(value, at);
                        log({ kind: "game_transport_server", ...common, game, channel, ...value.counts });
                    }
                    // Not attributable to any one title; compare alongside
                    // provider-wide CPU/memory and concurrent player counts.
                    log({ kind: "game_transport_process", ...common, cpuUserMicros: nextCpu.user - cpu.user, cpuSystemMicros: nextCpu.system - cpu.system, eventLoopUtilization: performance.eventLoopUtilization(nextLoop, loop).utilization, rssBytes: process.memoryUsage().rss });
                } catch {
                    /* metrics never affect forwarding */
                }
            }
            for (const [key, group] of groups) {
                if (!group.clients) groups.delete(key);
                else {
                    group.counts = empty();
                    group.counts.peakClients = group.clients;
                    group.lastAt = at;
                }
            }
            started = at;
            cpu = nextCpu;
            loop = nextLoop;
        },
    };
}

const metrics = createRelayMetrics();
let timer: ReturnType<typeof setInterval> | undefined;
export function relayMetrics(label: unknown, channel: Channel) {
    const game = metricGame(label);
    if (!timer) {
        timer = setInterval(() => metrics.flush(), WINDOW_MS);
        timer.unref();
    }
    return {
        relay(inbound: unknown, outbound: unknown, deliveries: number) {
            metrics.relay(game, channel, inbound, outbound, deliveries);
        },
        reject() {
            metrics.reject(game, channel);
        },
        presence(change: number) {
            metrics.presence(game, channel, change);
        },
    };
}
