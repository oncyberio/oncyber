/**
 * The visitor's party, as any page asks for it.
 *
 * Placeholder: the party itself is built elsewhere and replaces this file.
 * Until then nobody has a party, and what needs one stays hidden.
 */
export interface PartyView {
    id: string;
    name: string;
    joinCode: string;
    leader: boolean;
    members: {
        id: string;
        name: string;
        avatar: string;
        self: boolean;
        leader: boolean;
        ready: boolean;
    }[];
}
export interface PartyLine {
    view: PartyView | null;
    supported: boolean;
    /** Resolves with the party's id. */
    create(name?: string): Promise<string>;
    joinByCode(code: string): Promise<void>;
    play(destination: {
        id: string;
        title: string;
        href: string;
    }): Promise<void>;
}

export function usePartyLine(): PartyLine | null {
    return null;
}
