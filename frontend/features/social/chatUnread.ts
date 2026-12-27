import { useSyncExternalStore } from "react";

/**
 * Whether something came in that the visitor hasn't seen, for a chat whose
 * button is drawn elsewhere on the page: a space's conversation is part of
 * its engine's page, its button stands in Oncyber's frame around it.
 */
let unread = false;
const listeners = new Set<() => void>();

export function setChatUnread(now: boolean) {
    if (unread === now) return;
    unread = now;
    listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
};

export const useChatUnread = () =>
    useSyncExternalStore(
        subscribe,
        () => unread,
        () => false
    );
