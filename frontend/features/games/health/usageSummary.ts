/**
 * What sampled visits used (gameUsage.ts), read back. The arithmetic is in
 * docs/telemetry.md. Server-side only, like gameHealthSummary.ts.
 */
import { readDownloads, type UsageWindow } from "./gameUsage";

export type UsageEvent = UsageWindow & { build: string };

export const USAGE_KINDS = ["voice", "downloads"];
export const USAGE_NUMBERS: readonly string[] = [
    "seconds",
    "micSeconds",
    "streamSeconds",
    "files",
    "unseen",
    "cached",
    "networkBytes",
    "cdnBytes",
    "originBytes",
    "bodyBytes",
];
export const USAGE_TEXTS = ["by", "build"];

const whole = (value: unknown, max: number) =>
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) <= max;

/** A stored usage event, known fields only. Null if it isn't one. */
export function readUsageEvent(value: any): UsageEvent | null {
    const build =
        typeof value?.build === "string" && /^[\w.-]{1,40}$/.test(value.build)
            ? value.build
            : "unknown";
    if (value?.kind === "downloads") {
        const totals = readDownloads(value);
        return totals && ["frame", "page"].includes(value.by)
            ? { kind: "downloads", by: value.by, ...totals, build }
            : null;
    }
    const { seconds, micSeconds, streamSeconds } = value ?? {};
    return value?.kind === "voice" &&
        [seconds, micSeconds, streamSeconds].every((n) => whole(n, 86400))
        ? { kind: "voice", seconds, micSeconds, streamSeconds, build }
        : null;
}

export interface UsageSummary {
    voice?: { minutes: number; micMinutes: number; streamMinutes: number };
    downloads?: {
        files: number;
        unseen: number;
        cached: number;
        networkBytes: number;
        /** Of the bytes whose source is known, the share from a CDN. */
        cdnShare: number | null;
    };
}

const tenth = (value: number) => Math.round(value * 10) / 10;

export function summarizeUsage(events: UsageEvent[]): UsageSummary | null {
    const of = <K extends UsageEvent["kind"]>(kind: K) =>
        events.filter(
            (e): e is Extract<UsageEvent, { kind: K }> => e.kind === kind
        );
    const sum = <T>(list: T[], read: (item: T) => number) =>
        list.reduce((total, item) => total + read(item), 0);
    const summary: UsageSummary = {};
    const voice = of("voice");
    if (voice.length)
        summary.voice = {
            minutes: tenth(sum(voice, (v) => v.seconds) / 60),
            micMinutes: tenth(sum(voice, (v) => v.micSeconds) / 60),
            streamMinutes: tenth(sum(voice, (v) => v.streamSeconds) / 60),
        };
    const downloads = of("downloads");
    if (downloads.length) {
        const cdn = sum(downloads, (d) => d.cdnBytes);
        const known = cdn + sum(downloads, (d) => d.originBytes);
        summary.downloads = {
            files: sum(downloads, (d) => d.files),
            unseen: sum(downloads, (d) => d.unseen),
            cached: sum(downloads, (d) => d.cached),
            networkBytes: sum(downloads, (d) => d.networkBytes),
            cdnShare: known ? cdn / known : null,
        };
    }
    return Object.keys(summary).length ? summary : null;
}
