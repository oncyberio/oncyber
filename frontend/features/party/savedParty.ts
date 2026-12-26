import type { PartyView } from "./partyLine";

/**
 * A party between two pages: the seat its connection held, and the party as
 * it was last seen. The tab keeps it only while no page is showing. A page
 * takes it as it starts, so that a copied tab never takes someone's seat.
 */
export interface SavedParty {
    /** Whose it is: an account or a guest (utils/guestIdentity). */
    owner: string;
    seat?: string;
    view: PartyView;
    /** Last confirmed launch support while reconnecting this same party. */
    lasting?: boolean;
    /** The last game this tab was taken to, or chose not to follow. */
    answered?: string;
    at: number;
}

const KEY = "oncyber:party";
/** The lobby keeps a place for five minutes. After that, the link still works. */
export const SAVED_PARTY_MS = 30 * 60_000;

const tab = (): Storage | null => {
    try {
        return typeof window === "undefined" ? null : window.sessionStorage;
    } catch {
        return null;
    }
};

export function saveParty(party: SavedParty) {
    try {
        tab()?.setItem(KEY, JSON.stringify(party));
    } catch {
        // Storage is full or blocked: the party's link still works.
    }
}

export function forgetSavedParty() {
    try {
        tab()?.removeItem(KEY);
    } catch {}
}

export function takeSavedParty(now = Date.now()): SavedParty | null {
    try {
        const saved = JSON.parse(tab()?.getItem(KEY) || "null");
        forgetSavedParty();
        const { owner, seat, view, at, answered } = saved ?? {};
        if (
            typeof owner !== "string" ||
            !Number.isFinite(at) ||
            now < at ||
            now - at > SAVED_PARTY_MS ||
            typeof view?.id !== "string" ||
            typeof view.name !== "string" ||
            typeof view.joinCode !== "string" ||
            !Array.isArray(view.members)
        )
            return null;
        return {
            owner,
            view,
            at,
            ...(saved.lasting === true ? { lasting: true } : {}),
            ...(typeof seat === "string" ? { seat } : {}),
            ...(typeof answered === "string" ? { answered } : {}),
        };
    } catch {
        return null;
    }
}
