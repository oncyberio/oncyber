import { chatBadge, chatPresence, chatPortrait } from "./chatPresence";
import type { ConversationSocial } from "@features/lobby/LobbyChat";

const person = (id: string) => ({ id, name: id, avatar: "/" + id + ".webp" });
const room: ConversationSocial = {
    status: "connected",
    sessionId: "me",
    messages: [],
    sendMessage: () => true,
    players: [
        person("me"),
        { ...person("guide"), localOnly: true },
        { ...person("pad"), isLocal: true },
        person("a"),
        person("a"),
        person("b"),
        person("c"),
    ],
};
test("the visitor, local characters and repeats have no seats in the stack", () => {
    const presence = chatPresence(room, 27);
    expect(presence.faces.map((face) => face.id)).toEqual(["a", "b"]);
    expect(chatBadge(presence)).toBe("+24");
    expect(chatPresence(room, 2).faces).toHaveLength(1);
    expect(chatBadge(chatPresence(room, 2))).toBe("");
});
test("unknown, alone and disconnected show only the symbol", () => {
    for (const n of [0, 1])
        expect(chatPresence(room, n)).toEqual({ count: 0, faces: [] });
    expect(chatPresence({ ...room, status: "offline" }, 7).faces).toEqual([]);
    expect(chatBadge(chatPresence({ ...room, players: [] }, 7))).toBe("7");
});

test("a guest has the portrait of the Regular they are wearing, not an invented face", () => {
    const guest = {
        avatar: "/models/regulars/summer.webp",
        vrmUrl: "/models/regulars/orange.vrm",
    };
    expect(chatPortrait(guest)).toBe("/models/regulars/orange.webp");
    expect(chatPortrait({ ...guest, avatar: "/me.png" })).toBe("/me.png");
    expect(chatPortrait({ ...guest, vrmUrl: "/other.vrm" })).toBeUndefined();
    expect(
        chatBadge(
            chatPresence(
                {
                    ...room,
                    players: [
                        person("me"),
                        { ...person("a"), avatar: "", vrmUrl: "/other.vrm" },
                    ],
                },
                2
            )
        )
    ).toBe("2");
});
