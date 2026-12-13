import { nameTagProfile } from "./nameTagProfile";

const players = [
    { id: "s1", name: "rayan", avatar: "r.png" },
    { id: "s2", name: "Guest 7K2Q", avatar: "" },
];

test("another visitor's tag opens their profile by username", () => {
    expect(nameTagProfile("s1", { self: {}, players })).toEqual({
        id: "rayan",
        name: "@rayan",
        avatar: "r.png",
    });
});

test("a guest's tag opens the guest view", () => {
    expect(nameTagProfile("s2", { self: {}, players })).toEqual({
        id: "guest:s2",
        name: "Guest 7K2Q",
        avatar: undefined,
        guest: "visitor",
    });
});

test("your own tag opens your profile, or the guest view with sign in", () => {
    expect(
        nameTagProfile("self", {
            self: { username: "me", avatar: "m.png" },
            players,
        })
    ).toEqual({ id: "me", name: "@me", avatar: "m.png" });
    expect(
        nameTagProfile("self", { self: { avatar: "g.png" }, players })
    ).toMatchObject({ guest: "self", avatar: "g.png" });
});

test("someone who left opens nothing", () => {
    expect(nameTagProfile("gone", { self: {}, players })).toBeNull();
});
