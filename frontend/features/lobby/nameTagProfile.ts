/**
 * What the lobby's person sidebar opens on after a click or tap on a name
 * tag. Signed-in visitors open their profile (the tag shows their
 * username); guests, you included, open a guest view instead.
 */
export type NameTagProfile = {
    id: string;
    name: string;
    avatar?: string;
    guest?: "self" | "visitor";
};

/** lobbyDisplayName's name for someone without a username. */
const GUEST_NAME = /^Guest [0-9A-Z]{1,8}$/;

export function nameTagProfile(
    id: string,
    {
        self,
        players,
    }: {
        /** This visitor: their username when signed in, and tag picture. */
        self: { username?: string; avatar?: string; name?: string };
        players: readonly { id: string; name?: string; avatar?: string }[];
    }
): NameTagProfile | null {
    if (id === "self") {
        const username = self.username?.trim();
        if (username)
            return { id: username, name: `@${username}`, avatar: self.avatar };
        return {
            id: "guest:self",
            name: self.name?.trim() || "Guest",
            avatar: self.avatar || undefined,
            guest: "self",
        };
    }
    const person = players.find((player) => player.id === id);
    if (!person) return null;
    const name = person.name?.trim() || "";
    if (!name || GUEST_NAME.test(name))
        return {
            id: `guest:${id}`,
            name: name || "Guest",
            avatar: person.avatar || undefined,
            guest: "visitor",
        };
    return { id: name, name: `@${name}`, avatar: person.avatar || undefined };
}
