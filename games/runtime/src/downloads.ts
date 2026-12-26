/**
 * How much a document downloaded, from the browser's own resource timings:
 * totals only, never a name or an address. The frame uses it for a game's
 * files (health.ts) and the page for the few it fetches on a game's behalf
 * (frontend/features/games/health/gameDownloads.ts). What each number can
 * and cannot say: docs/games/telemetry.md.
 */
export interface DownloadTotals {
    files: number;
    /** From another site that does not let its sizes be read. */
    unseen: number;
    /** Out of the browser's own cache: nothing crossed the network. */
    cached: number;
    /** Bytes that crossed the network, headers included. */
    networkBytes: number;
    /** Of those, what a shared cache answered, and what the site's server did. */
    cdnBytes: number;
    originBytes: number;
    /** Compressed size of every file whose size can be read, cached or not. */
    bodyBytes: number;
}

/** `Server-Timing: made;dur=<unix seconds>`: when the server wrote a file. */
export const MADE = "made";
/** A copy older than this when it arrived came out of a shared cache. */
const FRESH_SECONDS = 60;
export const NO_DOWNLOADS: Readonly<DownloadTotals> = Object.freeze({
    files: 0,
    unseen: 0,
    cached: 0,
    networkBytes: 0,
    cdnBytes: 0,
    originBytes: 0,
    bodyBytes: 0,
});

/** The parts of a PerformanceResourceTiming that are read. */
export interface ResourceEntry {
    name: string;
    transferSize?: number;
    encodedBodySize?: number;
    serverTiming?: readonly { name: string; duration: number }[];
}

const size = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value > 0
        ? value
        : 0;

export function addDownload(
    totals: DownloadTotals,
    entry: ResourceEntry,
    /** Unix seconds when it arrived. */
    now: number
) {
    // blob: and data: URLs are made in the page.
    if (!/^https?:/.test(entry.name)) return;
    totals.files++;
    const network = size(entry.transferSize);
    const body = size(entry.encodedBodySize);
    if (!network && !body) {
        totals.unseen++;
        return;
    }
    totals.bodyBytes += body;
    if (!network) {
        totals.cached++;
        return;
    }
    totals.networkBytes += network;
    const made = entry.serverTiming?.find((t) => t.name === MADE)?.duration;
    if (!made) return;
    if (now - made > FRESH_SECONDS) totals.cdnBytes += network;
    else totals.originBytes += network;
}

/** The parts of `window` it uses, so tests can stand in for it. */
export interface DownloadsTarget {
    PerformanceObserver?: new (
        callback: (list: { getEntries(): unknown[] }) => void
    ) => {
        observe(options: { type: string; buffered: boolean }): void;
        disconnect(): void;
    };
}

/**
 * Adds up what this document downloads from now on and since it opened.
 * `take` returns the totals since the last `take`, or null for nothing new.
 */
export function watchDownloads(
    target: DownloadsTarget,
    /** Which addresses count; all of them when left out. */
    counts: (url: string) => boolean = () => true,
    now: () => number = () => Date.now() / 1000
) {
    let totals = { ...NO_DOWNLOADS };
    let observer:
        | InstanceType<NonNullable<DownloadsTarget["PerformanceObserver"]>>
        | undefined;
    try {
        observer =
            target.PerformanceObserver &&
            new target.PerformanceObserver((list) => {
                for (const entry of list.getEntries() as ResourceEntry[])
                    if (counts(entry.name)) addDownload(totals, entry, now());
            });
        observer?.observe({ type: "resource", buffered: true });
    } catch {
        // A browser that cannot say: nothing is reported.
    }
    return {
        take(): DownloadTotals | null {
            if (!totals.files) return null;
            const taken = totals;
            totals = { ...NO_DOWNLOADS };
            return taken;
        },
        stop: () => observer?.disconnect(),
    };
}
