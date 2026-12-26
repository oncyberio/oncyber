/**
 * What sampled visits used (gameUsage.ts), read back: per player-hour, so
 * releases and routes can be compared and a bill estimated. The arithmetic
 * is in docs/games/telemetry.md. Server-side only, like gameHealthSummary.ts.
 */
import { readDownloads, type UsageWindow } from "./gameUsage";

export type UsageEvent = UsageWindow & { build: string };

const SECONDS = [
    "seconds",
    "directSeconds",
    "turnSeconds",
    "roomSeconds",
    "micSeconds",
    "streamSeconds",
] as const;
const COUNTS = [
    "directBytes",
    "turnBytes",
    "roomBytes",
    "probes",
    "probesLost",
    "files",
    "unseen",
    "cached",
    "networkBytes",
    "cdnBytes",
    "originBytes",
    "bodyBytes",
] as const;
const TIMES = ["rttP50Ms", "rttP95Ms", "roomRttP50Ms", "roomRttP95Ms"] as const;
export const USAGE_KINDS = ["match-traffic", "voice", "downloads"];
export const USAGE_NUMBERS: readonly string[] = [
    ...SECONDS,
    ...COUNTS,
    ...TIMES,
];
export const USAGE_TEXTS = ["players", "by", "build"];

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
    const has = (keys: readonly string[], max: number) =>
        keys.every((key) => whole(value[key], max));
    if (value?.kind === "downloads") {
        const totals = readDownloads(value);
        return totals && ["frame", "page"].includes(value.by)
            ? { kind: "downloads", by: value.by, ...totals, build }
            : null;
    }
    if (value?.kind === "voice") {
        const { seconds, micSeconds, streamSeconds } = value;
        return has(["seconds", "micSeconds", "streamSeconds"], 86400)
            ? { kind: "voice", seconds, micSeconds, streamSeconds, build }
            : null;
    }
    if (
        value?.kind !== "match-traffic" ||
        !["party", "table"].includes(value.roomType) ||
        !["2", "3-4", "5-8"].includes(value.players) ||
        !has(SECONDS.slice(0, 4), 3600) ||
        !has(COUNTS.slice(0, 5), 1e9) ||
        value.probesLost > value.probes ||
        TIMES.some((key) => value[key] != null && !whole(value[key], 10000))
    )
        return null;
    const out: Record<string, unknown> = {
        kind: value.kind,
        roomType: value.roomType,
        players: value.players,
        build,
    };
    for (const key of [...SECONDS.slice(0, 4), ...COUNTS.slice(0, 5)])
        out[key] = value[key];
    for (const key of TIMES) out[key] = value[key] ?? null;
    return out as UsageEvent;
}

export interface UsageSummary {
    match?: {
        playerHours: number;
        /** Bytes one player sends and receives in an hour, by route. */
        bytesPerPlayerHour: { direct: number; turn: number; room: number };
        /** Share of playing time by route, 0 to 1. */
        share: { direct: number; turn: number; room: number };
        /** Medians over windows. */
        rttMs: { p50: number; p95: number } | null;
        roomRttMs: { p50: number; p95: number } | null;
        /** Share of probes with no answer: a loss on the way there or back. */
        lost: number | null;
    };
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
const middle = (values: (number | null)[]) => {
    const sorted = values
        .filter((v): v is number => v !== null)
        .sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
};

export function summarizeUsage(events: UsageEvent[]): UsageSummary | null {
    const of = <K extends UsageEvent["kind"]>(kind: K) =>
        events.filter(
            (e): e is Extract<UsageEvent, { kind: K }> => e.kind === kind
        );
    const sum = <T>(list: T[], read: (item: T) => number) =>
        list.reduce((total, item) => total + read(item), 0);
    const summary: UsageSummary = {};
    const matches = of("match-traffic");
    const seconds = sum(matches, (m) => m.seconds);
    if (seconds) {
        const hourly = (key: "directBytes" | "turnBytes" | "roomBytes") =>
            Math.round((sum(matches, (m) => m[key]) / seconds) * 3600);
        const share = (key: "directSeconds" | "turnSeconds" | "roomSeconds") =>
            sum(matches, (m) => m[key]) / seconds;
        const times = (p50: number | null, p95: number | null) =>
            p50 === null || p95 === null ? null : { p50, p95 };
        const probes = sum(matches, (m) => m.probes);
        summary.match = {
            playerHours: Math.round((seconds / 3600) * 100) / 100,
            bytesPerPlayerHour: {
                direct: hourly("directBytes"),
                turn: hourly("turnBytes"),
                room: hourly("roomBytes"),
            },
            share: {
                direct: share("directSeconds"),
                turn: share("turnSeconds"),
                room: share("roomSeconds"),
            },
            rttMs: times(
                middle(matches.map((m) => m.rttP50Ms)),
                middle(matches.map((m) => m.rttP95Ms))
            ),
            roomRttMs: times(
                middle(matches.map((m) => m.roomRttP50Ms)),
                middle(matches.map((m) => m.roomRttP95Ms))
            ),
            lost: probes ? sum(matches, (m) => m.probesLost) / probes : null,
        };
    }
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
