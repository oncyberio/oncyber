import type { ConversationSocial } from "@features/lobby/LobbyChat";

import catalogue from "@3/three/factory/player/vrms.json";
import {
    LOBBY_GUEST_PORTRAIT,
    lobbyPortraitUrl,
} from "@features/lobby/lobbyIdentity";

const portraits = new Map(
    Object.values(catalogue).map((item) => [item.url, item.image])
);
/** Prefer the profile photo, then the known outfit worn by this guest.
 * Never infer an image URL from an arbitrary model or assign a random face. */
export function chatPortrait(person?: { avatar?: string; vrmUrl?: string }) {
    if (!person) return undefined;
    const { avatar, vrmUrl } = person;
    if (
        avatar &&
        avatar !== "/favicon.ico" &&
        lobbyPortraitUrl(avatar) !== LOBBY_GUEST_PORTRAIT
    )
        return avatar;
    if (vrmUrl) return portraits.get(vrmUrl);
    if (avatar === LOBBY_GUEST_PORTRAIT) return avatar;
    return undefined;
}

/** Count includes the visitor. Only confirmed peers may supply a portrait. */
export interface ChatPresence {
    count: number;
    faces: Array<{ id: string; name: string; avatar?: string }>;
}

export function chatPresence(
    social: Pick<ConversationSocial, "players" | "sessionId" | "status">,
    count: number,
    /** How many faces there is room for. */
    most = 2
): ChatPresence {
    if (social.status !== "connected" || count < 2)
        return { count: 0, faces: [] };
    const faces: ChatPresence["faces"] = [];
    const seen = new Set([social.sessionId]);
    for (const p of social.players) {
        if (!p.id || p.isLocal || p.localOnly || seen.has(p.id)) continue;
        seen.add(p.id);
        const avatar = chatPortrait(p);
        if (!avatar) continue;
        faces.push({ id: p.id, name: p.name, avatar });
        if (faces.length === Math.min(most, count - 1)) break;
    }
    return { count, faces };
}

export function chatBadge({ count, faces }: ChatPresence) {
    if (count < 2) return "";
    if (!faces.length) return String(count);
    const more = count - 1 - faces.length;
    return more > 0 ? "+" + more : "";
}
