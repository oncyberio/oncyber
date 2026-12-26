import { useEffect, useState } from "react";
import {
    NoActivity,
    SteadyActivity,
    fetchGamesActivity,
    type GamesActivity,
} from "./gameActivity";

export type { GameActivity, GamesActivity } from "./gameActivity";

export const ACTIVITY_POLL_MS = 15_000;
/** The longest wait between tries while the server doesn't answer. */
export const ACTIVITY_RETRY_MAX_MS = 4 * 60_000;
/** Counts older than this are no longer "now". */
export const ACTIVITY_STALE_MS = 60_000;

/**
 * What is live in every game, by game id, while `enabled` and the page is
 * in view: about every 15 seconds, less often while the server fails. Null
 * while unknown, on an older server too, so the page says nothing rather
 * than "0".
 */
export function useGameActivity(enabled = true): GamesActivity | null {
    const [activity, setActivity] = useState<GamesActivity | null>(null);
    useEffect(() => {
        if (!enabled || typeof fetch !== "function") return;
        const steady = new SteadyActivity();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let asking: AbortController | null = null;
        let failures = 0;
        let nextAt = 0;
        let freshAt = 0;
        const plan = () => {
            clearTimeout(timer);
            if (document.hidden) return;
            timer = setTimeout(ask, Math.max(0, nextAt - Date.now()));
        };
        const ask = async () => {
            if (asking) return;
            const own = (asking = new AbortController());
            const late = setTimeout(() => own.abort(), 8000);
            try {
                const counts = await fetchGamesActivity(own.signal);
                if (asking !== own) return;
                failures = 0;
                freshAt = Date.now();
                setActivity(steady.next(counts));
            } catch (error) {
                if (asking !== own) return;
                failures = error instanceof NoActivity ? 5 : failures + 1;
                if (Date.now() - freshAt > ACTIVITY_STALE_MS) setActivity(null);
            } finally {
                clearTimeout(late);
                if (asking === own) {
                    asking = null;
                    nextAt =
                        Date.now() +
                        Math.min(
                            ACTIVITY_RETRY_MAX_MS,
                            ACTIVITY_POLL_MS * 2 ** failures
                        );
                    plan();
                }
            }
        };
        const seen = () => {
            // Back after a while: what was on screen is no longer now.
            if (!document.hidden && Date.now() - freshAt > ACTIVITY_STALE_MS)
                setActivity(null);
            plan();
        };
        plan();
        document.addEventListener("visibilitychange", seen);
        return () => {
            clearTimeout(timer);
            const own = asking;
            asking = null;
            own?.abort();
            document.removeEventListener("visibilitychange", seen);
        };
    }, [enabled]);
    return enabled ? activity : null;
}
