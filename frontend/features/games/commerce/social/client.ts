import type { LedgerInput, LedgerResult } from "./ledger";
export type Operation = LedgerInput | { action: "tempo"; cents: number };
export type ResponseData = {
    state: LedgerResult;
    canSponsor?: boolean;
    challenge?: boolean;
    tempo?: boolean;
    playerRef?: string;
    ticket?: string;
    peerLabel?: string;
    expires?: number;
    destination?: string;
    transfer?: { sender: string; recipient: string; id: string; cents: number };
};
export type Site = { game: string; release: string; branch: boolean };
export async function callHost(
    site: Site,
    body: Record<string, unknown>,
    signal: AbortSignal
): Promise<ResponseData> {
    const response = await fetch("/api/commerce/social", {
        mode: "same-origin",
        credentials: "same-origin",
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal,
        headers: { "Content-Type": "application/json", "X-OC-Social": "1" },
        body: JSON.stringify({ ...site, ...body }),
    });
    if (!response.ok) {
        const code = await response.json().catch(() => null);
        throw Error(code?.error || "unavailable");
    }
    return response.json();
}
export const errors: Record<string, string> = {
    expired:
        "This review expired or another tab opened a checkout. Review again.",
    wallet: "Both players need to link a Privy game wallet today.",
    peer: "Check that you’re both signed in, in the same room and accepting gifts.",
    funds: "You need more test credits for this.",
    daily: "You’ve reached your daily spending limit.",
    claimed: "This prize has already been claimed.",
    duplicate: "This request was already processed. Check your activity.",
    frozen: "Your game wallet is frozen.",
    limit: "Check your balance and remaining daily limit.",
    limited: "Please wait a moment before trying again.",
    owned: "This item is already owned.",
    pool: "This game’s reward pool is empty.",
    goal: "This shared goal has already been reached.",
    changed: "The offer changed. Reload to see the latest price.",
    unavailable: "This feature isn’t available right now.",
};
