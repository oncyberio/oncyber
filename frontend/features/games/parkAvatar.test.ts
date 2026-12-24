/** @jest-environment jsdom */
import catalogue from "@components/_3DExhibit-v2/three/factory/player/vrms.json";
import { rememberTravelAvatar } from "@utils/travelAvatar";
import { parkIdentity, rememberParkOutfit } from "./parkAvatar";
import { accountIdentity } from "../frame/accountIdentity";
const me = { walletId: "user-a", username: "Ada", avatar: "/me.png" };
afterEach(() => sessionStorage.clear());

test("guest to signed in refresh keeps Summer while retaining the signed in name and portrait", async () => {
    const guest = parkIdentity(await accountIdentity(null), null, null);
    const signed = await accountIdentity(me);
    expect(signed.avatarUrl).toBe(catalogue.square.url);
    expect(guest.avatarUrl).toBe("/models/regulars/summer.vrm");
    rememberParkOutfit("user-a", guest.avatarUrl);
    expect(parkIdentity(signed, me, "user-a")).toEqual({
        ...signed,
        avatarUrl: guest.avatarUrl,
    });
    sessionStorage.clear();
    expect(parkIdentity(signed, me, "user-a").avatarUrl).toBe(guest.avatarUrl);
});
test("the outfit handoff is local to the player and honors a newer choice", async () => {
    const profile = {
        ...me,
        settings: { vrm: "check" },
        avatarContractAddress: "0xabc",
    };
    const saved = await accountIdentity(profile);
    expect(saved.avatarUrl).toBe(catalogue.check.url);
    const chosen = "/models/regulars/lemon.vrm";
    rememberParkOutfit("user-a", new URL(chosen, location.origin).href);
    expect(parkIdentity(saved, profile, "user-a").avatarUrl).toBe(chosen);
    expect(parkIdentity(saved, profile, "user-b")).toEqual(saved);
    rememberTravelAvatar(profile, catalogue.square);
    expect(
        parkIdentity(await accountIdentity(profile), profile, "user-a")
            .avatarUrl
    ).toBe(catalogue.square.url);
    rememberParkOutfit("user-a");
    expect(parkIdentity(saved, profile, "user-a")).toEqual(saved);
});
test("custom models and explicit PFP choices survive default resolution and unknown guest URLs never transfer", async () => {
    rememberParkOutfit("user-a", "https://example.com/untrusted.vrm");
    for (const profile of [
        { ...me, vrmUrl: "/chosen.vrm" },
        { ...me, settings: { vrm: "square" } },
    ]) {
        const saved = await accountIdentity(profile);
        expect(parkIdentity(saved, profile, "user-a")).toEqual(saved);
    }
});
