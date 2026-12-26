import { useEffect, useRef, useState } from "react";
import type { PartyLine } from "@features/party/partyLine";
import { copyLink } from "@features/party-ui/copyLink";
import { partyInviteHref } from "@features/party-ui/partyLinks";

/** A party that hasn't answered after this long isn't coming. */
const CREATE_MS = 10_000;
const COPIED_MS = 2_000;

/** "manual": the browser would not copy, so the link is shown to copy. */
export type InviteState = "" | "making" | "copied" | "manual" | "failed";

/**
 * Starting a party and copying its invite link. With no party yet, the
 * same press starts one.
 */
export function usePartyInvite(line: PartyLine | null) {
    const [state, setState] = useState<InviteState>("");
    const code = line?.view?.joinCode || "";
    const href = code ? partyInviteHref(code) : "";
    // The code comes with the party's own view, a moment after `create`.
    const waiting = useRef<((code: string) => void) | null>(null);
    useEffect(() => {
        if (!code) return;
        waiting.current?.(code);
        waiting.current = null;
    }, [code]);
    const made = (): Promise<string> =>
        code
            ? Promise.resolve(code)
            : new Promise((resolve, reject) => {
                  const timer = setTimeout(
                      () => reject(new Error("PARTY_TIMEOUT")),
                      CREATE_MS
                  );
                  waiting.current = (code) => {
                      clearTimeout(timer);
                      resolve(code);
                  };
                  line.create().catch(reject);
              });
    useEffect(() => {
        if (state !== "copied") return;
        const timer = setTimeout(() => setState(""), COPIED_MS);
        return () => clearTimeout(timer);
    }, [state]);
    return {
        state,
        href,
        /** Starts a party. Its view follows by itself. */
        async start() {
            if (!line || state === "making") return;
            setState("making");
            try {
                await made();
                setState("");
            } catch {
                setState("failed");
            }
        },
        async copy() {
            if (!line || state === "making") return;
            if (!code) setState("making");
            const link = code
                ? href
                : made().then((made) => partyInviteHref(made));
            // Called during the press, before anything is waited for.
            const copying = copyLink(link).then(
                () => true,
                () => false
            );
            try {
                await link;
            } catch {
                return setState("failed");
            }
            setState((await copying) ? "copied" : "manual");
        },
    };
}
export type PartyInviteLink = ReturnType<typeof usePartyInvite>;
