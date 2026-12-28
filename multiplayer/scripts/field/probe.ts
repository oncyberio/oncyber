// Both peers install this before SDP negotiation. The caller owns the PC.
// Only application bytes are counted here. Transport overhead belongs in
// getStats(), and control messages never carry signaling or device details.
import { decodePacket, encodePacket } from "../../../frontend/features/games/room/matchWire";
import { codecFixtures } from "../direct-codec";

const HZ = 28;
const SLOTS = 15 * HZ;
const EVENT_INTERVAL = HZ / 2;
const STRIDE = 512; // Disjoint sequence ranges keep stale echoes out of reruns.
const fixture = Array.from({ length: 32 }, (_, i) => codecFixtures(1500 + i));
const meta = [
    "m",
    "versus",
    [
        "round-23",
        5,
        [
            ["summer", "rose", "sun", "sky"],
            ["ember", "ash", "moon", "star"],
        ],
        "rooftop",
        60,
        [0.5, 0.5],
        true,
    ],
];

const kinds = ["input", "snapshot", "events"] as const;
type Kind = (typeof kinds)[number];
type Status = "complete" | "stopped" | "timeout" | "error";

function kindFor(event: boolean, n: number): Kind {
    return event ? "events" : n % 2 ? "input" : "snapshot";
}
function payload(kind: Kind, n: number) {
    return kind === "events" ? meta : fixture[n % fixture.length][kind][2];
}

function stats() {
    return {
        sent: 0,
        sentBytes: 0,
        received: 0,
        receivedBytes: 0,
        echoBytes: 0,
        dropped: 0, // Local send slots missed due to a stall or a full queue.
        echoDropped: 0,
        rtt: [] as number[],
        queue: [] as number[],
    };
}
function distribution(values: number[]) {
    values.sort((a, b) => a - b);
    const q = (p: number) => (values.length ? +values[Math.ceil(p * values.length) - 1].toFixed(2) : null);
    return { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
}
function summary(values: ReturnType<typeof stats>, delivered: number | null) {
    const { rtt, queue, ...totals } = values;
    const loss = (n: number | null) => (n === null || !totals.sent ? null : +((100 * (totals.sent - n)) / totals.sent).toFixed(2));
    return {
        ...totals,
        delivered,
        echoed: rtt.length,
        lossPct: loss(delivered),
        echoLossPct: delivered === null ? null : loss(rtt.length),
        rttMs: distribution(rtt),
        queueBytes: distribution(queue),
    };
}

function trial(id: number) {
    return {
        id,
        requested: performance.now(),
        started: false,
        origin: 0,
        finished: false,
        peerFinished: false,
        reported: false,
        counts: null as number[] | null,
        slot: 0,
        pending: [new Map<number, number>(), new Map<number, number>()],
        seen: [new Set<number>(), new Set<number>()],
        input: stats(),
        snapshot: stats(),
        state: stats(),
        events: stats(),
    };
}
type Trial = ReturnType<typeof trial>;

export function createProbe(pc: RTCPeerConnection, onReport: (data: unknown) => void, canStart: () => boolean = () => true, onStart: () => void = () => {}) {
    // Keep negotiated ids, ordering, retries and queue limits in sync with
    // frontend/features/games/room/matchPeer.ts.
    const state = pc.createDataChannel("state", {
        negotiated: true,
        ordered: false,
        id: 0,
        maxRetransmits: 0,
    });
    const events = pc.createDataChannel("events", {
        negotiated: true,
        ordered: true,
        id: 1,
    });
    let active: Trial | undefined;
    let deadline: ReturnType<typeof setTimeout>;
    let timer: ReturnType<typeof setTimeout>;

    function ready() {
        return !active && state.readyState === "open" && events.readyState === "open";
    }
    function finish(status: Status) {
        const run = active;
        if (!run) return;
        active = undefined;
        clearTimeout(deadline);
        clearTimeout(timer);
        const counts = status === "complete" ? run.counts : null;
        onReport({
            status,
            elapsedMs: Math.round(performance.now() - run.requested),
            state: summary(run.state, counts ? counts[0] + counts[1] : null),
            input: summary(run.input, counts?.[0] ?? null),
            snapshot: summary(run.snapshot, counts?.[1] ?? null),
            events: summary(run.events, counts?.[2] ?? null),
        });
    }
    function send(ch: RTCDataChannel, data: string | ArrayBuffer) {
        try {
            if (typeof data === "string") ch.send(data);
            else ch.send(data);
            return true;
        } catch {
            finish("error");
            return false;
        }
    }
    function stop() {
        if (active && send(events, "stop:" + active.id)) finish("stopped");
    }
    function prepare(id: number) {
        clearTimeout(deadline);
        deadline = setTimeout(() => finish("timeout"), 19000);
        active = trial(id);
        onStart();
        return active;
    }
    function start() {
        if (!ready() || !canStart()) return;
        const id = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 4000000);
        prepare(id);
        send(events, "start:" + id);
    }

    function measure(run: Trial, event: boolean, n: number) {
        const kind = kindFor(event, n);
        const ch = event ? events : state;
        const targets = event ? [run.events] : [run.state, run[kind]];
        const queued = ch.bufferedAmount;
        for (const t of targets) t.queue.push(queued);
        if (queued >= (event ? 16384 : 8192)) {
            for (const t of targets) t.dropped++;
            return;
        }
        const seq = run.id * STRIDE + n;
        const bytes = encodePacket([seq, +event, payload(kind, n)]);
        if (!bytes) return finish("error");
        run.pending[+event].set(seq, performance.now());
        if (!send(ch, bytes)) return;
        for (const t of targets) {
            t.sent++;
            t.sentBytes += bytes.byteLength;
        }
    }

    function checkCounts(run: Trial) {
        const counts = run.counts;
        if (!counts || !run.reported) return;
        // A state ACK can arrive after reliable counts. Only compare the
        // final totals once both receive windows have closed.
        const invalid = kinds.some((k, i) => counts[i] > run[k].sent || counts[i] < run[k].rtt.length);
        finish(invalid ? "error" : "complete");
    }

    // Wait for both last sends, then give unordered packets and ACKs one
    // second to arrive. Exchange counts reliably to separate forward loss
    // from missing echoes. Never infer one-way times from independent clocks.
    function drain(run: Trial) {
        if (!run.finished || !run.peerFinished) return;
        timer = setTimeout(() => {
            const counts = kinds.map((k) => run[k].received);
            run.reported = true;
            if (send(events, ["counts", run.id, ...counts].join(":"))) checkCounts(run);
        }, 1000);
    }
    function tick(run: Trial) {
        if (active !== run) return;
        const elapsed = performance.now() - run.origin;
        // Skip missed timer slots instead of bursting after a browser stall.
        const slot = Math.min(SLOTS, Math.max(run.slot, Math.floor((elapsed * HZ) / 1000)));
        for (let missed = run.slot; missed < slot; missed++) {
            run.state.dropped++;
            run[kindFor(false, missed + 1)].dropped++;
            if (missed % EVENT_INTERVAL === 0) run.events.dropped++;
        }
        if (slot >= SLOTS) {
            run.finished = true;
            if (send(events, "end:" + run.id)) drain(run);
            return;
        }
        measure(run, false, slot + 1);
        if (active === run && slot % EVENT_INTERVAL === 0) measure(run, true, slot / EVENT_INTERVAL + 1);
        if (active !== run) return;
        run.slot = slot + 1;
        timer = setTimeout(() => tick(run), Math.max(0, Math.ceil(run.origin + (run.slot * 1000) / HZ - performance.now())));
    }
    function begin(run: Trial) {
        run.started = true;
        run.origin = performance.now();
        tick(run);
    }
    function control(text: string) {
        if (text.length > 32 || !/^[a-z]+:[1-9]\d{0,6}(:\d{1,3}){0,3}$/.test(text)) return;
        const [command, raw, ...rest] = text.split(":");
        const id = Number(raw);
        if (id > 4000000 || (command === "counts" ? rest.length !== 3 : rest.length !== 0)) return;
        if (command === "start") {
            if (!canStart()) {
                send(events, "stop:" + id);
                return;
            }
            // If both users pressed Start, let the smaller id win.
            if (active && (active.started || active.id < id)) return;
            // With equal IDs, unordered state for this trial may already
            // have arrived and been acknowledged before the peer's start.
            const run = active?.id === id ? active : prepare(id);
            if (send(events, "go:" + id)) begin(run);
            return;
        }
        const run = active;
        if (!run || run.id !== id) return;
        if (command === "stop") return finish("stopped");
        if (command === "go" && !run.started) return begin(run);
        if (command === "end" && run.started && !run.peerFinished) {
            run.peerFinished = true;
            drain(run);
        }
        if (command === "counts" && run.peerFinished && run.finished && !run.counts) {
            run.counts = rest.map(Number);
            checkCounts(run);
        }
    }

    for (const ch of [state, events]) {
        const event = ch === events;
        const prefix = event ? "a" : "r";
        ch.binaryType = "arraybuffer";
        ch.onclose = ch.onerror = () => finish("error");
        ch.onmessage = ({ data }) => {
            const now = performance.now();
            const echo = typeof data === "string";
            if (event && echo && !data.startsWith(prefix)) return control(data);
            const run = active;
            if (!run || run.reported || (event && !run.started)) return;
            if (echo && (data.length > 11 || data[0] !== prefix || !/^[1-9]\d*$/.test(data.slice(1)))) return;
            const frame = echo ? null : decodePacket(data);
            if (!echo && (!frame || frame[1] !== +event)) return;
            const seq = echo ? Number(data.slice(1)) : frame![0];
            const n = seq - run.id * STRIDE;
            if (n < 1 || n > (event ? SLOTS / EVENT_INTERVAL : SLOTS)) return;
            const kind = kindFor(event, n);
            const targets = event ? [run.events] : [run.state, run[kind]];
            if (echo) {
                const pending = run.pending[+event];
                const start = pending.get(seq);
                if (start === undefined) return;
                pending.delete(seq);
                for (const t of targets) t.rtt.push(now - start);
                return;
            }
            // No reflection of arbitrary input. At most one short ACK for
            // each valid, expected fixture and sequence on its own stream.
            const seen = run.seen[+event];
            if (seen.has(seq) || JSON.stringify(frame![2]) !== JSON.stringify(payload(kind, n))) return;
            seen.add(seq);
            for (const t of targets) {
                t.received++;
                t.receivedBytes += data.byteLength;
            }
            if (ch.bufferedAmount >= (event ? 16384 : 8192)) {
                for (const t of targets) t.echoDropped++;
            } else {
                const reply = prefix + seq;
                if (send(ch, reply)) for (const t of targets) t.echoBytes += reply.length;
            }
        };
    }
    return { start, stop, ready, running: () => !!active, closed: () => [state, events].some((ch) => ch.readyState === "closing" || ch.readyState === "closed") };
}
