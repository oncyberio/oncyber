import { useContext, useEffect, useRef, useState } from "react";
import { UserContext } from "@components/context/UserContext";

/** A public account, never a lobby session, presence or chat recipient. */
export interface FriendSuggestion {
    uid: string;
    name: string;
    avatar: string;
    state: "profile" | "available" | "sending" | "sent" | "failed";
}

export interface FriendSuggestions {
    people: FriendSuggestion[];
    guest: boolean;
    add(uid: string): Promise<void>;
}

const endpoint = "/api/social/suggestions";

/** Shared by Home's conversation picker and party sidebar. */
export function useFriendSuggestions(enabled = true): FriendSuggestions {
    const { user, isSignedIn } = useContext(UserContext);
    const account = isSignedIn ? user?.id : "";
    const guest = !account;
    const [list, setList] = useState<{
        account: string;
        signal: AbortSignal;
        people: FriendSuggestion[];
    }>();
    const pending = useRef(new Set<string>());

    useEffect(() => {
        setList(undefined);
        if (!enabled || typeof fetch !== "function") return;
        const controller = new AbortController();
        const { signal } = controller;
        void (async () => {
            try {
                const response = await fetch(endpoint, { signal });
                if (!response.ok) return;
                const result = await response.json();
                if (signal.aborted || result.guest !== guest) return;
                setList({
                    account,
                    signal,
                    people: result.people.map(({ uid, name, avatar }) => ({
                        uid,
                        name,
                        avatar,
                        state: result.canRequest ? "available" : "profile",
                    })),
                });
            } catch {
                // A missing suggestion must never interrupt the conversation.
            }
        })();
        return () => {
            controller.abort();
            pending.current.clear();
        };
    }, [enabled, account, guest]);

    const people =
        enabled && list && list.account === account ? list.people : [];
    async function add(uid: string) {
        const signal = list?.signal;
        if (guest || !signal || signal.aborted || pending.current.has(uid))
            return;
        const person = people.find((p) => p.uid === uid);
        if (person?.state !== "available" && person?.state !== "failed") return;
        function update(state: FriendSuggestion["state"] | null) {
            if (signal.aborted) return;
            setList((current) =>
                current?.signal === signal
                    ? {
                          ...current,
                          people:
                              state === null
                                  ? current.people.filter(
                                        (row) => row.uid !== uid
                                    )
                                  : current.people.map((row) =>
                                        row.uid === uid
                                            ? { ...row, state }
                                            : row
                                    ),
                      }
                    : current
            );
        }
        pending.current.add(uid);
        update("sending");
        try {
            const response = await fetch(endpoint, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ uid }),
                signal,
            });
            // The profile or relationship changed while the picker was open.
            if (response.status === 409) return update(null);
            if (response.ok) {
                const result = await response.json();
                if (result.ok && result.status === "pending")
                    return update("sent");
            }
        } catch {
            // A retry still requires a separate click.
        }
        if (!signal.aborted) pending.current.delete(uid);
        update("failed");
    }
    return { people, guest, add };
}
