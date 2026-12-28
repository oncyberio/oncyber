import type { TransportMonitor } from "../health/transportHealth";
import { decodePacket } from "./matchWire";
import type { MatchSeat, Signal } from "./matchSignal";

/** This page's own way to the room and back, and when it was last asked. */
export type RoomLeg = { rtt: number; last: number; at: number };

type Options = {
    signal: (message: Signal) => void;
    receive: (data: unknown[]) => void;
    config: () => Promise<RTCConfiguration | null>;
    failed: () => void;
    ack: (n: number) => void;
    telemetry?: TransportMonitor;
};

// Both ends create negotiated streams with the same ids. No remote-created
// channel is ever trusted. Only the smaller session makes offers.
export class MatchPeer {
    private pc?: RTCPeerConnection;
    private state?: RTCDataChannel;
    private events?: RTCDataChannel;
    private nonce = "";
    private stage = "idle";
    private started = 0;
    private retryAt = 0;
    private retries = 0;
    private last = performance.now();
    private tokens = 20;
    private controls = 12;
    private probe = 0;
    private asked: number[] = []; // the last few, for an answer that comes late
    private echo = 0;
    private misses = 0;
    private rtt = 0;
    private jitter = 0;
    private slow = false;
    private suspect = 0; // first probe of a sustained slowdown
    private recovering = 0;
    private compared = 0;
    private far = 0; // their way to the room and back, as they tell it
    private told = 0;
    private ticked = 0;
    private held = 0; // probes in a row this page was too busy to hear
    private samplesMs: number[] = [];
    private samples = 0;
    private lastRelay = 0;
    private waitFor = 0;
    private readonly encoder = new TextEncoder();
    private balance = 0;
    private lastCopy = -Infinity;
    private tried = false;
    private toldAt = 0;

    // Race at most one small, directed input per second when a working
    // path has just missed a probe or developed sustained jitter. Pay in
    // bytes already sent directly. Never borrow against future traffic.
    race(size: number, room: RoomLeg, packet: object) {
        this.balance = Math.min(384 * 20, this.balance + size);
        const now = performance.now();
        if (
            this.balance < 20 ||
            now - this.lastCopy < 1000 ||
            (!this.misses && this.jitter < 45) ||
            !room.at ||
            now - room.at > 12000 ||
            Math.max(room.rtt, room.last) > 250 ||
            size > 384
        )
            return false;
        const cost = 20 * this.encoder.encode(JSON.stringify(packet)).length;
        if (cost > this.balance) return false;
        this.balance -= cost;
        this.lastCopy = now;
        return true;
    }

    // An event sent during setup must arrive before a later direct event.
    // Repeat the receipt on open if the event beat the data channel.
    relayed(n: number) {
        this.lastRelay = n;
        if (this.events?.readyState === "open") {
            try {
                this.events.send("b" + n);
            } catch {
                this.reset();
            }
        }
    }
    waitForRelay(n: number) {
        this.waitFor = n;
    }
    eventReady() {
        return !this.waitFor;
    }

    constructor(
        readonly seat: MatchSeat,
        private caller: boolean,
        private options: Options
    ) {}

    private tell(kind: Signal["kind"], sdp = "") {
        this.options.signal({ kind, nonce: this.nonce, sdp });
    }

    /** True when it wants to know how long the room takes right now. */
    tick(now: number, room: RoomLeg) {
        const late = this.ticked ? now - this.ticked - 200 : 0;
        if (this.ticked && this.options.telemetry) {
            this.options.telemetry.buffered(
                Math.max(
                    this.events?.bufferedAmount || 0,
                    this.state?.bufferedAmount || 0
                )
            );
            this.options.telemetry.peerTime(
                this.ready()
                    ? "ready"
                    : this.slow
                    ? "slow"
                    : this.open() &&
                      (this.events.bufferedAmount >= 16384 ||
                          this.state.bufferedAmount >= 8192)
                    ? "buffered"
                    : "unavailable",
                now - this.ticked
            );
        }
        this.ticked = now;
        if (this.stage === "idle" && this.caller && now >= this.retryAt) {
            this.nonce = Array.from(
                crypto.getRandomValues(new Uint8Array(12)),
                (b) => b.toString(16).padStart(2, "0")
            ).join("");
            this.stage = "hello";
            this.started = now;
            this.tell("hello");
        }
        if (
            this.pc &&
            (["failed", "closed"].includes(this.pc.connectionState) ||
                this.events?.readyState === "closed" ||
                this.state?.readyState === "closed")
        )
            return void this.reset();
        if (!this.open()) {
            if (this.stage !== "idle" && now - this.started > 12000)
                this.reset();
            return;
        }
        // Sample twice per second once stable. Give backgrounded tabs
        // enough time to answer before rebuilding a live connection.
        if (this.probe && now - this.probe < 450) return;
        const lost = this.probe > this.echo;
        // Not the network's doing when this page itself stood still.
        if (lost) {
            // This page stood still (a game loads, say): the answer may be
            // waiting behind this very tick. Ask again. Three times at most,
            // so a page that is always busy still notices a dead link.
            if (late > 250 && this.held < 3) this.held++;
            else {
                this.misses++;
                this.options.telemetry?.miss();
            }
        }
        if (this.misses >= 10) return void this.reset();
        // Hysteresis avoids flapping. By way of the room it is this page's
        // round trip to it and theirs. Assume theirs is alike until told.
        let ask = false;
        if (
            this.samplesMs.length >= 5 &&
            room.rtt &&
            this.compared !== this.samples
        ) {
            this.compared = this.samples;
            // One stalled browser task skews the mean for several seconds.
            // Switch only on sustained degradation across recent probes.
            const sorted = [...this.samplesMs].sort((a, b) => a - b);
            const cost =
                sorted[2] + Math.min(this.jitter, sorted[3] - sorted[1]);
            const relay = (rtt: number) => rtt + (this.far || rtt);
            // Don't reorder a stream of snapshots for a short jitter burst.
            // Count distinct echoes, never time spent in a suspended tab.
            // Loss, a backlog and a closed channel still bypass this choice.
            if (this.slow) {
                this.recovering =
                    cost < relay(room.rtt) + 8 ? this.recovering + 1 : 0;
                if (this.recovering >= 3) {
                    this.slow = false;
                    this.recovering = 0;
                }
            } else if (cost <= relay(room.rtt) * 1.25 + 15) this.suspect = 0;
            else {
                this.suspect ||= this.samples;
                const count = this.samples - this.suspect + 1;
                // Refresh the alternative once the slowdown looks real.
                if (count === 3) ask = true;
                if (count >= 6) {
                    if (now - room.at > 2500) ask = true;
                    else {
                        const both = Math.max(room.rtt, room.last);
                        this.slow = cost > relay(both) * 1.25 + 15;
                        this.suspect = 0;
                    }
                }
            }
        }
        if (this.state.bufferedAmount < 8192) {
            this.probe = now;
            this.asked = [...this.asked.slice(-4), now];
            try {
                this.state.send("p" + now);
                if (
                    room.rtt &&
                    (Math.abs(room.rtt - this.told) > 5 ||
                        now - this.toldAt >= 10000)
                ) {
                    this.toldAt = now;
                    this.told = room.rtt;
                    this.state.send("m" + Math.ceil(room.rtt));
                }
            } catch {
                this.reset();
            }
        }
        return ask;
    }

    async accept(signal: Signal) {
        const { kind: action, nonce, sdp } = signal;
        if (!this.caller && action === "hello" && this.nonce !== nonce) {
            if (
                this.stage !== "idle" &&
                performance.now() - this.started < 3000
            )
                return;
            this.reset();
            this.stage = "ready";
            this.started = performance.now();
            this.nonce = nonce;
            this.tell("ready");
            return;
        }
        if (nonce !== this.nonce) return;
        if (action === "close") return this.reset(false);
        try {
            if (this.caller && action === "answer" && this.stage === "offer") {
                this.stage = "connecting";
                await this.pc.setRemoteDescription({ type: action, sdp });
                return;
            }
            if (
                !(this.caller
                    ? action === "ready" && this.stage === "hello"
                    : action === "offer" && this.stage === "ready")
            )
                return;
            this.stage = "starting";
            const config = await this.options.config();
            if (this.nonce !== nonce) return;
            if (!config) return this.reset();
            const pc = (this.pc = new RTCPeerConnection(config));
            this.options.telemetry?.attach(pc, "match");
            pc.onconnectionstatechange = () => {
                if (
                    this.pc === pc &&
                    ["closed", "failed"].includes(pc.connectionState)
                )
                    this.reset();
            };
            this.state = this.channel(pc, false);
            this.events = this.channel(pc, true);
            if (!this.caller)
                await pc.setRemoteDescription({ type: "offer", sdp });
            if (pc !== this.pc) return;
            await pc.setLocalDescription(
                this.caller ? await pc.createOffer() : await pc.createAnswer()
            );
            // One bounded SDP per side, including candidates gathered so far.
            // Never pass credentials or candidates to an experience.
            // A weak uplink can miss the entire 1.8 s gathering window.
            // Keep the fast first try, but give the next attempt longer to
            // collect permitted candidates. Still only one offer and answer.
            const gatherMs = this.tried ? 3600 : 1800;
            this.tried = true;
            if (pc.iceGatheringState !== "complete")
                await new Promise<void>((resolve) => {
                    const done = () => {
                        clearTimeout(timer);
                        pc.onicegatheringstatechange = null;
                        resolve();
                    };
                    const timer = setTimeout(done, gatherMs);
                    pc.onicegatheringstatechange = () => {
                        if (pc.iceGatheringState === "complete") done();
                    };
                });
            if (pc !== this.pc) return;
            this.stage = this.caller ? "offer" : "connecting";
            this.tell(
                this.caller ? "offer" : "answer",
                pc.localDescription.sdp
            );
        } catch {
            if (nonce === this.nonce) this.reset();
        }
    }

    private channel(pc: RTCPeerConnection, reliable: boolean) {
        const channel = pc.createDataChannel(reliable ? "events" : "state", {
            negotiated: true,
            ordered: reliable,
            ...(reliable ? { id: 1 } : { id: 0, maxRetransmits: 0 }),
        });
        channel.binaryType = "arraybuffer";
        if (reliable)
            channel.onopen = () => {
                if (this.pc === pc && this.lastRelay)
                    this.relayed(this.lastRelay);
            };
        channel.onclose = channel.onerror = () => {
            if (this.pc === pc) this.reset();
        };
        channel.onmessage = ({ data }) => {
            if (this.pc !== pc) return;
            const now = performance.now();
            const dt = (now - this.last) / 1000;
            this.last = now;
            this.tokens = Math.min(20, this.tokens + dt * 32);
            this.controls = Math.min(24, this.controls + dt * 36);
            if (typeof data === "string") {
                if (data.length > 24 || this.controls < 1) return;
                this.controls--;
                const n = Number(data.slice(1));
                if (!Number.isFinite(n) || n <= 0) return;
                if (reliable && data[0] === "b" && n === this.waitFor)
                    this.waitFor = 0;
                if (reliable && data[0] === "a") return this.options.ack(n);
                if (reliable) return;
                if (data[0] === "m") this.far = Math.min(n, 5000);
                else if (data[0] === "p" && channel.bufferedAmount < 8192) {
                    try {
                        channel.send("r" + n);
                    } catch {
                        this.reset();
                    }
                } else if (
                    data[0] === "r" &&
                    n > this.echo &&
                    this.asked.includes(n)
                ) {
                    this.tried = false;
                    this.echo = n;
                    this.misses = this.retries = this.held = 0;
                    const latency = now - n;
                    this.samplesMs.push(latency);
                    if (this.samplesMs.length > 5) this.samplesMs.shift();
                    if (!this.samples++) this.rtt = latency;
                    this.jitter +=
                        (Math.abs(latency - this.rtt) - this.jitter) / 4;
                    this.rtt += (latency - this.rtt) / 4;
                    this.options.telemetry?.peerProbe(latency, this.jitter);
                }
                return;
            }
            if (this.tokens < 1) return;
            this.tokens--;
            const packet = decodePacket(data);
            if (!packet || packet[1] !== Number(reliable)) return;
            this.options.receive(packet);
            if (reliable) {
                try {
                    channel.send("a" + packet[0]);
                } catch {
                    this.reset();
                }
            }
        };
        return channel;
    }

    private open() {
        return (
            this.state?.readyState === "open" &&
            this.events?.readyState === "open"
        );
    }
    ready(offline = false) {
        return (
            this.open() &&
            this.pc.connectionState === "connected" &&
            this.misses < 2 &&
            (offline || (!this.slow && this.samples > 0)) &&
            this.events.bufferedAmount < 16384 &&
            this.state.bufferedAmount < 8192
        );
    }
    send(bytes: ArrayBuffer, event: boolean) {
        try {
            (event ? this.events : this.state).send(bytes);
            this.options.telemetry?.dataChannelSent(bytes.byteLength);
            return true;
        } catch {
            this.reset();
            return false;
        }
    }
    stats() {
        return {
            connected: this.open(),
            direct: this.ready(),
            rtt: this.rtt,
            jitter: this.jitter,
            misses: this.misses,
        };
    }
    reset(notify = true) {
        const pc = this.pc;
        if (notify && pc && this.nonce) this.tell("close");
        this.pc = this.state = this.events = undefined;
        this.stage = "idle";
        this.nonce = "";
        this.misses =
            this.echo =
            this.probe =
            this.samples =
            this.jitter =
            this.rtt =
            this.suspect =
            this.compared =
            this.recovering =
            this.far =
            this.told =
            this.held =
                0;
        this.slow = false;
        this.samplesMs.length = this.asked.length = 0;
        this.toldAt = this.balance = 0;
        this.retryAt =
            performance.now() +
            Math.min(30000, 1000 * 2 ** Math.min(this.retries++, 5));
        if (pc) {
            this.options.telemetry?.detach(pc);
            if (notify) this.options.telemetry?.peerReset();
        }
        pc?.close();
        if (pc) this.options.failed();
    }
}
