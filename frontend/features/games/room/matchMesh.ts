import type {
    FallbackReason,
    TransportMonitor,
} from "../health/transportHealth";
import type { MatchRoom } from "./gameMatch";
import { MatchPeer, type RoomLeg } from "./matchPeer";
import { encodePacket, type Packet, validPacket } from "./matchWire";
import type { IceConfig, MatchRoute } from "./matchRoute";
import { verifySignal, type MatchSeat } from "./matchSignal";

export type { IceConfig };
type Pending = { packet: Packet; missing: Map<string, string>; at: number };
type Seat = MatchSeat & { seat?: string; state: string };

// One mesh per room channel. Bound every link to a live room session AND
// seat. A returning seat or changed table gets a fresh handshake.
export class MatchMesh {
    private peers = new Map<string, MatchPeer>();
    private self: MatchSeat | null = null;
    private room: MatchRoom | null = null;
    private scope = "";
    private route: MatchRoute = "relay";
    private watchers = false;
    private timer?: ReturnType<typeof setInterval>;
    private pending = new Map<number, Pending>();
    private seen = new Map<string, Set<number>>();
    private ping = 0;
    private leg: RoomLeg = { rtt: 0, last: 0, at: 0 };
    private signal: string;
    private relay: string;
    private relayQueue: (Packet & { sessions?: string[] })[] = [];
    private relayTimer?: ReturnType<typeof setTimeout>;
    private relayTokens = 15;
    private relayAt = 0;

    constructor(
        private party: boolean,
        private config: IceConfig,
        private deliver: (from: string, data: unknown[]) => void,
        private lost: () => void,
        private telemetry?: TransportMonitor
    ) {
        this.signal = party ? "game-match-rtc" : "game-table-rtc";
        this.relay = party ? "game-match" : "game-table-data";
    }

    /** `other` hears what the room answers to anyone else on this page. */
    attach(room: MatchRoom, other?: (message: any) => void) {
        this.close();
        this.room = room;
        room.onMessage(this.signal, async (message) => {
            if (this.room !== room) return;
            if (message?.pong < 0) return other?.(message);
            if (!this.self) return;
            if (message?.pong === this.ping && this.ping) {
                const at = performance.now(),
                    last = at - this.ping,
                    { rtt } = this.leg;
                this.leg = { rtt: rtt ? (rtt * 3 + last) / 4 : last, last, at };
                this.telemetry?.roomProbe(last);
                this.ping = 0;
                return;
            }
            if (
                typeof message?.claim !== "string" ||
                message.claim.length > 16384
            )
                return;
            let from: string;
            try {
                from = JSON.parse(message.claim).seat;
            } catch {
                return;
            }
            const peer = this.peers.get(from);
            if (!peer) return;
            const verified = await verifySignal(
                message,
                room.id,
                this.scope,
                this.self,
                peer.seat
            );
            if (verified && this.peers.get(from) === peer)
                await peer.accept(verified);
        });
    }

    /** `route` is the room's: links are never more open than it says. */
    roster(scope: string, id: string, members: Seat[], route: MatchRoute) {
        const active = members.filter((m) => m.state === "here" && m.session);
        const players = active.filter((m) => m.seat !== "spectator");
        const self = players.find((m) => m.id === id);
        if (
            !self ||
            !this.room ||
            self.session !== this.room.sessionId ||
            players.length > 8
        )
            return this.clear();
        if (
            scope !== this.scope ||
            route !== this.route ||
            self.session !== this.self?.session
        )
            this.clear();
        this.scope = scope;
        this.route = route;
        this.self = self;
        this.watchers = active.length > players.length;
        for (const [key, peer] of this.peers) {
            if (
                !players.some(
                    (m) => m.id === key && m.session === peer.seat.session
                )
            ) {
                this.peers.delete(key);
                this.seen.delete(key);
                peer.reset(false);
            }
        }
        for (const seat of players) {
            if (seat.id === id || this.peers.has(seat.id)) continue;
            const peer = new MatchPeer(seat, self.session < seat.session, {
                config: () => this.config(route),
                telemetry: this.telemetry,
                signal: (msg) =>
                    this.control({ ...msg, to: seat.session, scope }),
                receive: (data) => this.receive(seat.id, data, true),
                failed: () => this.retry(seat.id),
                ack: (n) => {
                    const pending = this.pending.get(n);
                    if (
                        pending?.missing.delete(seat.id) &&
                        !pending.missing.size
                    )
                        this.pending.delete(n);
                },
            });
            this.peers.set(seat.id, peer);
        }
        if (this.peers.size && !this.timer) {
            this.timer = setInterval(() => this.tick(), 200);
            this.tick();
        }
    }

    private control(message: object) {
        try {
            this.room?.send(this.signal, message);
        } catch {
            /* relay until connected */
        }
    }
    private nextPing = 0;
    private pinged = 0;
    private tick() {
        const now = performance.now();
        if (this.room && this.peers.size && now >= this.nextPing) {
            this.ping = Math.ceil(now);
            this.nextPing = now + 10000;
            this.pinged = now;
            this.control({ kind: "ping", id: this.ping });
        }
        let ask = false;
        for (const peer of this.peers.values())
            if (peer.tick(now, this.leg)) ask = true;
        if (ask) this.nextPing = Math.min(this.nextPing, this.pinged + 1000);
        if (!this.room && !this.canContinue()) return this.lost();
        for (const pending of this.pending.values()) {
            // States sent after it wait for it at the other end (match.ts in
            // the runtime), so do not leave a lost one to WebRTC for long.
            const slowest = Math.max(
                ...[...pending.missing.keys()].map(
                    (id) => this.peers.get(id)?.stats().rtt ?? 0
                )
            );
            if (now - pending.at >= Math.min(1000, 300 + 2 * slowest)) {
                this.retry();
                break;
            }
        }
    }

    // A broadcast follows one route. Sending N individual fallback messages
    // would exhaust the shared 32 pps relay allowance and omit spectators.
    send(packet: Packet) {
        if (!this.self) {
            this.telemetry?.fallback("noPeer");
            return false;
        }
        if (!validPacket(packet.data)) {
            this.telemetry?.fallback("encoding");
            return false;
        }
        const event = packet.data[1] === 1;
        // Table events keep the room's order. A `sure` state is the last of
        // its kind for now: nothing would replace a lost one.
        if (event ? !this.party && this.room : packet.sure && this.room) {
            this.telemetry?.fallback("reliableOrder");
            return false;
        }
        const targets = packet.to
            ? [this.peers.get(packet.to)]
            : [...this.peers.values()];
        const fallback = (reason: FallbackReason) => {
            this.telemetry?.fallback(reason);
            if (event && this.room) {
                this.retry();
                for (const p of targets)
                    p?.waitForRelay(packet.data[0] as number);
            }
            return false;
        };
        if (
            (!packet.to && this.watchers) ||
            !targets.length ||
            !targets.every(
                (p) => p?.ready(!this.room) && (!event || p.eventReady())
            ) ||
            // Keep one event in flight per peer while online. Bound retries
            // before a path change can consume the whole server burst.
            (event &&
                (this.room
                    ? [...this.pending.values()].some((item) =>
                          targets.some((peer) => item.missing.has(peer.seat.id))
                      )
                    : this.pending.size >= 16))
        )
            return fallback(
                !packet.to && this.watchers
                    ? "spectator"
                    : !targets.length
                    ? "noPeer"
                    : !targets.every((p) => p?.ready(!this.room))
                    ? "notReady"
                    : "reliableOrder"
            );
        const bytes = encodePacket(packet.data);
        if (!bytes) return fallback("encoding");
        for (const peer of targets)
            if (!peer.send(bytes, event)) return fallback("sendFailed");
        // The SDK drops the later copy by sender and state sequence.
        // Events, final states, tables and broadcasts keep their ordering.
        if (
            this.room &&
            this.party &&
            this.route === "direct" &&
            packet.to &&
            !event &&
            !packet.sure &&
            !this.watchers &&
            !this.relayQueue.length &&
            this.relayTokens + (performance.now() - this.relayAt) * 0.031 >= 2
        ) {
            const peer = targets[0];
            const copy = { ...packet, sessions: [peer.seat.session] };
            if (peer.race(bytes.byteLength, this.leg, copy))
                this.relayParty(copy);
        }
        if (event)
            this.pending.set(packet.data[0], {
                packet,
                missing: new Map(
                    targets.map((p) => [p.seat.id, p.seat.session])
                ),
                at: performance.now(),
            });
        return true;
    }

    // Deduplicate events replayed through the room after an abrupt ICE loss.
    // State sequencing remains the SDK's responsibility.
    receive(from: string, data: unknown[], direct = false) {
        if (this.peers.has(from) && validPacket(data) && data[1] === 1) {
            if (!direct && this.party) this.peers.get(from).relayed(data[0]);
            const seen = this.seen.get(from) ?? new Set<number>();
            if (seen.has(data[0])) return;
            seen.add(data[0]);
            if (seen.size > 128) seen.delete(seen.values().next().value);
            this.seen.set(from, seen);
        }
        this.deliver(from, data);
    }

    private retry(id?: string) {
        if (!this.room) return;
        for (const [n, item] of this.pending) {
            if (id && !item.missing.has(id)) continue;
            this.pending.delete(n);
            // Bind replays to the original sessions even when a join or
            // replacement has already reached the room but not this tab.
            const sessions: string[] = [];
            for (const [target, session] of item.missing) {
                const peer = this.peers.get(target);
                if (peer?.seat.session !== session) continue;
                peer.waitForRelay(n);
                sessions.push(session);
            }
            if (!sessions.length) continue;
            this.relayParty({ ...item.packet, sessions });
        }
    }

    // Retries and new messages share the room's 32/s, 16 burst limit.
    // Leave one token of margin for compression of arrival times on the
    // network. Keep FIFO order across a path change, including retries.
    relayParty(packet: Packet & { sessions?: string[] }) {
        if (!this.room || !this.party || this.relayQueue.length >= 16)
            return false;
        this.relayQueue.push(packet);
        if (!this.relayTimer) this.drain();
        return true;
    }
    private drain() {
        this.relayTimer = undefined;
        const now = performance.now();
        this.relayTokens = Math.min(
            15,
            this.relayTokens + (now - this.relayAt) * 0.031
        );
        this.relayAt = now;
        while (this.room && this.relayQueue.length) {
            if (this.relayTokens < 1) {
                this.relayTimer = setTimeout(
                    () => this.drain(),
                    Math.ceil((1 - this.relayTokens) / 0.031)
                );
                return;
            }
            this.relayTokens--;
            const packet = this.relayQueue.shift();
            try {
                this.room.send(this.relay, packet);
                this.telemetry?.room("match", "Sent", packet);
            } catch {
                /* the socket closed during handoff */
            }
        }
    }

    canContinue() {
        return (
            this.peers.size > 0 &&
            !this.watchers &&
            !this.relayQueue.length &&
            [...this.peers.values()].every(
                (p) => p.ready(true) && p.eventReady()
            )
        );
    }
    offline() {
        this.room = null;
    }
    stats() {
        return [...this.peers.values()].map((peer) => peer.stats());
    }
    clear() {
        clearInterval(this.timer);
        this.timer = undefined;
        this.self = null;
        this.pending.clear();
        this.seen.clear();
        this.nextPing = this.pinged = this.ping = 0;
        this.leg = { rtt: 0, last: 0, at: 0 };
        for (const peer of this.peers.values()) peer.reset(false);
        this.peers.clear();
    }
    close() {
        clearTimeout(this.relayTimer);
        this.relayTimer = undefined;
        this.relayQueue.length = 0;
        this.relayTokens = 15;
        this.relayAt = 0;
        this.room = null;
        this.clear();
    }
}
