import { observeMultiplayer } from "./multiplayerWindow";
// Host-owned measurements only. No packet contents, addresses, peer ids,
// ICE credentials, or room ids leave the browser. The counters distinguish
// application-envelope estimates from browser transport statistics.
export const TRANSPORT_SAMPLE_RATE = 0.1;
export const TRANSPORT_SCHEMA = 1;
const WINDOW_MS = 30_000;
const POLL_MS = 10_000;
const MAX_WINDOWS = 20;
const MAX_PEERS = 32;
const MAX_COUNT = 1_000_000_000_000;
type Medium = "match" | "voice";
type Path = "direct" | "turn" | "unknown";
type Direction = "Sent" | "Received";
type RoomKind = "match" | "physics" | "legacy";
export type FallbackReason =
    | "policy"
    | "spectator"
    | "noPeer"
    | "notReady"
    | "reliableOrder"
    | "encoding"
    | "sendFailed";
const fallbackReasons: FallbackReason[] = [
    "policy",
    "spectator",
    "noPeer",
    "notReady",
    "reliableOrder",
    "encoding",
    "sendFailed",
];
const roomFields = (["match", "physics", "legacy"] as const).flatMap((kind) =>
    (["Sent", "Received"] as const).flatMap((direction) => {
        const prefix =
            "room" + kind[0].toUpperCase() + kind.slice(1) + direction;
        return [prefix + "Bytes", prefix + "Packets"];
    })
);
const rtcFields = (["match", "voice"] as const).flatMap((kind) =>
    (["direct", "turn", "unknown"] as const).flatMap((path) =>
        (["Sent", "Received"] as const).map(
            (direction) =>
                kind +
                path[0].toUpperCase() +
                path.slice(1) +
                direction +
                "Bytes"
        )
    )
);
const countFields = [
    ...roomFields,
    ...rtcFields,
    ...fallbackReasons.map((reason) => "fallback_" + reason),
    "peerStatsSamples",
    "peerStatsUnavailable",
    "peerStatsUnobserved",
    "peerStatsStalled",
    "peakPeerBufferedBytes",
    "peerHostStalls",
    "voiceStatsSamples",
    "probeSamples",
    "probeMisses",
    "roomProbeSamples",
    "peerResets",
    "roomDisconnects",
    "roomReconnects",
    "localDropped",
    "remoteDropped",
    "voicePacketsLost",
    "voicePacketsReceived",
    "voiceConcealedSamples",
    "peakPeers",
    "peakMatchSeats",
    "frameSamples",
    "peerObservedMs",
    "peerReadyMs",
    "peerSlowMs",
    "peerBufferedMs",
    "peerUnavailableMs",
    "dataChannelSentBytes",
    "dataChannelSentPackets",
    "poseIntervals",
    "poseLateIntervals",
    "roomConnectedMs",
] as const;
const timings = [
    "peerRttP95Ms",
    "peerJitterP95Ms",
    "roomRttP95Ms",
    "roomReconnectMaxMs",
    "frameP95Ms",
    "voiceJitterP95Ms",
    "poseVariationP95Ms",
] as const;

export type TransportWindow = {
    kind: "transport";
    transportSchema: number;
    windowMs: number;
    sampleRate: number;
    roomType: "party" | "social";
    directPolicy: "off" | "direct" | "relay";
} & Record<string, number | string | null>;

type Pair = { sent: number; received: number; path: Path };
type Report = { id: string; type: string; [key: string]: any };
const nonnegative = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_COUNT;

// Only selected pairs identify a route. If the browser omits selection,
// retain the traffic as unknown instead of pretending it was direct.
export function readRtcStats(report: RTCStatsReport) {
    const rows: Report[] = [];
    report.forEach((row) => rows.push(row));
    const selected = new Set(
        rows
            .filter(
                (r) =>
                    r.type === "transport" &&
                    typeof r.selectedCandidatePairId === "string"
            )
            .map((r) => r.selectedCandidatePairId)
    );
    if (!selected.size) {
        const nominated = rows.filter(
            (r) =>
                r.type === "candidate-pair" &&
                r.nominated === true &&
                r.state === "succeeded"
        );
        if (nominated.length === 1) selected.add(nominated[0].id);
    }
    const byId = new Map(rows.map((r) => [r.id, r]));
    const pairs = new Map<string, Pair>();
    for (const r of rows) {
        if (
            r.type !== "candidate-pair" ||
            !nonnegative(r.bytesSent) ||
            !nonnegative(r.bytesReceived)
        )
            continue;
        const local = byId.get(r.localCandidateId)?.candidateType;
        const remote = byId.get(r.remoteCandidateId)?.candidateType;
        const path: Path =
            local === "relay" || remote === "relay"
                ? "turn"
                : [local, remote].every((t) =>
                      ["host", "srflx", "prflx"].includes(t)
                  )
                ? "direct"
                : "unknown";
        // Inspect all candidate pairs with bytes: old pairs may still expose
        // cumulative counters. Classify one only after observing selection.
        pairs.set(r.id, {
            sent: r.bytesSent,
            received: r.bytesReceived,
            path: selected.has(r.id) ? path : "unknown",
        });
    }
    const audio = rows
        .filter(
            (r) =>
                r.type === "inbound-rtp" &&
                (r.kind === "audio" || r.mediaType === "audio")
        )
        .map((r) => ({
            id: r.id,
            lost: nonnegative(r.packetsLost) ? r.packetsLost : 0,
            received: nonnegative(r.packetsReceived) ? r.packetsReceived : 0,
            concealed: nonnegative(r.concealedSamples) ? r.concealedSamples : 0,
            jitter: nonnegative(r.jitter) ? r.jitter * 1000 : null,
        }));
    return { pairs, audio };
}

function histogram() {
    const buckets = new Uint32Array(1001);
    let count = 0;
    return {
        add(ms: number) {
            if (!nonnegative(ms)) return;
            buckets[Math.min(1000, Math.round(ms / 5))]++;
            count++;
        },
        p95() {
            if (!count) return null;
            let rank = Math.ceil(count * 0.95);
            for (let i = 0; i < buckets.length; i++)
                if ((rank -= buckets[i]) <= 0) return i * 5;
            return null;
        },
        clear() {
            buckets.fill(0);
            count = 0;
        },
    };
}
type Peer = {
    kind: Medium;
    pairs: Map<string, Pair>;
    audio: Map<string, { lost: number; received: number; concealed: number }>;
    sampled: boolean;
    pending: boolean;
};
const delta = (next: number, prior: number) =>
    next >= prior ? next - prior : 0;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function createTransportMonitor({
    send,
    roomType,
    directPolicy,
    sampleRate = TRANSPORT_SAMPLE_RATE,
    now = () => performance.now(),
}: {
    send: (event: TransportWindow) => void;
    roomType: TransportWindow["roomType"];
    directPolicy: TransportWindow["directPolicy"];
    sampleRate?: number;
    now?: () => number;
}) {
    const peers = new Map<RTCPeerConnection, Peer>();
    const encoder =
        typeof TextEncoder === "undefined" ? null : new TextEncoder();
    let counts: Record<string, number> = {};
    let start = now(),
        lastPoll = start,
        lastTick = start,
        windows = 0,
        connected = false;
    let currentPartySeats = 0,
        currentTableSeats = 0;
    let disconnectedAt: number | null = null,
        reconnectMax: number | null = null;
    let frameP95: number | null = null,
        poseP95: number | null = null,
        disposed = false;
    const peerRtt = histogram(),
        peerJitter = histogram(),
        roomRtt = histogram(),
        voiceJitter = histogram();
    function add(key: string, n = 1) {
        if (disposed || windows >= MAX_WINDOWS || !nonnegative(n)) return;
        counts[key] = Math.min(MAX_COUNT, (counts[key] || 0) + n);
    }
    const poses = observeMultiplayer(
        roomType,
        (window) => {
            add("poseIntervals", window.intervals);
            add("poseLateIntervals", window.lateIntervals);
            if (window.variationP95Ms !== null)
                poseP95 = Math.max(poseP95 ?? 0, window.variationP95Ms);
        },
        now
    );
    function poll(pc: RTCPeerConnection, peer: Peer) {
        if (peer.pending || disposed || windows >= MAX_WINDOWS) return;
        peer.pending = true;
        try {
            void Promise.resolve(pc.getStats())
                .then((report) => {
                    if (disposed || windows >= MAX_WINDOWS) return;
                    const { pairs, audio } = readRtcStats(report);
                    if (!pairs.size) add("peerStatsUnavailable");
                    else {
                        peer.sampled = true;
                        add("peerStatsSamples");
                        if (peer.kind === "voice") add("voiceStatsSamples");
                    }
                    for (const [id, pair] of pairs) {
                        const previous = peer.pairs.get(id);
                        if (!previous && peer.pairs.size >= 128) {
                            add("peerStatsUnobserved");
                            continue;
                        }
                        const path =
                            pair.path !== "unknown"
                                ? pair.path
                                : previous?.path ?? "unknown";
                        // On a newly observed pair, cumulative bytes belong to
                        // this connection. Counter resets aren't negative traffic.
                        const name = peer.kind + cap(path);
                        add(
                            name + "SentBytes",
                            delta(pair.sent, previous?.sent ?? 0)
                        );
                        add(
                            name + "ReceivedBytes",
                            delta(pair.received, previous?.received ?? 0)
                        );
                        if (peer.pairs.size < 128 || previous)
                            peer.pairs.set(id, { ...pair, path });
                    }
                    for (const stream of audio) {
                        if (peer.kind !== "voice") continue;
                        const previous = peer.audio.get(stream.id);
                        if (!previous && peer.audio.size >= 128) {
                            add("peerStatsUnobserved");
                            continue;
                        }
                        add(
                            "voicePacketsLost",
                            delta(stream.lost, previous?.lost ?? 0)
                        );
                        add(
                            "voicePacketsReceived",
                            delta(stream.received, previous?.received ?? 0)
                        );
                        add(
                            "voiceConcealedSamples",
                            delta(stream.concealed, previous?.concealed ?? 0)
                        );
                        if (stream.jitter !== null)
                            voiceJitter.add(stream.jitter);
                        peer.audio.set(stream.id, stream);
                    }
                })
                .catch(() => add("peerStatsUnavailable"))
                .finally(() => {
                    peer.pending = false;
                });
        } catch {
            peer.pending = false;
            add("peerStatsUnavailable");
        }
    }
    function accountRoom(at: number) {
        if (connected)
            add("roomConnectedMs", Math.round(Math.max(0, at - lastTick)));
        lastTick = at;
    }
    function flush(at = now()) {
        accountRoom(at);
        if (Array.from(peers.values()).some((peer) => peer.pending))
            add("peerStatsStalled");

        const duration = Math.round(at - start);
        if (duration < 1000 || windows >= MAX_WINDOWS || disposed) return;
        const active = Object.values(counts).some((n) => n > 0);
        if (active) {
            const measurements = Object.fromEntries(
                countFields.map((key) => [key, counts[key] || 0])
            );
            try {
                send({
                    kind: "transport",
                    transportSchema: TRANSPORT_SCHEMA,
                    windowMs: duration,
                    sampleRate,
                    roomType,
                    directPolicy,
                    ...measurements,
                    peerRttP95Ms: peerRtt.p95(),
                    peerJitterP95Ms: peerJitter.p95(),
                    roomRttP95Ms: roomRtt.p95(),
                    roomReconnectMaxMs: reconnectMax,
                    frameP95Ms: frameP95,
                    voiceJitterP95Ms: voiceJitter.p95(),
                    poseVariationP95Ms: poseP95,
                });
            } catch {
                /* telemetry never blocks gameplay */
            }
            windows++;
        }
        start = at;
        counts = {};
        reconnectMax = frameP95 = poseP95 = null;
        peerRtt.clear();
        peerJitter.clear();
        roomRtt.clear();
        voiceJitter.clear();
    }
    return {
        // Call from the room's existing heartbeat, not a new per-frame timer.
        tick(players: number) {
            if (disposed || windows >= MAX_WINDOWS) return;
            const at = now();
            accountRoom(at);
            if (at - lastPoll >= POLL_MS) {
                lastPoll = at;
                for (const [pc, peer] of peers) poll(pc, peer);
            }
            counts.peakMatchSeats = Math.max(
                counts.peakMatchSeats || 0,
                currentPartySeats,
                currentTableSeats
            );
            if (players >= 2)
                counts.peakPeers = Math.max(
                    counts.peakPeers || 0,
                    Math.min(10000, players)
                );
            if (
                at - start >= WINDOW_MS &&
                (at - start >= WINDOW_MS + 1000 ||
                    !Array.from(peers.values()).some((peer) => peer.pending))
            )
                flush(at);
        },
        poseSample(
            peers: readonly { id: string; fresh: boolean; moveMs?: number }[],
            players: number
        ) {
            if (!disposed && windows < MAX_WINDOWS)
                poses.sample(peers, players);
        },
        matchSeats(seats: number, kind: "party" | "table" = "party") {
            if (disposed || windows >= MAX_WINDOWS) return;
            const n = Math.max(0, Math.min(32, seats));
            if (kind === "party") currentPartySeats = n;
            else currentTableSeats = n;
            counts.peakMatchSeats = Math.max(
                counts.peakMatchSeats || 0,
                currentPartySeats,
                currentTableSeats
            );
        },
        peerTime(
            state: "ready" | "slow" | "buffered" | "unavailable",
            ms: number
        ) {
            if (disposed || windows >= MAX_WINDOWS) return;
            if (ms > 450) add("peerHostStalls");
            const duration = Math.round(Math.min(1000, ms));
            add("peerObservedMs", duration);
            add("peer" + cap(state) + "Ms", duration);
        },
        buffered(bytes: number) {
            if (!disposed && windows < MAX_WINDOWS && nonnegative(bytes))
                counts.peakPeerBufferedBytes = Math.max(
                    counts.peakPeerBufferedBytes || 0,
                    Math.round(bytes)
                );
        },
        dataChannelSent(bytes: number) {
            add("dataChannelSentBytes", bytes);
            add("dataChannelSentPackets");
        },
        attach(pc: RTCPeerConnection, kind: Medium) {
            if (disposed || windows >= MAX_WINDOWS || peers.has(pc)) return;
            if (peers.size >= MAX_PEERS) {
                add("peerStatsUnobserved");
                return;
            }
            peers.set(pc, {
                kind,
                pairs: new Map(),
                audio: new Map(),
                sampled: false,
                pending: false,
            });
        },
        detach(pc: RTCPeerConnection) {
            const peer = peers.get(pc);
            if (!peer) return;
            if (!peer.sampled) add("peerStatsUnobserved");
            poll(pc, peer);
            peers.delete(pc);
        },
        room(kind: RoomKind, direction: Direction, envelope: unknown) {
            if (disposed || windows >= MAX_WINDOWS) return;
            const name = "room" + cap(kind) + direction;
            try {
                add(
                    name + "Bytes",
                    encoder?.encode(JSON.stringify(envelope)).byteLength ?? 0
                );
                add(name + "Packets");
            } catch {
                /* malformed input is not measured */
            }
        },
        fallback(reason: FallbackReason) {
            add("fallback_" + reason);
        },
        peerProbe(rtt: number, jitter: number) {
            if (disposed || windows >= MAX_WINDOWS) return;
            peerRtt.add(rtt);
            peerJitter.add(jitter);
            add("probeSamples");
        },
        roomProbe(rtt: number) {
            if (disposed || windows >= MAX_WINDOWS) return;
            roomRtt.add(rtt);
            add("roomProbeSamples");
        },
        miss() {
            add("probeMisses");
        },
        peerReset() {
            add("peerResets");
        },
        drop(where: "local" | "remote", n = 1) {
            add(where + "Dropped", n);
        },
        connection(status: "connecting" | "connected" | "error") {
            if (disposed || windows >= MAX_WINDOWS) return;
            accountRoom(now());
            poses.connection(status);
            if (
                status === "connecting" &&
                connected &&
                disconnectedAt === null
            ) {
                disconnectedAt = now();
                connected = false;
                add("roomDisconnects");
            } else if (status === "connected") {
                if (disconnectedAt !== null) {
                    add("roomReconnects");
                    reconnectMax = Math.max(
                        reconnectMax ?? 0,
                        now() - disconnectedAt
                    );
                }
                connected = true;
                disconnectedAt = null;
            }
        },
        frame(p95Ms: number) {
            if (disposed || windows >= MAX_WINDOWS || !nonnegative(p95Ms))
                return;
            frameP95 = Math.max(frameP95 ?? 0, p95Ms);
            add("frameSamples");
        },
        flush() {
            flush();
        },
        dispose() {
            flush();
            disposed = true;
            peers.clear();
        },
    };
}
export type TransportMonitor = ReturnType<typeof createTransportMonitor>;

// Used by the dev ingest endpoint. Reject missing/unknown schemas and only
// copy explicitly bounded scalar fields. No client-provided objects or ids.
export function readTransportWindow(value: any): TransportWindow | null {
    if (
        value?.transportSchema !== TRANSPORT_SCHEMA ||
        !nonnegative(value.windowMs) ||
        value.windowMs < 1000 ||
        value.windowMs > 86400000 ||
        !nonnegative(value.sampleRate) ||
        value.sampleRate <= 0 ||
        value.sampleRate > 1 ||
        !["party", "social"].includes(value.roomType) ||
        !["off", "direct", "relay"].includes(value.directPolicy) ||
        countFields.some(
            (k) => !nonnegative(value[k]) || !Number.isInteger(value[k])
        ) ||
        timings.some((k) => value[k] !== null && !nonnegative(value[k]))
    )
        return null;
    return {
        kind: "transport",
        transportSchema: TRANSPORT_SCHEMA,
        windowMs: value.windowMs,
        sampleRate: value.sampleRate,
        roomType: value.roomType,
        directPolicy: value.directPolicy,
        ...Object.fromEntries(
            [...countFields, ...timings].map((k) => [k, value[k]])
        ),
    };
}
