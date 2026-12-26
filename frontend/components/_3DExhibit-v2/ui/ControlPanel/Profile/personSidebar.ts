import {
    guestName,
    isGuestId,
    isGuestName,
    shownName,
} from "@utils/guestIdentity";

/** A visitor picked from the people list, the chat or a name tag. */
export interface SelectedVisitor {
    userId?: string;
    userData?: { walletId?: string; username?: string; avatar?: string };
    /** Picked from this visitor's own name tag. */
    self?: boolean;
}

export interface WorldVisitor {
    userId?: string;
    sessionId?: string;
    userData?: { username?: string };
}

/** What the person sidebar opens on. A guest has no profile to fetch. */
export interface VisitorProfile {
    id: string;
    name: string;
    avatar?: string;
    guest?: "self" | "visitor";
}

const WALLET = /^0x[0-9a-f]{40}$/i;

/** A visitor without an account (utils/guestIdentity). */
export function isGuestVisitor({ userId, userData = {} }: SelectedVisitor) {
    const { walletId, username } = userData;
    if (isGuestId(userId) || isGuestId(walletId)) return true;
    return !walletId && (!username || isGuestName(username));
}

/**
 * What the person sidebar opens on. Usernames read better in the title; a
 * wallet stands in when the visitor has none. A guest opens under the name
 * on their tag. Null when there is nobody.
 */
export function visitorProfile(
    visitor: SelectedVisitor | null | undefined
): VisitorProfile | null {
    if (!visitor) return null;
    const data = visitor.userData || {};
    if (isGuestVisitor(visitor)) {
        const id = visitor.userId || data.username || "";
        if (!id && !visitor.self) return null;
        return {
            id: `guest:${id || "self"}`,
            name: data.username
                ? shownName(data.username)
                : guestName(visitor.userId || ""),
            avatar: data.avatar || undefined,
            guest: visitor.self ? "self" : "visitor",
        };
    }
    const wallet = data.walletId || "";
    const username =
        data.username && data.username !== wallet ? data.username : "";
    const id = username || wallet;
    if (!id) return null;
    return {
        id,
        name: username
            ? `@${username}`
            : WALLET.test(wallet)
            ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}`
            : wallet,
        avatar: data.avatar || undefined,
    };
}

/**
 * The visitor's live session in this world, if they are here and not the
 * viewer. Teleport is only offered when this finds someone.
 */
export function visitorInWorld(
    visitor: SelectedVisitor | null | undefined,
    present: WorldVisitor[],
    viewerId?: string
): WorldVisitor | null {
    if (!visitor?.userId || visitor.userId === viewerId) return null;
    return (
        present.find(
            (item) => item?.userId === visitor.userId && item.sessionId
        ) || null
    );
}
