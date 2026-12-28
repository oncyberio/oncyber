import { createGameUsage, readDownloads, type UsageWindow } from "./gameUsage";
import { readGameHealthEvent, summarizeGameHealth } from "./gameHealthSummary";
import { Histogram } from "./histogram";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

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

test("usage is read back, known fields only", () => {
    const visit = {
        game: "ace",
        release: "r1",
        device: "desktop",
        build: "abc",
    };
    const voice = {
        ...visit,
        kind: "voice",
        seconds: 120,
        micSeconds: 60,
        streamSeconds: 180,
    };
    const stored = [
        voice,
        { ...visit, kind: "downloads", by: "frame", ...totals },
    ].map((e) => readGameHealthEvent({ ...e, ip: "192.0.2.1", name: "Ada" })!);
    expect(stored[0]).toEqual(voice);
    const [row] = summarizeGameHealth(stored, "ace");
    expect(row.failures).toEqual([]);
    expect(row.usage).toEqual({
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
        { ...voice, seconds: 1e9 },
        { ...voice, micSeconds: "1" },
        { ...visit, kind: "voice", seconds: 1 },
        { ...visit, kind: "downloads", by: "Ada", ...totals },
    ])
        expect(readGameHealthEvent(bad)).toBeNull();
    const odd = readGameHealthEvent({ ...voice, build: "a b <c>" });
    expect(odd).toMatchObject({ build: "unknown" });
});
