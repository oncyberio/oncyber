/**
 * How the console home really runs: what it renders at, how evenly, and how
 * soon it painted, by kind of device and window. One event for one visit in
 * ten, of rounded numbers and bucket names (docs/games/telemetry.md). It
 * reads what the browser already measured, watches frames for five seconds
 * once and for a second of one cover change, and draws nothing itself.
 */
import { useEffect, type RefObject } from "react";
import { summarizeFrames } from "../../../../games/runtime/src/health";
import {
    capturePreviewEvent,
    previewHealthEnabled,
    siteBuild,
} from "@features/games/health/previewHealth";
import {
    gameDevice,
    type VisitorDevice,
} from "@features/games/health/visitorDevice";
import { amplitude_logAnalyticsEvent } from "@utils/analytics";

export const HOME_SAMPLE_RATE = 0.1;
/** The page settles first: loading has its own numbers. */
const SETTLE_MS = 3000;
const IDLE_MS = 5000;
const COVER_MS = 1000;
/** A visit that stays is told of by now. */
const LONGEST_MS = 120000;

type Frames = { medianMs: number; p95Ms: number };
/** What a canvas holds against the size it is shown at. */
type Drawn = {
    width: number;
    height: number;
    /** Pixels drawn for each CSS pixel across: 2 is sharp on a 2x screen. */
    scale: number;
};
export type HomePerformance = {
    build: string;
    device: VisitorDevice;
    tier: "low" | "mid" | "high" | "unknown";
    graphics: "webgpu" | "webgl2" | "none";
    reducedMotion: boolean;
    pixelRatio: number;
    viewport: string;
    shape: "portrait" | "landscape" | "ultrawide";
    /** The cover on the wall, and the largest avatar canvas. */
    wallWidth: number | null;
    wallHeight: number | null;
    wallScale: number | null;
    avatarWidth: number | null;
    avatarHeight: number | null;
    avatarScale: number | null;
    canvases: number;
    /** All of them together, millions of pixels. */
    canvasMegapixels: number;
    idleMedianMs: number | null;
    idleP95Ms: number | null;
    coverMedianMs: number | null;
    coverP95Ms: number | null;
    /** Null where the browser cannot say, or the visit began elsewhere. */
    fcpMs: number | null;
    lcpMs: number | null;
    cls: number | null;
    inpMs: number | null;
};

const round = (value: number, step: number) =>
    Math.round((Math.round(value / step) * step + Number.EPSILON) * 100) / 100;

export function viewportBucket(width: number, height: number) {
    const from = [2560, 1920, 1280, 768, 480].find((w) => width >= w) ?? 0;
    const ratio = width / Math.max(1, height);
    return {
        viewport: from ? `${from}+` : "under 480",
        shape: (ratio < 1
            ? "portrait"
            : ratio > 2.1
            ? "ultrawide"
            : "landscape") as HomePerformance["shape"],
    };
}

/** By processor threads and memory, the little a browser says of a machine. */
export function deviceTier(
    cores: number | undefined,
    memory: number | undefined
): HomePerformance["tier"] {
    if (!cores && !memory) return "unknown";
    if ((cores ?? 8) <= 4 || (memory ?? 8) <= 3) return "low";
    // Browsers report 8 GB at most; Safari and Firefox report none.
    return (cores ?? 8) > 8 && (memory ?? 8) >= 8 ? "high" : "mid";
}

/** The canvases inside `root` that are on show. */
export function readCanvases(root: HTMLElement) {
    const measured = [...root.querySelectorAll("canvas")]
        .map((canvas) => ({
            canvas,
            wall: !!canvas.closest("[data-console-wall]"),
            shown: canvas.getBoundingClientRect(),
        }))
        .filter(({ canvas, shown }) => shown.width > 1 && canvas.width > 1);
    const largest = (wall: boolean): Drawn | null => {
        const [first] = measured
            .filter((c) => c.wall === wall)
            .sort(
                (a, b) =>
                    b.shown.width * b.shown.height -
                    a.shown.width * a.shown.height
            );
        return first
            ? {
                  // To 16 pixels: enough for the picture, less of a print.
                  width: round(first.canvas.width, 16),
                  height: round(first.canvas.height, 16),
                  scale: round(first.canvas.width / first.shown.width, 0.05),
              }
            : null;
    };
    return {
        wall: largest(true),
        avatar: largest(false),
        count: measured.length,
        megapixels: round(
            measured.reduce(
                (sum, { canvas }) => sum + canvas.width * canvas.height,
                0
            ) / 1e6,
            0.1
        ),
    };
}

/** Frame gaps for `ms`; null when there were too few, or the tab was hidden. */
function watchFrames(ms: number, done: (frames: Frames | null) => void) {
    const gaps: number[] = [];
    let first = 0,
        last = 0;
    const next = (now: number) => {
        if (document.hidden) return done(null);
        first ||= now;
        if (last) gaps.push(now - last);
        last = now;
        if (now - first < ms) id = requestAnimationFrame(next);
        else done(gaps.length >= 20 ? summarizeFrames(gaps) : null);
    };
    let id = requestAnimationFrame(next);
    return () => cancelAnimationFrame(id);
}

/** Paint timings as the web-vitals definitions have them, kept small. */
export function watchPaint() {
    let fcp: number | null = null;
    let lcp: number | null = null;
    let cls: number | null = null;
    let session = { sum: 0, first: 0, last: 0 };
    const slowest = new Map<number, number>();
    let interactions = 0;
    const observers: PerformanceObserver[] = [];
    const observe = (
        type: string,
        read: (entry: any) => void,
        options: object = {}
    ) => {
        try {
            if (!PerformanceObserver.supportedEntryTypes?.includes(type))
                return false;
            const observer = new PerformanceObserver((list) =>
                list.getEntries().forEach(read)
            );
            observer.observe({ type, buffered: true, ...options });
            observers.push(observer);
            return true;
        } catch {
            return false;
        }
    };
    if (typeof PerformanceObserver !== "undefined") {
        observe("paint", (entry) => {
            if (entry.name === "first-contentful-paint") fcp = entry.startTime;
        });
        observe("largest-contentful-paint", (entry) => {
            lcp = entry.startTime;
        });
        // The worst burst: shifts under a second apart, five seconds at most.
        if (
            observe("layout-shift", (entry) => {
                if (entry.hadRecentInput) return;
                const { startTime: at, value } = entry;
                if (at - session.last > 1000 || at - session.first > 5000)
                    session = { sum: 0, first: at, last: at };
                session.sum += value;
                session.last = at;
                cls = Math.max(cls ?? 0, session.sum);
            })
        )
            cls = 0;
        observe(
            "event",
            ({ interactionId: id, duration }) => {
                if (!id) return;
                if (!slowest.has(id)) interactions++;
                slowest.set(id, Math.max(slowest.get(id) ?? 0, duration));
                // Only the few slowest can matter.
                if (slowest.size > 10) {
                    const [least] = [...slowest].sort((a, b) => a[1] - b[1]);
                    slowest.delete(least[0]);
                }
            },
            { durationThreshold: 40 }
        );
    }
    return {
        read() {
            const worst = [...slowest.values()].sort((a, b) => b - a);
            // One in fifty may be slower, as INP has it.
            const inp =
                worst[
                    Math.min(worst.length - 1, Math.floor(interactions / 50))
                ];
            return { fcp, lcp, cls, inp: inp ?? null };
        },
        stop: () => observers.forEach((observer) => observer.disconnect()),
    };
}

/** Whether this document opened on this page, so its paints are this page's. */
function openedHere() {
    try {
        const [entry] = performance.getEntriesByType("navigation");
        return new URL(entry.name).pathname === window.location.pathname;
    } catch {
        return false;
    }
}

export function sendHomePerformance(event: HomePerformance) {
    if (previewHealthEnabled())
        return capturePreviewEvent(
            "home performance",
            event,
            crypto.randomUUID()
        );
    if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
    void amplitude_logAnalyticsEvent("home_performance", event).catch(() => {});
}

/** Watches one visit and says what it saw once: when it ends, or in time. */
export function measureHome(
    root: HTMLElement,
    send: (event: HomePerformance) => void = sendHomePerformance
) {
    const opened = openedHere();
    const paint = watchPaint();
    let idle: Frames | null = null;
    let cover: Frames | null = null;
    let drawn: ReturnType<typeof readCanvases> | null = null;
    let told = false;
    let stopFrames = () => {};
    let walls: MutationObserver | undefined;

    const look = () => {
        const now = readCanvases(root);
        // A panel may cover the home when the visit ends: keep what was seen.
        if (now.count || !drawn) drawn = now;
    };
    const settle = setTimeout(() => {
        look();
        stopFrames = watchFrames(IDLE_MS, (frames) => {
            idle = frames;
            const wall = root.querySelector("[data-console-wall]");
            if (!wall || typeof MutationObserver === "undefined") return;
            walls = new MutationObserver(() => {
                walls?.disconnect();
                stopFrames = watchFrames(COVER_MS, (f) => (cover = f));
            });
            walls.observe(wall, { childList: true, subtree: true });
        });
    }, SETTLE_MS);
    const tell = () => {
        if (told) return;
        told = true;
        stop();
        // Left before it settled: nothing to say of how it runs.
        if (!drawn) return;
        look();
        const { fcp, lcp, cls, inp } = paint.read();
        const nav = navigator as Navigator & {
            deviceMemory?: number;
            gpu?: unknown;
        };
        const time = (value: number | null) =>
            opened && value !== null ? round(Math.min(value, 60000), 10) : null;
        const { wall, avatar } = drawn;
        try {
            send({
                build: siteBuild(),
                device: gameDevice(),
                tier: deviceTier(nav.hardwareConcurrency, nav.deviceMemory),
                graphics: nav.gpu
                    ? "webgpu"
                    : typeof WebGL2RenderingContext !== "undefined"
                    ? "webgl2"
                    : "none",
                reducedMotion: !!window.matchMedia?.(
                    "(prefers-reduced-motion: reduce)"
                )?.matches,
                pixelRatio: round(window.devicePixelRatio || 1, 0.25),
                ...viewportBucket(window.innerWidth, window.innerHeight),
                wallWidth: wall?.width ?? null,
                wallHeight: wall?.height ?? null,
                wallScale: wall?.scale ?? null,
                avatarWidth: avatar?.width ?? null,
                avatarHeight: avatar?.height ?? null,
                avatarScale: avatar?.scale ?? null,
                canvases: drawn.count,
                canvasMegapixels: drawn.megapixels,
                idleMedianMs: idle?.medianMs ?? null,
                idleP95Ms: idle?.p95Ms ?? null,
                coverMedianMs: cover?.medianMs ?? null,
                coverP95Ms: cover?.p95Ms ?? null,
                fcpMs: time(fcp),
                lcpMs: time(lcp),
                cls: opened && cls !== null ? round(cls, 0.01) : null,
                inpMs: inp === null ? null : round(inp, 8),
            });
        } catch {
            // Analytics must never break the home page.
        }
    };
    const hidden = () => document.hidden && tell();
    const longest = setTimeout(tell, LONGEST_MS);
    document.addEventListener("visibilitychange", hidden);
    function stop() {
        clearTimeout(settle);
        clearTimeout(longest);
        stopFrames();
        walls?.disconnect();
        paint.stop();
        document.removeEventListener("visibilitychange", hidden);
    }
    return tell;
}

let decided = false;
/** For tests: the next mount is a new visit. */
export const forgetHomeVisit = () => {
    decided = false;
};

/**
 * Measures the console home in `root` for one visit in ten, once a page
 * load. `enabled` when it is on show; it may turn on later.
 */
export function useHomePerformance(
    root: RefObject<HTMLElement>,
    enabled: boolean
) {
    useEffect(() => {
        if (!enabled || decided || !root.current) return;
        decided = true;
        if (Math.random() >= HOME_SAMPLE_RATE) return;
        return measureHome(root.current);
    }, [enabled, root]);
}
