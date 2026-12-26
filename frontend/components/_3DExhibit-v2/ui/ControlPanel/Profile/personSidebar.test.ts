import { visitorInWorld, visitorProfile } from "./personSidebar";

const wallet = "0x1234567890abcdef1234567890abcdef12345678";

test("the sidebar opens on the username when there is one", () => {
    expect(
        visitorProfile({
            userId: "u1",
            userData: { walletId: wallet, username: "rayan", avatar: "a.png" },
        })
    ).toEqual({ id: "rayan", name: "@rayan", avatar: "a.png" });
});

test("a visitor without a username opens on their wallet", () => {
    expect(
        visitorProfile({
            userId: "u1",
            userData: { walletId: wallet, username: wallet },
        })
    ).toEqual({ id: wallet, name: "0x1234…5678", avatar: undefined });
});

test("nobody selected opens nothing", () => {
    expect(visitorProfile({})).toBeNull();
    expect(visitorProfile(undefined)).toBeNull();
});

test("teleport needs the person to be in this world, and not be you", () => {
    const present = [
        { userId: "u1", sessionId: "s1" },
        { userId: "u2", sessionId: "s2" },
    ];
    expect(visitorInWorld({ userId: "u2" }, present, "u1")).toEqual(present[1]);
    expect(visitorInWorld({ userId: "u1" }, present, "u1")).toBeNull();
    expect(visitorInWorld({ userId: "u3" }, present, "u1")).toBeNull();
    expect(visitorInWorld({}, present, "u1")).toBeNull();
});

test("your own name tag as a guest opens the guest view", () => {
    expect(
        visitorProfile({
            self: true,
            userId: "Anon-234-abcd",
            userData: { username: "Guest #234", walletId: "" },
        })
    ).toEqual({
        id: "guest:Anon-234-abcd",
        name: "Guest #234",
        avatar: undefined,
        guest: "self",
    });
});

test("another guest opens a guest view under their name, not a profile", () => {
    const guest = {
        userId: "Anon-xyz1",
        userData: { username: "Guest XYZ1", avatar: "p.png" },
    };
    expect(visitorProfile(guest)).toEqual({
        id: "guest:Anon-xyz1",
        name: "Guest XYZ1",
        avatar: "p.png",
        guest: "visitor",
    });
    // An older page sends the guest's id as their name, or no name.
    for (const username of ["Anon-xyz1", ""])
        expect(
            visitorProfile({ ...guest, userData: { username } })
        ).toMatchObject({ name: "Guest XYZ1", guest: "visitor" });
});

test("an account is never a guest, whatever its name", () => {
    expect(
        visitorProfile({
            userId: "u1",
            userData: { walletId: wallet, username: "Guest" },
        })
    ).toEqual({ id: "Guest", name: "@Guest", avatar: undefined });
});

test("a signed-in visitor picking their own tag opens their profile", () => {
    expect(
        visitorProfile({
            self: true,
            userId: "u1",
            userData: { walletId: wallet, username: "rayan" },
        })
    ).toEqual({ id: "rayan", name: "@rayan", avatar: undefined });
});
