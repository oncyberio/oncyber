import { useCallback, useEffect, useState } from "react";
import type { RatingSummary } from "./types";

type Ratings = Record<string, RatingSummary>;

/** One public read for the whole shelf. A newer detail view always wins. */
export function useGameRatings(enabled: boolean) {
    const [ratings, setRatings] = useState<Ratings>({});
    useEffect(() => {
        if (!enabled || typeof fetch !== "function") return;
        const controller = new AbortController();
        const { signal } = controller;
        const timeout = setTimeout(() => controller.abort(), 8000);
        void (async () => {
            try {
                const response = await fetch("/api/games/reviews", { signal });
                if (!response.ok) return;
                const { ratings: initial } = await response.json();
                if (initial && !signal.aborted) {
                    setRatings((latest) => ({ ...initial, ...latest }));
                }
            } catch {
                // Opening the game doesn't depend on the ratings service.
            } finally {
                clearTimeout(timeout);
            }
        })();
        return () => {
            clearTimeout(timeout);
            controller.abort();
        };
    }, [enabled]);
    const updateRating = useCallback((game: string, summary: RatingSummary) => {
        setRatings((scores) => ({ ...scores, [game]: summary }));
    }, []);
    return { ratings, updateRating };
}
