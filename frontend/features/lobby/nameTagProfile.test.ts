import { nameTagProfile } from "./nameTagProfile";

const players = [
    { id: "s1", name: "rayan", avatar: "r.png" },
    { id: "s2", name: "Guest #234", avatar: "" },
];

test("another visitor's tag opens their profile by username", () => {
    expect(nameTagProfile("s1", { self: {}, players })).toEqual({
        id: "rayan",
        name: "@rayan",
        avatar: "r.png",
    });
});

test("a guest's tag opens the guest view under the name on the tag", () => {
    expect(nameTagProfile("s2", { self: {}, players })).toEqual({
        id: "guest:s2",
        name: "Guest #234",
        avatar: undefined,
        guest: "visitor",
    });
});

test("your own tag opens your profile, or the guest view with sign in", () => {
    const wallet = "0x1234567890abcdef1234567890abcdef12345678";
    const open = (self: Parameters<typeof nameTagProfile>[1]["self"]) =>
        nameTagProfile("self", { self, players });
    expect(
        open({
            userId: wallet,
            userData: { walletId: wallet, username: "me", avatar: "m.png" },
        })
    ).toEqual({ id: "me", name: "@me", avatar: "m.png" });
    // Signed in, with no username yet: an account all the same.
    expect(
        open({ userId: wallet, userData: { walletId: wallet } })
    ).toMatchObject({ id: wallet, name: "0x1234…5678" });
    expect(
        open({
            userId: "Anon-7-abcd",
            userData: { username: "Guest #7", avatar: "g.png" },
        })
    ).toEqual({
        id: "guest:Anon-7-abcd",
        name: "Guest #7",
        avatar: "g.png",
        guest: "self",
    });
});

test("someone who left opens nothing", () => {
    expect(nameTagProfile("gone", { self: {}, players })).toBeNull();
});
