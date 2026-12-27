import { useContext, useEffect, useSyncExternalStore } from "react";
import { UserContext } from "@components/context/UserContext";

/** A friend who is on Oncyber right now, here or in another place. */
export interface FriendOnline {
    id: string;
    name: string;
    avatar?: string;
}

/** Read again this often, while somebody looks. */
export const FRIENDS_EVERY_MS = 90_000;

const nobody: FriendOnline[] = [];
let people = nobody;
/** Whose friends they are. */
let account = "";
let request: AbortController | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function show(next: FriendOnline[]) {
    people = next;
    listeners.forEach((listener) => listener());
}

function stop() {
    clearTimeout(timer);
    request?.abort();
    request = undefined;
}

async function read() {
    if (
        !account ||
        !listeners.size ||
        request ||
        document.visibilityState === "hidden"
    )
        return;
    const own = (request = new AbortController());
    let none = false;
    try {
        const response = await fetch("/api/social/online", {
            signal: own.signal,
        });
        const answer = response.ok ? await response.json() : null;
        // A new visit can be to the very same account. Only this request
        // may publish a result or schedule the next one.
        if (request === own && answer) {
            none = !!answer.none;
            show(Array.isArray(answer.people) ? answer.people : nobody);
        }
    } catch {
        // A transient error keeps the last good result until the next turn.
    } finally {
        if (request === own) {
            request = undefined;
            if (!none) timer = setTimeout(read, FRIENDS_EVERY_MS);
        }
    }
}

function visibility() {
    if (document.visibilityState === "hidden") stop();
    else {
        clearTimeout(timer);
        void read();
    }
}

function follow(next: string) {
    if (next === account) return;
    stop();
    account = next;
    show(nobody);
    if (account) void read();
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1)
        document.addEventListener("visibilitychange", visibility);
    return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        document.removeEventListener("visibilitychange", visibility);
        follow("");
    };
};

/**
 * The visitor's friends who are online, for the chat's bubble: read once in
 * a while for all who show them, and only for somebody signed in.
 */
export function useFriendsOnline(): FriendOnline[] {
    const { user, isSignedIn } = useContext(UserContext);
    const id = isSignedIn && user?.id ? String(user.id) : "";
    const now = useSyncExternalStore(
        subscribe,
        () => (id && id === account ? people : nobody),
        () => nobody
    );
    useEffect(() => follow(id), [id]);
    return now;
}
