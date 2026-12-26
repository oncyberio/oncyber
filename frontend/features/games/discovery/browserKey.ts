/**
 * A key this browser sends when it joins a game's room, so two tabs of one
 * person count as one in the public head count (multiplayer/src/rooms/cyber/
 * match/activity.ts). It is random, says nothing about who they are, is
 * never shown to anyone in the room, and is thrown away each day.
 */
const NAME = "oncyber:games:browser";

type Store = Pick<Storage, "getItem" | "setItem">;
const browserStore = (): Store | null => {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
};

/** The day's key, or undefined where storage or randomness is blocked. */
export function browserKey(
    store: Store | null = browserStore(),
    now = new Date()
): string | undefined {
    const day = now.toISOString().slice(0, 10);
    try {
        const [saved, key] = (store?.getItem(NAME) ?? "").split(" ");
        if (saved === day && /^[0-9a-f]{32}$/.test(key)) return key;
        const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
        const next = Array.from(bytes, (b) =>
            b.toString(16).padStart(2, "0")
        ).join("");
        // Without storage each tab would make its own: say nothing instead.
        if (!store) return undefined;
        store.setItem(NAME, `${day} ${next}`);
        return next;
    } catch {
        return undefined;
    }
}
