/**
 * What a visit's matches put on the wire, and by which way: straight to the
 * other player, through TURN, or through the room's server
 * (docs/games/telemetry.md). Bridges and links report here; this adds up
 * and sends one bounded summary a minute. It never sees who anyone is, and
 * reads no address: of a connection it keeps only whether a relay is in it.
 */
import { Histogram } from "./histogram";

export type MatchTrafficWindow = {
    kind: "match-traffic";
    roomType: "party" | "table";
    /** Most people playing at once, this visitor included. */
    players: "2" | "3-4" | "5-8";
    /** Seconds in which match packets moved. */
    seconds: number;
    /** The same seconds by the way this visitor's links took. */
    directSeconds: number;
    turnSeconds: number;
    roomSeconds: number;
    /** Sent and received by this visitor. */
    directBytes: number;
    turnBytes: number;
    roomBytes: number;
    /** Player to player and back, over the links. */
    rttP50Ms: number | null;
    rttP95Ms: number | null;
    /** To the room and back. */
    roomRttP50Ms: number | null;
    roomRttP95Ms: number | null;
    /** Probes over the links, and those nobody answered in time. */
    probes: number;
    probesLost: number;
};

/** How often links are read; a link's last few seconds go uncounted. */
export const TRAFFIC_STEP_MS = 5000;
const WINDOW_SECONDS = 60;
/** Half an hour of play. */
const MAX_WINDOWS = 30;

/** The way a connection's packets take now, and how much went by it. */
export function readPath(
    report: RTCStatsReport
): { id: string; relay: boolean; bytes: number } | null {
    let chosen: any;
    report.forEach((stat: any) => {
        if (stat.type === "transport" && stat.selectedCandidatePairId)
            chosen = report.get(stat.selectedCandidatePairId) ?? chosen;
    });
    // Firefox has no transport statistic.
    if (!chosen)
        report.forEach((stat: any) => {
            if (
                stat.type === "candidate-pair" &&
                (stat.selected ||
                    (stat.nominated && stat.state === "succeeded"))
            )
                chosen = stat;
        });
    if (!chosen) return null;
    return {
        id: chosen.id,
        relay: [chosen.localCandidateId, chosen.remoteCandidateId].some(
            (id) => (report.get(id) as any)?.candidateType === "relay"
        ),
        bytes: (chosen.bytesSent || 0) + (chosen.bytesReceived || 0),
    };
}

type Link = {
    route: "direct" | "turn" | null;
    pair: string;
    bytes: number;
};
type Kind = MatchTrafficWindow["roomType"];

export class MatchTraffic {
    private links = new Map<RTCPeerConnection, Link>();
    /** The others in each match under way. */
    private others = new Map<Kind, number>();
    private timer?: ReturnType<typeof setInterval>;
    private rtt = new Histogram(5, 2000);
    private room = new Histogram(5, 2000);
    private count = this.nothing();
    private moved = false;
    private at = 0;
    private windows = 0;

    constructor(
        private send: (window: MatchTrafficWindow) => void,
        private now: () => number = () => performance.now()
    ) {}

    private nothing() {
        return {
            roomType: "table" as Kind,
            players: 0,
            seconds: 0,
            direct: 0,
            turn: 0,
            directBytes: 0,
            turnBytes: 0,
            roomBytes: 0,
            probes: 0,
            lost: 0,
        };
    }

    /** Who is in a match. Nobody else: there is nothing to count. */
    players(
        kind: Kind,
        self: string,
        members: readonly { id: string; state?: string; seat?: string }[]
    ) {
        const here = members.filter(
            (m) => m.state !== "away" && m.seat !== "spectator"
        );
        const others = here.filter((m) => m.id !== self).length;
        if (!others || others === here.length) return this.stop(kind);
        this.others.set(kind, others);
        if (this.timer || this.windows >= MAX_WINDOWS) return;
        this.at = this.now();
        this.timer = setInterval(() => this.step(), TRAFFIC_STEP_MS);
    }

    stop(kind: Kind) {
        if (!this.others.has(kind)) return;
        this.accrue();
        this.others.delete(kind);
        if (this.others.size) return;
        clearInterval(this.timer);
        this.timer = undefined;
        this.flush();
    }

    /** A packet that went, or came, through the room. */
    byRoom(data: unknown) {
        if (!this.timer) return;
        this.moved = true;
        this.count.roomBytes += JSON.stringify(data).length;
    }
    /** A packet that took a link. Its bytes are the browser's to count. */
    byLink() {
        this.moved = true;
    }
    probe(lost: boolean) {
        this.count.probes++;
        if (lost) this.count.lost++;
    }
    answered(ms: number) {
        this.rtt.add(ms);
    }
    roomTrip(ms: number) {
        this.room.add(ms);
    }

    watch(pc: RTCPeerConnection) {
        this.links.set(pc, { route: null, pair: "", bytes: 0 });
    }
    unwatch(pc: RTCPeerConnection) {
        this.links.delete(pc);
    }

    private step() {
        this.accrue();
        for (const pc of this.links.keys()) void this.read(pc);
        if (this.count.seconds >= WINDOW_SECONDS) this.flush();
    }

    private async read(pc: RTCPeerConnection) {
        let path: ReturnType<typeof readPath>;
        try {
            path = readPath(await pc.getStats());
        } catch {
            return;
        }
        const link = this.links.get(pc);
        if (!link || !path) return;
        // Another pair took over: what it carried, it carried by now.
        const before = link.pair === path.id ? link.bytes : 0;
        const bytes = Math.max(0, path.bytes - before);
        link.route = path.relay ? "turn" : "direct";
        link.pair = path.id;
        link.bytes = path.bytes;
        this.count[path.relay ? "turnBytes" : "directBytes"] += bytes;
    }

    /** The time since the last step, if anyone sent anything in it. */
    private accrue() {
        const now = this.now();
        // A sleeping tab's one late step is not a minute of play.
        const seconds = Math.min(now - this.at, 2 * TRAFFIC_STEP_MS) / 1000;
        this.at = now;
        if (!this.moved || !this.others.size) return;
        this.moved = false;
        const others = Math.max(...this.others.values());
        const by = (route: Link["route"]) =>
            Math.min(
                1,
                [...this.links.values()].filter((l) => l.route === route)
                    .length / others
            );
        const { count } = this;
        if (this.others.has("party")) count.roomType = "party";
        count.players = Math.max(count.players, others + 1);
        count.seconds += seconds;
        count.direct += seconds * by("direct");
        count.turn += seconds * by("turn");
    }

    /** Sends what has been counted; nothing when nobody played. */
    flush() {
        const { count } = this;
        const seconds = Math.round(count.seconds);
        if (!seconds || this.windows >= MAX_WINDOWS) return;
        this.windows++;
        this.count = this.nothing();
        // Whole kilobytes: finer says nothing more.
        const bytes = (value: number) =>
            Math.min(1e9, Math.round(value / 1000) * 1000);
        const direct = Math.min(seconds, Math.round(count.direct));
        const turn = Math.min(seconds - direct, Math.round(count.turn));
        const window: MatchTrafficWindow = {
            kind: "match-traffic",
            roomType: count.roomType,
            players:
                count.players <= 2 ? "2" : count.players <= 4 ? "3-4" : "5-8",
            seconds,
            directSeconds: direct,
            turnSeconds: turn,
            roomSeconds: seconds - direct - turn,
            directBytes: bytes(count.directBytes),
            turnBytes: bytes(count.turnBytes),
            roomBytes: bytes(count.roomBytes),
            rttP50Ms: this.rtt.quantile(0.5),
            rttP95Ms: this.rtt.quantile(0.95),
            roomRttP50Ms: this.room.quantile(0.5),
            roomRttP95Ms: this.room.quantile(0.95),
            probes: count.probes,
            probesLost: count.lost,
        };
        this.rtt.clear();
        this.room.clear();
        if (this.windows >= MAX_WINDOWS) {
            clearInterval(this.timer);
            this.timer = undefined;
        }
        this.send(window);
    }

    dispose() {
        this.accrue();
        clearInterval(this.timer);
        this.timer = undefined;
        this.others.clear();
        this.links.clear();
        this.flush();
    }
}
