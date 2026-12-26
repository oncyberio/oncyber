import { useEffect, useRef, useSyncExternalStore } from "react";
import { insideFrame, partyStore } from "./partyStore";

/**
 * The visitor's party, as any page asks for it: Home, a game, a lobby.
 *
 * A party is one group on the lobby server (multiplayer/src/world/groups.ts).
 * The page holds one connection to it, and that connection is kept from page
 * to page (partyStore.ts), so walking into a game, on to another and back
 * Home never costs anyone their place.
 */
export interface PartyPerson {
    id: string;
    name: string;
    avatar: string;
    vrmUrl: string;
    scale: number;
    self: boolean;
    leader: boolean;
    ready: boolean;
    /** Their connection dropped; their place is kept while they reconnect. */
    away: boolean;
    /** They are in the game the party is playing. */
    playing: boolean;
}
export interface PartyDestination {
    id: string;
    title: string;
    href: string;
}
export type PartyReturn = "home" | "lobby";
/** The game the leader took the party to. */
export interface PartyPlay {
    id: string;
    destination: PartyDestination;
    /** Where this member joins the others: the game in the party's own room. */
    href: string;
    /** How many of the party are in it now. */
    players: number;
    /** This visitor is one of them. */
    joined: boolean;
}
export interface PartyView {
    id: string;
    name: string;
    joinCode: string;
    /** This visitor leads the party. */
    leader: boolean;
    /** In the order they joined, the visitor included. */
    members: PartyPerson[];
    play: PartyPlay | null;
    /** Ephemeral shelf selection, sent by the leader to the rest of Home. */
    previewCardId?: string;
}
export interface PartyInvite {
    id: string;
    partyId: string;
    partyName: string;
    from: { id: string; name: string; avatar: string };
}
export type PartyStatus = "idle" | "connecting" | "connected" | "offline";
export interface PartyLine {
    view: PartyView | null;
    invites: PartyInvite[];
    status: PartyStatus;
    /** This lobby has parties at all. True until a connection says it has not. */
    supported: boolean;
    /** It can also keep them across games: ready, leader, playing together. */
    lasting: boolean;
    /** The most people a party holds. */
    limit: number;
    /** Resolves with the party's id. Opens the connection when there is none. */
    create(name?: string): Promise<string>;
    joinByCode(code: string): Promise<void>;
    answer(inviteId: string, accepted: boolean): Promise<void>;
    invite(personId: string): Promise<void>;
    leave(): Promise<void>;
    setReady(ready: boolean): Promise<void>;
    /** The leader hands the party to someone else in it. */
    makeLeader(personId: string): Promise<void>;
    /**
     * The leader takes everyone to a game. Every member's page, the leader's
     * included, then goes there by itself (PartyCompanion.tsx).
     */
    play(destination: PartyDestination): Promise<void>;
}

/** The party, or null where a page has none (inside a lobby's own frame). */
export function usePartyLine(): PartyLine | null {
    const store = partyStore();
    return useSyncExternalStore(
        store.subscribe,
        () => (insideFrame() ? null : store.read()),
        () => null
    );
}

/** The leader starts their normal exit locally. Only followers are called. */
export function returnWithParty(target: PartyReturn): boolean {
    return !insideFrame() && partyStore().returnWithParty(target);
}

type ReturnHandler = (target: PartyReturn) => void | boolean;
let returnFromPage: ReturnHandler | undefined;

/** Games and entered lobby destinations have a staged exit of their own. */
export function usePartyReturn(leave: ReturnHandler) {
    const latest = useRef(leave);
    latest.current = leave;
    useEffect(() => {
        if (insideFrame()) return;
        const handle: ReturnHandler = (target) => latest.current(target);
        returnFromPage = handle;
        return () => {
            if (returnFromPage === handle) returnFromPage = undefined;
        };
    }, []);
}

export function followPartyReturn(target: PartyReturn): boolean {
    return !!returnFromPage && returnFromPage(target) !== false;
}
