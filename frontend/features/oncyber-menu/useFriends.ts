import { useCallback, useEffect, useState } from "react";

export interface Friend {
    uid: string;
    name: string;
    online?: boolean;
}
/**
 * "none": this site keeps no friends (its service isn't set up), so the
 * menu doesn't speak of them. "signed-out": they belong to an account.
 */
export type FriendsState =
    | "loading"
    | "ready"
    | "signed-out"
    | "none"
    | "failed";

/**
 * The visitor's friends, read once each time they are looked at. The site
 * itself says whose they are, or that nobody is signed in.
 */
export function useFriends() {
    const [friends, setFriends] = useState<Friend[]>([]);
    const [requests, setRequests] = useState(0);
    const [state, setState] = useState<FriendsState>("loading");
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        const abort = new AbortController();
        setState("loading");
        void (async () => {
            try {
                const response = await fetch("/api/social", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ operation: "snapshot" }),
                    signal: abort.signal,
                });
                if (response.status === 401) return setState("signed-out");
                const answer = await response.json();
                if (abort.signal.aborted) return;
                if (answer?.error === "SOCIAL_NOT_CONFIGURED")
                    return setState("none");
                if (!response.ok) throw new Error("FRIENDS_FAILED");
                const list: Friend[] = Array.isArray(answer?.friends)
                    ? answer.friends
                    : [];
                // Who is here to play with first.
                setFriends(
                    [...list].sort(
                        (a, b) =>
                            Number(!!b.online) - Number(!!a.online) ||
                            String(a.name).localeCompare(String(b.name))
                    )
                );
                setRequests(answer?.incoming?.length || 0);
                setState("ready");
            } catch {
                if (!abort.signal.aborted) setState("failed");
            }
        })();
        return () => abort.abort();
    }, [attempt]);
    const load = useCallback(() => setAttempt((count) => count + 1), []);
    return { friends, requests, state, load };
}
