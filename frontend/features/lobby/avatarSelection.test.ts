/** @jest-environment jsdom */
import {
    presentAccount,
    GUEST_IDENTITY,
} from "@features/frame/accountIdentity";
import { rememberTravelAvatar } from "@utils/travelAvatar";
import { characters } from "@features/landing-carousel/console/AvatarLooks";
import { resolveLobbyAvatar } from "./avatarSelection";

afterEach(() => sessionStorage.clear());

test("a new guest gets the same Summer model in the lobby and a framed game", async () => {
    const summer = {
        id: "regulars-summer",
        name: "Summer",
        url: "/models/regulars/summer.vrm",
    };
    expect(await resolveLobbyAvatar()).toMatchObject(summer);
    expect(await resolveLobbyAvatar({ walletId: "anon" })).toMatchObject(
        summer
    );
    const guest = await presentAccount(null);
    expect(guest.avatar).toMatchObject(summer);
    // Guests carry their number (1b0cb229): "Guest #234".
    expect(guest.identity).toEqual({
        ...GUEST_IDENTITY,
        name: expect.stringMatching(/^Guest #\d+$/),
    });
    expect(guest.identity.avatarUrl).toBe(summer.url);
    expect(guest.identity.pfp).toBe("/models/regulars/summer.webp");
});

test("choosing the original Summer, another built-in or a custom avatar wins", async () => {
    const classic = await resolveLobbyAvatar({ settings: { vrm: "sunshine" } });
    expect(classic.name).toBe("Summer Classic");
    expect(classic.url).toContain("filename=sunshine.glb");
    const visitor = { settings: { vrm: "regulars-orbit" } };
    expect((await presentAccount(visitor)).avatar?.id).toBe("regulars-orbit");
    const url = "https://example.org/custom.vrm";
    expect((await presentAccount({ vrmUrl: url })).identity.avatarUrl).toBe(
        url
    );
    rememberTravelAvatar(visitor, classic);
    expect((await presentAccount(visitor)).avatar?.id).toBe("sunshine");
});

test("signed-in visitors retain their profile avatars", async () => {
    const profile = { walletId: "owner", avatar: "https://example.org/me.jpg" };
    const owner = await presentAccount(profile);
    expect(owner.avatar?.id).toBe("square");
    expect(owner.identity.pfp).toBe(profile.avatar);
    expect(
        (
            await resolveLobbyAvatar({
                ...profile,
                avatarContractAddress: "0xnft",
            })
        ).id
    ).toBe("check");
});

test("Pip is a selectable built-in and travels with a guest", async () => {
    const pip = {
        id: "regulars-pip",
        name: "Pip",
        url: "/models/regulars/pip.vrm",
    };
    const saved = await resolveLobbyAvatar({ settings: { vrm: pip.id } });
    expect(saved).toMatchObject(pip);
    rememberTravelAvatar(undefined, saved);
    const guest = await presentAccount(null);
    const url = new URL(pip.url, window.location.href).href;
    expect(guest.avatar).toMatchObject({ ...pip, url });
    expect(guest.identity.avatarUrl).toBe(url);
    expect(GUEST_IDENTITY.avatarUrl).toBe("/models/regulars/summer.vrm");
});

test("a stage handoff uses only the catalogued model and retains avatar scale", async () => {
    const identity = { walletId: "player", settings: { avatar_size: 0.84 } };
    const [orange, orbit] = characters;
    expect(await resolveLobbyAvatar(undefined, orange)).toMatchObject({
        id: orange.id,
        url: orange.url,
    });
    expect(await resolveLobbyAvatar(identity, orbit)).toMatchObject({
        id: orbit.id,
        url: orbit.url,
        scale: 1.2,
    });
    expect(
        (
            await resolveLobbyAvatar(identity, {
                ...orange,
                url: "https://example.org/fake.vrm",
            })
        ).id
    ).toBe("square");
});

test("a game receives the departing Regular without changing the visitor's default or profile", async () => {
    const [orange] = characters;
    const arrival = await presentAccount(null, orange);
    expect(arrival.identity.avatarUrl).toBe(orange.url);
    expect((await presentAccount(null)).identity.avatarUrl).toBe(
        GUEST_IDENTITY.avatarUrl
    );
    const account = { walletId: "owner", avatar: "https://example.org/me.jpg" };
    const next = await presentAccount(account, orange);
    expect(next.identity.pfp).toBe(account.avatar);
    expect((await presentAccount(account)).avatar?.id).toBe("square");
});
