import { fieldHealthGame } from "./previewHealth";
import { TextEncoder } from "util";
import {
    createTransportMonitor,
    readRtcStats,
    readTransportWindow,
} from "./transportHealth";

globalThis.TextEncoder ??=
    TextEncoder as unknown as typeof globalThis.TextEncoder;

function report(
    relay: boolean,
    sent: number,
    received: number,
    selected = true
) {
    const rows = [
        {
            id: "a",
            type: "local-candidate",
            candidateType: relay ? "relay" : "srflx",
            address: "private",
        },
        {
            id: "b",
            type: "remote-candidate",
            candidateType: "host",
            address: "private",
        },
        {
            id: "transport",
            type: "transport",
            selectedCandidatePairId: selected ? "pair" : undefined,
        },
        {
            id: "pair",
            type: "candidate-pair",
            state: "succeeded",
            localCandidateId: "a",
            remoteCandidateId: "b",
            bytesSent: sent,
            bytesReceived: received,
        },
    ];
    return new Map(rows.map((r) => [r.id, r])) as unknown as RTCStatsReport;
}

test("classifies by ICE candidates, not operator policy; no addresses leave the reader", () => {
    expect(readRtcStats(report(true, 42, 7)).pairs.get("pair")).toEqual({
        path: "turn",
        sent: 42,
        received: 7,
    });
    expect(readRtcStats(report(false, 42, 7)).pairs.get("pair").path).toBe(
        "direct"
    );
    expect(
        readRtcStats(report(false, 42, 7, false)).pairs.get("pair").path
    ).toBe("unknown");
    expect(
        JSON.stringify([...readRtcStats(report(false, 1, 1)).pairs])
    ).not.toContain("private");
});

test("reports incremental traffic, fallback and quality with frame correlation; excludes payload", async () => {
    let t = 0;
    const send = jest.fn();
    const monitor = createTransportMonitor({
        send,
        roomType: "party",
        directPolicy: "direct",
        now: () => t,
    });
    let snapshot = report(true, 100, 130);
    const match = {
        getStats: async () => snapshot,
    } as unknown as RTCPeerConnection;
    const voice = {
        getStats: async () => report(false, 10, 20),
    } as unknown as RTCPeerConnection;
    monitor.attach(match, "match");
    monitor.attach(voice, "voice");
    monitor.connection("connected");
    monitor.room("match", "Sent", { data: ["secret player data"] });
    monitor.fallback("spectator");
    monitor.peerTime("slow", 200);
    monitor.peerProbe(54, 7);
    monitor.miss();
    monitor.frame(32);
    monitor.drop("local", 3);
    monitor.matchSeats(4);
    t = 10_000;
    monitor.tick(5);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    snapshot = report(true, 160, 170);
    t = 20_000;
    monitor.tick(5);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    t = 30_000;
    monitor.tick(5);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    t = 30_100;
    monitor.tick(5);
    const first = send.mock.calls[0][0];
    expect(first).toMatchObject({
        transportSchema: 1,
        windowMs: 30_100,
        sampleRate: 0.1,
        matchTurnSentBytes: 160,
        matchTurnReceivedBytes: 170,
        matchDirectSentBytes: 0,
        voiceDirectSentBytes: 10,
        fallback_spectator: 1,
        peerSlowMs: 200,
        peerRttP95Ms: 55,
        peerJitterP95Ms: 5,
        probeMisses: 1,
        localDropped: 3,
        peakMatchSeats: 4,
        frameP95Ms: 32,
    });
    expect(first.roomMatchSentBytes).toBeGreaterThan(0);
    expect(first.roomMatchSentPackets).toBe(1);
    expect(JSON.stringify(first)).not.toContain("secret");
    expect(readTransportWindow({ ...first, unauthorized: "secret" })).toEqual(
        first
    );
    expect(
        readTransportWindow({ ...first, matchTurnSentBytes: -1 })
    ).toBeNull();
    expect(readTransportWindow({ ...first, transportSchema: 2 })).toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    monitor.connection("connecting");
    t = 31_200;
    monitor.connection("connected");
    monitor.flush();
    expect(send.mock.calls[1][0]).toMatchObject({
        matchTurnSentBytes: 0,
        voiceDirectSentBytes: 0,
        roomDisconnects: 1,
        roomReconnects: 1,
        roomReconnectMaxMs: 1100,
    });
    monitor.dispose();
});

test("missing stats and short connections are reported as coverage gaps", async () => {
    let t = 0;
    const send = jest.fn();
    const monitor = createTransportMonitor({
        send,
        roomType: "social",
        directPolicy: "off",
        now: () => t,
    });
    const pc = {
        getStats: async () => {
            throw new Error("no stats");
        },
    } as unknown as RTCPeerConnection;
    monitor.attach(pc, "voice");
    monitor.detach(pc);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    t = 2000;
    monitor.flush();
    expect(send.mock.calls[0][0]).toMatchObject({
        peerStatsUnobserved: 1,
        peerStatsUnavailable: 1,
        matchDirectSentBytes: 0,
    });
});

test("public branch builds are measured only on the designated dev preview, never private versions", () => {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
        "NEXT_PUBLIC_VERCEL_ENV",
        "NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF",
        "NEXT_PUBLIC_GAME_HEALTH_KEY",
    ];
    const previous = keys.map((key) => env[key]);
    try {
        env[keys[0]] = "preview";
        env[keys[1]] = "dev";
        env[keys[2]] = "phc_test";
        expect(fieldHealthGame("luna-luna-1987", false, true)).toBe(
            "luna-luna-1987"
        );
        expect(fieldHealthGame("luna-luna-1987", true, false)).toBeNull();
        expect(fieldHealthGame("luna-luna-1987", true, true)).toBeNull();
        env[keys[1]] = "dev-commerce";
        expect(fieldHealthGame("luna-luna-1987", false, true)).toBeNull();
        env[keys[0]] = "production";
        expect(fieldHealthGame("luna-luna-1987", false, true)).toBeNull();
        expect(fieldHealthGame("hotfoot", false, false)).toBe("hotfoot");
    } finally {
        keys.forEach((key, i) => {
            if (previous[i] === undefined) delete env[key];
            else env[key] = previous[i];
        });
    }
});
