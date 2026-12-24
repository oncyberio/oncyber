import catalogue from "@components/_3DExhibit-v2/three/factory/player/vrms.json";
import { readTravelAvatar } from "@utils/travelAvatar";
import type { VisitorAccount } from "../frame/accountIdentity";
import type { VisitorIdentity } from "../frame/gameIdentity";

const key = "oncyber:luna-luna-1987:arrival";
const summer = catalogue["regulars-summer"];
const builtin = Object.values(catalogue);

// A visitor can enter as a guest, pick a character and then sign in at
// the counter. Keep their presentation for this tab only. Never migrate a
// guest URL, account setting or wallet data into the signed-in profile.
export function rememberParkOutfit(account: string, wearing?: string) {
    try {
        const item =
            wearing &&
            builtin.find(
                ({ url }) =>
                    new URL(url, location.origin).href ===
                    new URL(wearing, location.origin).href
            );
        if (item)
            sessionStorage.setItem(
                key,
                JSON.stringify({ account, id: item.id })
            );
        else sessionStorage.removeItem(key);
    } catch {
        // Storage can be disabled. The park default still works.
    }
}
export function parkIdentity(
    identity: VisitorIdentity,
    profile: VisitorAccount,
    account: string | null
): VisitorIdentity {
    if (readTravelAvatar(profile)) return identity;
    if (account) {
        try {
            const entry = JSON.parse(sessionStorage.getItem(key) || "null");
            const item =
                entry?.account === account &&
                builtin.find(({ id }) => id === entry.id);
            if (item) return { ...identity, avatarUrl: item.url };
        } catch {}
    }
    if (profile?.settings?.vrm || profile?.vrmUrl || profile?.VRM)
        return identity;
    // The global account default is Square/Check. The park has one
    // default for guests and signed-in visitors, shared with their peers.
    return { ...identity, avatarUrl: summer.url };
}
