import { createGameUsage, readDownloads, type UsageWindow } from "./gameUsage";
import {
    MatchTraffic,
    readPath,
    type MatchTrafficWindow,
} from "./matchTraffic";
import { readGameHealthEvent, summarizeGameHealth } from "./gameHealthSummary";
import { Histogram } from "./histogram";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const here = (id: string) => ({ id, state: "here", seat: "player" });
const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
};

/** A connection whose statistics the test sets. */
function connection(relay = false) {
    const stats = { sent: 0, received: 0, relay };
    const getStats = async () =>
        new Map<string, object>([
            ["T", { type: "transport", selectedCandidatePairId: "P" }],
            [
                "P",
                {
                    id: "P" + stats.relay,
                    type: "candidate-pair",
                    localCandidateId: "L",
                    remoteCandidateId: "R",
                    bytesSent: stats.sent,
                    bytesReceived: stats.received,
                },
            ],
            ["L", { candidateType: stats.relay ? "relay" : "prflx" }],
            ["R", { candidateType: "host", address: "192.0.2.1" }],
        ]);
    return { stats, pc: { getStats } as unknown as RTCPeerConnection };
}

test("a histogram gives percentiles without keeping samples", () => {
    const h = new Histogram(5, 100);
    expect(h.quantile(0.5)).toBeNull();
    for (let i = 1; i <= 100; i++) h.add(i);
    h.add(NaN);
    h.add(-1);
    expect(h.quantile(0.5)).toBe(50);
    expect(h.quantile(0.95)).toBe(95);
    h.clear();
    h.add(5000);
    expect(h.quantile(0.5)).toBe(100);
});

test("a connection's path is read in either form browsers give", () => {
    const pair = {
        id: "P",
        type: "candidate-pair",
        localCandidateId: "L",
        remoteCandidateId: "R",
        bytesSent: 5,
        bytesReceived: 6,
    };
    const report = (extra: object, remote: string, transport = false) =>
        new Map<string, object>([
            ...(transport
                ? ([
                      [
                          "T",
                          { type: "transport", selectedCandidatePairId: "P" },
                      ],
                  ] as [string, object][])
                : []),
            ["P", { ...pair, ...extra }],
            ["L", { candidateType: "host" }],
            ["R", { candidateType: remote }],
        ]) as unknown as RTCStatsReport;
    expect(readPath(report({}, "host", true))).toEqual({
        id: "P",
        relay: false,
        bytes: 11,
    });
    // Firefox: the pair says so itself. A relay at either end is a relay.
    expect(readPath(report({ selected: true }, "relay"))!.relay).toBe(true);
    const nominated = { nominated: true, state: "succeeded" };
    expect(readPath(report(nominated, "srflx"))!.relay).toBe(false);
    expect(readPath(report({}, "host"))).toBeNull();
});

test("bytes and time are split by the way they went, and add up", async () => {
    const sent: MatchTrafficWindow[] = [];
    const traffic = new MatchTraffic((w) => sent.push(w));
    const link = connection();
    traffic.players("table", "a", [here("a"), here("b"), here("c")]);
    traffic.watch(link.pc);
    // One of the two others is linked; the last five seconds by TURN.
    for (let step = 0; step < 12; step++) {
        link.stats.sent += 10_000;
        if (step === 9) Object.assign(link.stats, { relay: true, sent: 2000 });
        traffic.byLink();
        traffic.byRoom("x".repeat(998));
        jest.advanceTimersByTime(5000);
        await settle();
    }
    traffic.probe(false);
    traffic.probe(true);
    traffic.answered(42);
    traffic.roomTrip(80);
    traffic.stop("table");
    expect(sent.map((w) => w.seconds)).toEqual([60]);
    const [w] = sent;
    expect(w.players).toBe("3-4");
    expect(w.roomType).toBe("table");
    expect(w.directSeconds + w.turnSeconds + w.roomSeconds).toBe(w.seconds);
    expect(w.directSeconds).toBeGreaterThan(15);
    expect(w.turnSeconds).toBeGreaterThan(0);
    expect(w.directBytes).toBe(90_000);
    expect(w.roomBytes).toBe(12_000);
    // Nothing but numbers and the bucket names.
    expect(JSON.stringify(sent)).not.toMatch(/192\.0|"[abc]"/);
});

test("nothing is counted alone, while nobody plays, or past half an hour", () => {
    const sent: MatchTrafficWindow[] = [];
    const traffic = new MatchTraffic((w) => sent.push(w));
    traffic.players("party", "a", [here("a")]);
    traffic.players("party", "a", [
        here("a"),
        { ...here("b"), seat: "spectator" },
    ]);
    traffic.byRoom([1]);
    jest.advanceTimersByTime(120_000);
    traffic.stop("party");
    expect(sent).toEqual([]);
    // In a party, but in a menu.
    traffic.players("party", "a", [here("a"), here("b")]);
    jest.advanceTimersByTime(120_000);
    expect(sent).toEqual([]);
    for (let i = 0; i < 800; i++) {
        traffic.byRoom([i]);
        jest.advanceTimersByTime(5000);
    }
    traffic.dispose();
    expect(sent).toHaveLength(30);
    expect(jest.getTimerCount()).toBe(0);
});

test("voice is minutes heard and minutes the microphone was on", () => {
    const sent: UsageWindow[] = [];
    const usage = createGameUsage({
        send: (w) => sent.push(w),
        frameSrc: () => undefined,
        target: {},
    });
    let use = { heard: 0, mic: false };
    usage.voice(() => use);
    jest.advanceTimersByTime(30_000);
    use = { heard: 3, mic: false };
    jest.advanceTimersByTime(20_000);
    use = { heard: 2, mic: true };
    jest.advanceTimersByTime(10_000);
    usage.voice(null);
    jest.advanceTimersByTime(60_000);
    usage.dispose();
    expect(sent).toEqual([
        { kind: "voice", seconds: 30, micSeconds: 10, streamSeconds: 80 },
    ]);
    expect(jest.getTimerCount()).toBe(0);
});

test("the page counts only what it fetched for the game, by totals", () => {
    const sent: UsageWindow[] = [];
    let see: (list: { getEntries(): unknown[] }) => void = () => {};
    const usage = createGameUsage({
        send: (w) => sent.push(w),
        frameSrc: () => "https://x.test/api/games/releases/ace/1/index.html",
        target: {
            PerformanceObserver: class {
                constructor(callback: typeof see) {
                    see = callback;
                }
                observe() {}
                disconnect() {}
            },
        },
    });
    const folder = "https://x.test/api/games/releases/ace/1/";
    see({
        getEntries: () => [
            {
                name: folder + "index.html",
                transferSize: 900,
                encodedBodySize: 600,
            },
            { name: folder + "a.glb", transferSize: 0, encodedBodySize: 5000 },
            {
                name: "https://x.test/_next/app.js",
                transferSize: 70,
                encodedBodySize: 60,
            },
        ],
    });
    usage.flush();
    usage.flush();
    expect(sent).toEqual([
        {
            kind: "downloads",
            by: "page",
            files: 2,
            unseen: 0,
            cached: 1,
            networkBytes: 900,
            cdnBytes: 0,
            originBytes: 0,
            bodyBytes: 5600,
        },
    ]);
    usage.dispose();
});

const totals = {
    files: 3,
    unseen: 1,
    cached: 1,
    networkBytes: 1000,
    cdnBytes: 700,
    originBytes: 300,
    bodyBytes: 4000,
};
test("a frame's totals are outside input", () => {
    const report = { ...totals, name: "Ada", url: "https://x.test" };
    expect(readDownloads(report)).toEqual(totals);
    for (const bad of [
        null,
        {},
        { ...totals, files: 0 },
        { ...totals, files: -1 },
        { ...totals, bodyBytes: "4000" },
        { ...totals, networkBytes: 1e12 },
        { ...totals, cdnBytes: 900 },
        { ...totals, cached: 3 },
    ])
        expect(readDownloads(bad)).toBeNull();
});

test("usage is read back per player-hour", () => {
    const visit = {
        game: "ace",
        release: "r1",
        device: "desktop",
        build: "abc",
    };
    const traffic = {
        ...visit,
        kind: "match-traffic",
        roomType: "table",
        players: "2",
        seconds: 60,
        directSeconds: 45,
        turnSeconds: 15,
        roomSeconds: 0,
        directBytes: 75_000,
        turnBytes: 25_000,
        roomBytes: 1000,
        rttP50Ms: 40,
        rttP95Ms: 60,
        roomRttP50Ms: null,
        roomRttP95Ms: null,
        probes: 100,
        probesLost: 2,
    };
    const stored = [
        traffic,
        { ...traffic, directSeconds: 0, turnSeconds: 0, roomSeconds: 60 },
        {
            ...visit,
            kind: "voice",
            seconds: 120,
            micSeconds: 60,
            streamSeconds: 180,
        },
        { ...visit, kind: "downloads", by: "frame", ...totals },
    ].map((e) => readGameHealthEvent({ ...e, ip: "192.0.2.1", name: "Ada" })!);
    expect(stored[0]).toEqual(traffic);
    const [row] = summarizeGameHealth(stored, "ace");
    expect(row.failures).toEqual([]);
    expect(row.usage).toEqual({
        match: {
            playerHours: 0.03,
            bytesPerPlayerHour: {
                direct: 4_500_000,
                turn: 1_500_000,
                room: 60_000,
            },
            share: { direct: 0.375, turn: 0.125, room: 0.5 },
            rttMs: { p50: 40, p95: 60 },
            roomRttMs: null,
            lost: 0.02,
        },
        voice: { minutes: 2, micMinutes: 1, streamMinutes: 3 },
        downloads: {
            files: 3,
            unseen: 1,
            cached: 1,
            networkBytes: 1000,
            cdnShare: 0.7,
        },
    });
    for (const bad of [
        { ...traffic, roomType: "room 1" },
        { ...traffic, players: "Ada" },
        { ...traffic, seconds: 1e9 },
        { ...traffic, directBytes: "1" },
        { ...traffic, probesLost: 101 },
        { ...visit, kind: "voice", seconds: 1 },
        { ...visit, kind: "downloads", by: "Ada", ...totals },
    ])
        expect(readGameHealthEvent(bad)).toBeNull();
    const odd = readGameHealthEvent({ ...traffic, build: "a b <c>" });
    expect(odd).toMatchObject({ build: "unknown" });
});
