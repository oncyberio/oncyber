import { TokenBucket } from "../rooms/crowd/core";
import type { ActorPose } from "./shared";

const LIMIT = 7;
const STRIDE = 3 + LIMIT;
const LEASE = 4000;
const ENTER = 24;
const EXIT = 28;

const actorId = (id: unknown) => (typeof id === "string" && /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 0x7fffffff ? Number(id) : 0);

const validIds = (ids: unknown): ids is string[] => Array.isArray(ids) && ids.length <= LIMIT && ids.every(actorId) && new Set(ids).size === ids.length;

const same = (a: number[], b: number[]) => a.length === b.length && a.every((id, i) => b[i] === id);

/**
 * One writer per slot, independent of voice. A row holds a generation, the
 * actor ID, the lease deadline and up to seven choices. Negative IDs mark
 * a healthy link. Never let a previous occupant authorize a new actor.
 */
export class MeshRows {
    private readonly words: Int32Array;
    static allocate(capacity: number) {
        return new SharedArrayBuffer(capacity * STRIDE * Int32Array.BYTES_PER_ELEMENT);
    }
    constructor(buffer: SharedArrayBuffer) {
        this.words = new Int32Array(buffer);
    }

    write(slot: number, id: number, until: number, picks: number[], healthy: number[]) {
        const row = slot * STRIDE;
        Atomics.add(this.words, row, 1);
        Atomics.store(this.words, row + 1, id);
        Atomics.store(this.words, row + 2, until);
        for (let i = 0; i < LIMIT; i++) {
            const peer = picks[i] || 0;
            Atomics.store(this.words, row + 3 + i, healthy.includes(peer) ? -peer : peer);
        }
        Atomics.add(this.words, row, 1);
    }

    // Also safe after a crashed writer left an odd generation.
    clear(slot: number) {
        const row = slot * STRIDE;
        const stamp = Atomics.load(this.words, row);
        Atomics.store(this.words, row, stamp | 1);
        this.words.fill(0, row + 1, row + STRIDE);
        Atomics.store(this.words, row, (stamp | 1) + 1);
    }

    /** -1 absent, 0 consenting, 1 picked, 2 picked and healthy. */
    vote(p: ActorPose, viewer: number, now: number) {
        const row = p.slot * STRIDE;
        const stamp = Atomics.load(this.words, row);
        if (stamp & 1 || Atomics.load(this.words, row + 1) !== p.id) return -1;
        // Signed subtraction is safe across the 32-bit clock wrap. A worker
        // can renew while another is still processing the previous tick.
        const remaining = (Atomics.load(this.words, row + 2) - now) | 0;
        if (remaining <= 0 || remaining > LEASE + 1000) return -1;
        if (!viewer) return 0;
        let vote = 0;
        for (let i = 0; i < LIMIT; i++) {
            const peer = Atomics.load(this.words, row + 3 + i);
            if (!peer) break;
            if (Math.abs(peer) === viewer) {
                vote = peer < 0 ? 2 : 1;
                break;
            }
        }
        return stamp === Atomics.load(this.words, row) ? vote : -1;
    }
}

interface Viewer {
    id: number;
    slot: number;
    pose: ActorPose;
    visible: number[];
    roster: Map<number, number>;
    pins: number[];
    groupPins?: number[];
}

export function readMeshSignal(from: number, data: any) {
    const to = actorId(data?.to);
    const type = from < to ? "offer" : "answer";
    const sdp = data?.description?.sdp;
    // A single data-only negotiation. Never forward client-supplied identity,
    // extra fields, voice descriptions or trickle messages on this channel.
    if (!to || to === from || data?.description?.type !== type || typeof sdp !== "string" || sdp.length > 7168 || Buffer.byteLength(sdp) > 7168 || !/^v=0\r?\n/.test(sdp) || /[^\t\r\n -~]/.test(sdp) || !/^m=application \d{1,5} UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp) || sdp.match(/^m=/gm)?.length !== 1) return null;
    return { to, description: { type, sdp } };
}

export class MeshParticipant {
    private limit = 0;
    private until = 0;
    private picks: number[] = [];
    private peers: number[] = [];
    private healthy: number[] = [];
    private avoid: number[] = [];
    private readonly renewals = new TokenBucket(1, 2, Date.now());
    private readonly signals = new TokenBucket(3, LIMIT, Date.now());
    private readonly lastSignal = new Map<number, number>();

    constructor(private readonly rows: MeshRows, private readonly viewer: Viewer, private readonly actors: Map<number, ActorPose>) {}

    get active() {
        return this.limit > 0;
    }

    expired(now: number) {
        return this.active && now >= this.until;
    }

    leave() {
        if (!this.active) return false;
        this.rows.clear(this.viewer.slot);
        this.limit = this.until = 0;
        const notify = !!this.peers.length;
        this.picks = this.peers = this.healthy = this.avoid = [];
        this.lastSignal.clear();
        return notify;
    }

    renew(data: any, now: number) {
        const limit = data?.limit;
        if (!Number.isInteger(limit) || limit < 1 || limit > LIMIT || !validIds(data.healthy) || !validIds(data.avoid) || !this.renewals.take(now)) return false;
        this.limit = limit;
        this.until = now + LEASE;
        this.healthy = data.healthy.map(Number).filter((id: number) => this.peers.includes(id));
        this.avoid = data.avoid.map(Number);
        this.select(now, true);
        return true;
    }

    /** Reuse the bounded AOI. No global search, even in a single-cell crowd. */
    select(now: number, publish = false) {
        const c = this.viewer;
        const picks: number[] = [],
            scores: number[] = [];
        const crowded = c.visible.length > LIMIT;
        // At rest switch to a closer peer after 2 m. While running in
        // crowds retain a link for up to three seconds' worth of travel.
        const retention = crowded ? 2 + Math.min(12, 3 * Math.hypot(c.pose.vx, c.pose.vz)) : 2;
        for (const id of c.visible) {
            const p = this.actors.get(id);
            if (!p || !c.roster.has(id) || this.avoid.includes(id)) continue;
            const retained = this.peers.includes(id);
            const d2 = (p.x - c.pose.x) ** 2 + (p.z - c.pose.z) ** 2;
            if (d2 > (retained ? EXIT * EXIT : ENTER * ENTER) || this.rows.vote(p, 0, now) < 0) continue;
            const pin = c.groupPins?.includes(id) || c.pins.includes(id);
            // A runner passing in the opposite direction can leave the near
            // band before a WebRTC handshake completes. In a crowd prefer
            // visitors moving together. Only authoritative velocities count.
            const crowd = crowded && !pin;
            const relativeSpeed = crowd ? Math.sqrt((p.vx - c.pose.vx) ** 2 + (p.vz - c.pose.vz) ** 2) : 0;
            const bonus = retained ? (crowd ? retention : 2) : 0;
            const score = Math.sqrt(d2) + relativeSpeed * 2 - bonus - (pin ? 100 : 0);
            // Prefer nearby IDs only on exact ties so coincident visitors
            // don't all nominate the same seven people.
            let i = 0;
            while (i < scores.length && (scores[i] < score || (scores[i] === score && Math.abs(picks[i] - c.id) <= Math.abs(id - c.id)))) i++;
            if (i >= this.limit) continue;
            for (let j = Math.min(this.limit - 1, scores.length); j > i; j--) {
                picks[j] = picks[j - 1];
                scores[j] = scores[j - 1];
            }
            picks[i] = id;
            scores[i] = score;
        }
        picks.sort((a, b) => a - b);
        if (!publish && same(this.picks, picks)) return;
        this.picks = picks;
        this.rows.write(c.slot, c.id, this.until, picks, this.healthy);
    }

    private eligible(id: number, now: number) {
        const p = this.actors.get(id);
        const c = this.viewer;
        if (!p || now >= this.until || !this.picks.includes(id) || !c.roster.has(id) || (p.x - c.pose.x) ** 2 + (p.z - c.pose.z) ** 2 > EXIT * EXIT) return 0;
        return this.rows.vote(p, c.id, now);
    }

    changed(now: number) {
        const peers = this.picks.filter((id) => this.eligible(id, now) > 0);
        if (same(this.peers, peers)) return;
        this.peers = peers;
        const healthy = this.healthy.filter((id) => peers.includes(id));
        if (healthy.length !== this.healthy.length) {
            this.healthy = healthy;
            this.rows.write(this.viewer.slot, this.viewer.id, this.until, this.picks, healthy);
        }
        for (const id of this.lastSignal.keys()) if (!peers.includes(id)) this.lastSignal.delete(id);
        return { peers: peers.map(String) };
    }

    canSignal(id: number, now: number) {
        if (!this.peers.includes(id) || this.eligible(id, now) < 1 || now - (this.lastSignal.get(id) ?? -Infinity) < 1000 || !this.signals.take(now)) return false;
        this.lastSignal.set(id, now);
        return true;
    }

    hasPeer(id: number) {
        return this.peers.includes(id);
    }

    offload(id: number, now: number) {
        return this.healthy.includes(id) && this.eligible(id, now) === 2;
    }
}
