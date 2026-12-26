import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { UserContext } from "@components/context/UserContext";
import type {
    GameReview,
    RatingSummary,
    ReviewAction,
    ReviewOrder,
    ReviewsPage,
} from "./types";

type Failure =
    | "load"
    | "more"
    | "refresh"
    | "auth"
    | "conflict"
    | "limit"
    | "save";

function appendPage(previous: ReviewsPage, next: ReviewsPage) {
    const reviews = new Map(
        previous.reviews.map((review) => [review.id, review])
    );
    for (const review of next.reviews) reviews.set(review.id, review);
    return { ...next, reviews: Array.from(reviews.values()) };
}

function replaceReview(page: ReviewsPage, item: GameReview) {
    // A thread can be on a later page. Preserve its place and the page cursor.
    return {
        ...page,
        own: page.own?.id === item.id ? item : page.own,
        reviews: page.reviews.map((r) => (r.id === item.id ? item : r)),
    };
}

export function useGameReviews(
    game: string,
    onSummary: (summary: RatingSummary) => void
) {
    const { user, isSignedIn } = useContext(UserContext);
    const account = isSignedIn ? user?.id : "";
    const session = useMemo(() => ({ game, account }), [game, account]);
    const [sort, setOrder] = useState<ReviewOrder>("helpful");
    const [data, setData] = useState<{
        session: typeof session;
        page: ReviewsPage;
    }>();
    const page = data?.session === session ? data.page : undefined;
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<Failure>();
    const active = useRef<AbortController>(null);
    const endpoint = "/api/games/reviews?game=" + encodeURIComponent(game);

    async function read(
        order: ReviewOrder,
        cursor?: string,
        afterSave = false
    ) {
        const controller = new AbortController();
        const { signal } = controller;
        active.current = controller;
        setLoading(true);
        setError(undefined);
        const query = new URLSearchParams({ sort: order });
        if (cursor) query.set("cursor", cursor);
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const response = await fetch(endpoint + "&" + query, {
                signal,
                cache: "no-store",
            });
            if (!response.ok) throw new Error();
            const result: ReviewsPage = await response.json();
            if (!result.summary || !Array.isArray(result.reviews))
                throw new Error();
            if (active.current !== controller) return;
            setData({
                session,
                page: cursor ? appendPage(page, result) : result,
            });
            setOrder(order);
            onSummary(result.summary);
        } catch {
            if (active.current === controller) {
                setError(afterSave ? "refresh" : cursor ? "more" : "load");
            }
        } finally {
            clearTimeout(timeout);
            if (active.current === controller) {
                active.current = null;
                setLoading(false);
            }
        }
    }

    useEffect(() => {
        setSaving(false);
        void read(sort);
        return () => {
            active.current?.abort();
            active.current = null;
        };
    }, [session]);

    async function submit(action: ReviewAction): Promise<boolean> {
        if (active.current || !page?.canWrite) return false;
        const controller = new AbortController();
        active.current = controller;
        setSaving(true);
        setError(undefined);
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
            const response = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(action),
                signal: controller.signal,
            });
            if (active.current !== controller) return false;
            if (!response.ok) {
                const status = response.status;
                setError(
                    status === 401
                        ? "auth"
                        : status === 429
                        ? "limit"
                        : status === 409 || status === 404
                        ? "conflict"
                        : "save"
                );
                return false;
            }
            const result: { ok: boolean; review?: GameReview } =
                await response.json();
            if (active.current !== controller) return false;
            if (!result.ok) throw new Error();
            if (result.review) {
                setData({ session, page: replaceReview(page, result.review) });
            } else {
                // Already accepted. A failed refresh must not resend the write.
                setSaving(false);
                await read(sort, undefined, true);
            }
            return true;
        } catch {
            if (active.current === controller) setError("save");
            return false;
        } finally {
            clearTimeout(timeout);
            if (active.current === controller) {
                active.current = null;
                setSaving(false);
            }
        }
    }

    function more() {
        if (!active.current && page?.next) void read(sort, page.next);
    }
    function setSort(order: ReviewOrder) {
        if (!active.current && order !== sort) void read(order);
    }
    function retry() {
        if (error === "more") more();
        else if (!active.current) void read(sort);
    }
    return { page, loading, saving, error, sort, setSort, more, retry, submit };
}
