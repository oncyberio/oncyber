import type { GameHealthEvent } from "./gameHealth";

// The dev branch has a game-only public ingest token. Do not turn on general
// page tracking, replay or identity stitching for the rest of a preview.
export function previewHealthEnabled() {
    return (
        process.env.NEXT_PUBLIC_VERCEL_ENV === "preview" &&
        process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF === "dev" &&
        !!process.env.NEXT_PUBLIC_GAME_HEALTH_KEY
    );
}

/** The commit this page was built from; events carry it as their build. */
export const siteBuild = () =>
    process.env.NEXT_PUBLIC_GAME_HEALTH_BUILD ||
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ||
    "unknown";
// Public branch-specific game builds on the designated dev site (e.g.
// Luna's isolated dev park) are useful QA visits. Private version previews
// must never emit field health, and other branch sites stay excluded.
export function fieldHealthGame(
    game: string,
    privatePreview: boolean,
    branchRoom: boolean
) {
    return privatePreview || (branchRoom && !previewHealthEnabled())
        ? null
        : game;
}

export function capturePreviewHealth(event: GameHealthEvent, visit: string) {
    if (!previewHealthEnabled()) return;
    // A sandboxed game's exception can contain anything, including player
    // input. Only report the failure category in the preview.
    const safe =
        event.kind === "error" || event.kind === "stage-failed"
            ? { ...event, message: "Details withheld", where: "" }
            : event;
    capturePreviewEvent(
        "game health",
        { ...safe, gameBuild: siteBuild() },
        visit
    );
}

/** One event from the dev preview, for a sender that checked it holds nothing
 * about anyone. */
export function capturePreviewEvent(
    event: string,
    properties: object,
    visit: string
) {
    if (!previewHealthEnabled()) return;
    // PostHog capture via the same-origin rewrite. A fresh random identifier
    // groups this visit's windows without sending a URL, account or room id.
    void fetch("/ingest/i/v0/e", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true,
        body: JSON.stringify({
            api_key: process.env.NEXT_PUBLIC_GAME_HEALTH_KEY,
            event,
            properties: {
                ...properties,
                gameEnvironment: "dev",
                gameBuild: siteBuild(),
                distinct_id: visit,
                $process_person_profile: false,
                $geoip_disable: true,
                $ip: null,
            },
        }),
    }).catch(() => {});
}
