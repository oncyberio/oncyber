import type { LobbyMessage } from "@features/lobby/useLobbySocial";
import type { SocialConnection } from "./SocialSession";

export const groupKey = (id: string) => `group:${id}`;
export const directKey = (id: string) => `direct:${id}`;

export function threadFor(
    message: LobbyMessage | SocialConnection["groupMessages"][number],
    self: string
) {
    if ("groupId" in message) return groupKey(message.groupId);
    if (!message.recipientId) return "global";
    if (message.sessionId === self) return directKey(message.recipientId);
    if (message.recipientId === self && message.sessionId)
        return directKey(message.sessionId);
    return null;
}

export interface Contact {
    id: string;
    name: string;
    avatar?: string;
    vrmUrl?: string;
    online: boolean;
}

export function contacts({ players, sessionId, messages }: SocialConnection) {
    const people = new Map<string, Contact>();
    const local = new Set([sessionId]);
    for (const player of players) {
        if (player.isLocal) local.add(player.id);
        else if (player.id && player.id !== sessionId)
            people.set(player.id, {
                id: player.id,
                name: player.name,
                avatar: player.avatar,
                vrmUrl: player.vrmUrl,
                online: true,
            });
    }
    // The server can relay a DM from beyond the visible crowd. Keep it
    // readable, but never enable sending until that peer is in the roster.
    for (const message of messages) {
        const { sessionId: id, name, avatar } = message;
        if (
            id &&
            message.recipientId === sessionId &&
            !local.has(id) &&
            !people.has(id)
        )
            people.set(id, { id, name, avatar, online: false });
    }
    return people;
}

// Only consider parties the visitor still belongs to. A whisper can open its
// thread from the shelf, but its contents never go onto a shared screen. What
// strangers say in the lobby doesn't push a party's own lines aside.
export function latestMessage(
    { messages, groups, sessionId }: SocialConnection,
    wanted = (thread: string) => !groups.length || thread !== "global"
) {
    let latest: { thread: string; message: LobbyMessage } | undefined;
    function consider(message: LobbyMessage, thread: string | null) {
        if (
            !thread ||
            !wanted(thread) ||
            (latest && latest.message.sentAt > message.sentAt)
        )
            return;
        latest = { thread, message };
    }
    for (const message of messages)
        consider(message, threadFor(message, sessionId));
    for (const group of groups) {
        const last = group.messages.at(-1);
        if (last) consider(last, groupKey(group.id));
    }
    return latest;
}
