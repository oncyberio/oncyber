import { spacePeople, voiceRequestView } from "./spacePeople";

test("you first, then moderators, then visitors by name, each once", () => {
    const people = spacePeople(
        [{ sessionId: "m", userData: { username: "mod", isAdmin: true } }],
        [
            { sessionId: "z", userData: { username: "zed", avatar: "z.png" } },
            { sessionId: "me", userData: { walletId: "0xabc" } },
            { sessionId: "a", userData: { username: "amy" } },
            { sessionId: "a", userData: { username: "amy" } },
            { userData: { username: "no session yet" } },
        ],
        "me"
    );
    expect(people).toEqual([
        {
            id: "me",
            name: "0xabc",
            avatar: undefined,
            isLocal: true,
            role: undefined,
        },
        {
            id: "m",
            name: "mod",
            avatar: undefined,
            isLocal: undefined,
            role: "admin",
        },
        {
            id: "a",
            name: "amy",
            avatar: undefined,
            isLocal: undefined,
            role: undefined,
        },
        {
            id: "z",
            name: "zed",
            avatar: "z.png",
            isLocal: undefined,
            role: undefined,
        },
    ]);
});

test("names the visitor and says whether they ask to speak or share", () => {
    expect(
        voiceRequestView({
            reason: "mic",
            user: {
                sessionId: "s1",
                userData: { username: "amy", avatar: "a.png" },
            },
        })
    ).toEqual({
        sessionId: "s1",
        name: "amy",
        avatar: "a.png",
        sharing: false,
    });
    expect(
        voiceRequestView({
            reason: "broadcast",
            user: {
                sessionId: "s2",
                userData: { walletId: "0x1234567890abcdef" },
            },
        })
    ).toEqual({
        sessionId: "s2",
        name: "0x12…cdef",
        avatar: "",
        sharing: true,
    });
});
