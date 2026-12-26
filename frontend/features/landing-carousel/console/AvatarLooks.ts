import {
    shirts,
    savedShirt,
    shirtAtPath,
    shirtPath,
    guestOutfitKey,
    type ShirtSetting,
} from "@features/avatar-picker/regularShirts";
export { shirts } from "@features/avatar-picker/regularShirts";
import catalogue from "@3/three/factory/player/vrms.json";
import type { UserContextState } from "@components/context/UserContext";
import {
    LOBBY_GUEST_PORTRAIT,
    lobbyPortraitUrl,
} from "@features/lobby/lobbyIdentity";
import { readTravelAvatar, rememberTravelAvatar } from "@utils/travelAvatar";

// Only the local Regulars share this rig. Use catalogue URLs, never a model
// address supplied by storage or by a visitor.
export const characters = [
    catalogue["regulars-orange"],
    catalogue["regulars-orbit"],
    catalogue["regulars-haze"],
    catalogue["regulars-ember"],
    catalogue["regulars-tide"],
    catalogue["regulars-lemon"],
    catalogue["regulars-luna"],
    catalogue["regulars-lime"],
];

export type Character = (typeof characters)[number];
export type Outfit = { character: Character; shirt: number };
export const initialOutfit: Outfit = { character: characters[0], shirt: 0 };
// Use the compact model only for the implicit home default. Outfits saved to
// a profile or worn in the lobby keep the original, shareable VRM URL.
export const stageDefault = {
    ...initialOutfit.character,
    urlCompressed: "/console-home/avatars/orange.glb",
};

// Match the curved wall as the character turns into the lobby.
export const avatarTurnCurve = [0.58, 0, 0.23, 1] as const;

const builtins = Object.values(catalogue);
const regulars = builtins.filter((item) =>
    item.url.startsWith("/models/regulars/")
);

// Match the local setup sheet, including seats without a saved character.
export function localCharacter(host: Character, seat: number, id?: string) {
    return (
        regulars.find((item) => item.id === id) ??
        characters.filter((item) => item.id !== host.id)[seat] ??
        characters[1]
    );
}

// Never fetch a model address supplied by a party member. A custom avatar
// gets a stable stand-in from the same collection as the Home picker.
const partyModels = new Map<string, Character>();
export function partyCharacter(id: string, vrmUrl?: string) {
    const outfit = shirtAtPath(vrmUrl);
    if (outfit) {
        const url = shirtPath(outfit.id, outfit.color);
        const base = characters.find((c) => c.id === outfit.id);
        if (base) {
            // A stable reference keeps the party renderer from reloading
            // everyone's rig for each presence update.
            if (!partyModels.has(url))
                partyModels.set(url, { ...base, url, urlCompressed: url });
            return partyModels.get(url);
        }
    }
    const known = builtins.find((item) => item.url === vrmUrl);
    if (known) return known;
    let index = 0;
    for (const c of id) index = (index * 31 + c.charCodeAt(0)) >>> 0;
    return characters[index % characters.length];
}

/** The face of someone in a list or a seat: their own picture, else their
 * avatar's, so that it is the one who stands on the floor. The lobby gives
 * everyone without a picture the same portrait, whoever they come as. */
export function faceOf({
    id,
    avatar,
    vrmUrl,
}: {
    id: string;
    avatar?: string;
    vrmUrl?: string;
}) {
    const own = lobbyPortraitUrl(avatar);
    return own === LOBBY_GUEST_PORTRAIT
        ? partyCharacter(id, vrmUrl).image
        : own;
}

export function builtinAvatarUrl(id: string) {
    return builtins.find((item) => item.id === id)?.url;
}

// Before hydration use the account's selected Regular when it is known.
// The tab-local choice is read once the page has mounted.
export function outfitUrl(outfit: Outfit) {
    return shirtPath(outfit.character.id, outfit.shirt) ?? outfit.character.url;
}

export function accountOutfit(id?: string, shirt?: ShirtSetting): Outfit {
    const character = regulars.find((item) => item.id === id);
    return character
        ? { character, shirt: savedShirt(id, shirt) ?? 0 }
        : initialOutfit;
}

// Transparent renders of the bundled VRMs, using the stage camera, the
// retargeted idle at t=0 and the same edge lighting as the live preview.
export function avatarStill(character: Character, back = false) {
    const name = character.id.slice("regulars-".length);
    return `/console-home/avatars/${name}${back ? "-back" : ""}.webp`;
}

type Account = Pick<UserContextState, "isSignedIn" | "user" | "userData">;
const storageKey = (account: Account) =>
    account.isSignedIn
        ? "oncyber:console-avatar:" + account.user.id
        : guestOutfitKey;

export function restoreOutfit(account: Account): Outfit {
    const travel = readTravelAvatar(account.userData);
    const active = travel?.id || account.userData?.settings?.vrm;
    let stored: { id?: string; shirt?: number } = {};
    try {
        stored = JSON.parse(localStorage.getItem(storageKey(account))) || {};
    } catch {
        // Storage is optional. A travel or account avatar still works.
    }
    const chosen = regulars.find((item) => item.id === (active || stored.id));
    if (!chosen) return initialOutfit;
    if (!active && !account.isSignedIn && stored.id === chosen.id) {
        // Carry an explicitly saved guest character into a fresh tab, too.
        const { id, name, url } = chosen;
        rememberTravelAvatar(account.userData, {
            id,
            name,
            url: shirtPath(id, stored.shirt) ?? url,
        });
    }
    // A profile value (including Original) wins over an older device cache.
    // Older profiles keep their previous local choice until their next save.
    const settings = account.userData?.settings;
    const synced =
        account.isSignedIn && settings?.vrm === chosen.id
            ? savedShirt(chosen.id, settings.vrmShirt)
            : undefined;
    const visiting = savedShirt(chosen.id, shirtAtPath(travel?.url));
    const legacy =
        stored.id === chosen.id &&
        Number.isInteger(stored.shirt) &&
        shirts[stored.shirt]
            ? stored.shirt
            : 0;
    return { character: chosen, shirt: synced ?? visiting ?? legacy };
}

export function wearOutfit(account: Account, outfit: Outfit) {
    const {
        character: { id, name },
        shirt,
    } = outfit;
    const url = outfitUrl(outfit);
    rememberTravelAvatar(account.userData, { id, name, url });
    if (account.isSignedIn) {
        const settings = {
            ...account.userData?.settings,
            vrm: id,
            vrmShirt: { id, color: shirt },
        };
        return { settings, stored: false };
    }
    let stored = true;
    try {
        localStorage.setItem(
            storageKey(account),
            JSON.stringify({ id, shirt })
        );
    } catch {
        stored = false;
    }
    return { stored, settings: undefined };
}
