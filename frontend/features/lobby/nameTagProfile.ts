import {
    visitorProfile,
    type SelectedVisitor,
    type VisitorProfile,
} from "@components/_3DExhibit-v2/ui/ControlPanel/Profile/personSidebar";

/**
 * What the lobby's person sidebar opens on after a click or tap on a name
 * tag, as in a space. The lobby knows other visitors by the name and
 * picture on their tag only.
 */
export function nameTagProfile(
    id: string,
    {
        self,
        players,
    }: {
        /** This visitor: their account when signed in, or their guest. */
        self: SelectedVisitor;
        players: readonly { id: string; name?: string; avatar?: string }[];
    }
): VisitorProfile | null {
    if (id === "self") return visitorProfile({ ...self, self: true });
    const person = players.find((player) => player.id === id);
    if (!person) return null;
    return visitorProfile({
        userId: person.id,
        userData: { username: person.name?.trim(), avatar: person.avatar },
    });
}
