/**
 * What one visit to a game used: match traffic by route, voice, and the
 * game's files. Sampled and summed here, sent by gameHealth.ts, described in
 * docs/games/telemetry.md.
 */
import {
    NO_DOWNLOADS,
    watchDownloads,
    type DownloadTotals,
} from "../../../../games/runtime/src/downloads";
import { MatchTraffic, type MatchTrafficWindow } from "./matchTraffic";

export type VoiceWindow = {
    kind: "voice";
    /** Seconds with voice live: someone's was heard, or this one's was on. */
    seconds: number;
    /** Seconds this visitor's microphone was on. */
    micSeconds: number;
    /** Seconds times the voices received: what voice costs to carry. */
    streamSeconds: number;
};
export type DownloadsWindow = {
    kind: "downloads";
    /** The game's own frame, or the page fetching for it. */
    by: "frame" | "page";
} & DownloadTotals;
export type UsageWindow = MatchTrafficWindow | VoiceWindow | DownloadsWindow;

/** Share of visits whose usage is sent. */
export const USAGE_SAMPLE_RATE = 0.2;
const STEP_MS = 5000;
const WINDOW_SECONDS = 60;
const MAX_VOICE_WINDOWS = 60;
const MAX_FRAME_DOWNLOADS = 20;

/** A frame's `downloads` report, bounded; null when it makes no sense. */
export function readDownloads(value: any): DownloadTotals | null {
    const totals = { ...NO_DOWNLOADS };
    for (const key of Object.keys(totals) as (keyof DownloadTotals)[]) {
        const n = value?.[key];
        const max = key.endsWith("Bytes") ? 4e9 : 1e5;
        if (!Number.isFinite(n) || n < 0 || n > max) return null;
        totals[key] = Math.round(n);
    }
    if (
        !totals.files ||
        totals.cached + totals.unseen > totals.files ||
        totals.cdnBytes + totals.originBytes > totals.networkBytes
    )
        return null;
    return totals;
}

export type VoiceUse = { heard: number; mic: boolean };

export function createGameUsage({
    send,
    frameSrc,
    now = () => performance.now(),
    target = globalThis as Parameters<typeof watchDownloads>[0],
}: {
    send(window: UsageWindow): void;
    /** Where the game's frame loads from: the page counts files beside it. */
    frameSrc(): string | undefined;
    now?: () => number;
    target?: Parameters<typeof watchDownloads>[0];
}) {
    const traffic = new MatchTraffic(send, now);
    let voice: (() => VoiceUse) | null = null;
    let used = { seconds: 0, mic: 0, streams: 0 };
    let voiceWindows = 0;
    let frameReports = 0;
    let at = now();
    const folder = () => frameSrc()?.replace(/[^/]*$/, "") || null;
    const page = watchDownloads(target, (url) => {
        const base = folder();
        return !!base && url.startsWith(base);
    });

    function step() {
        const time = now();
        const seconds = Math.min(time - at, 2 * STEP_MS) / 1000;
        at = time;
        const { heard = 0, mic = false } = voice?.() ?? {};
        if (heard || mic) used.seconds += seconds;
        if (mic) used.mic += seconds;
        used.streams += seconds * Math.min(64, heard);
        if (used.seconds >= WINDOW_SECONDS) flushVoice();
    }
    function flushVoice() {
        const { seconds, mic, streams } = used;
        if (Math.round(seconds) < 1 || voiceWindows >= MAX_VOICE_WINDOWS)
            return;
        voiceWindows++;
        used = { seconds: 0, mic: 0, streams: 0 };
        send({
            kind: "voice",
            seconds: Math.round(seconds),
            micSeconds: Math.round(mic),
            streamSeconds: Math.round(streams),
        });
    }
    function flush() {
        step();
        flushVoice();
        traffic.flush();
        const totals = page.take();
        if (totals) send({ kind: "downloads", by: "page", ...totals });
    }
    const timer = setInterval(step, STEP_MS);

    return {
        traffic,
        /** What the room's voice is doing, read now and then. Null: no room. */
        voice(read: (() => VoiceUse) | null) {
            step();
            voice = read;
        },
        /** A `downloads` report from the game's frame. */
        downloads(value: unknown) {
            const totals = readDownloads(value);
            if (!totals || frameReports >= MAX_FRAME_DOWNLOADS) return;
            frameReports++;
            send({ kind: "downloads", by: "frame", ...totals });
        },
        /** The page is being hidden or left: say what there is to say. */
        flush,
        dispose() {
            flush();
            clearInterval(timer);
            page.stop();
            traffic.dispose();
        },
    };
}
export type GameUsage = ReturnType<typeof createGameUsage>;
