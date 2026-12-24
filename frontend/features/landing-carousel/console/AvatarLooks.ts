import catalogue from "@3/three/factory/player/vrms.json";
import type { UserContextState } from "@components/context/UserContext";
import { settingsWithAvatar } from "@features/avatar-picker/pageAvatar";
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

const regulars = Object.values(catalogue).filter((item) =>
    item.url.startsWith("/models/regulars/")
);

// Before hydration use the account's selected Regular when it is known.
// The tab-local choice is read once the page has mounted.
export function accountOutfit(id?: string): Outfit {
    const character = regulars.find((item) => item.id === id);
    return character ? { character, shirt: 0 } : initialOutfit;
}

// Transparent renders of the bundled VRMs, using the stage camera, the
// retargeted idle at t=0 and the same edge lighting as the live preview.
export function avatarStill(character: Character, back = false) {
    const name = character.id.slice("regulars-".length);
    return `/console-home/avatars/${name}${back ? "-back" : ""}.webp`;
}

// These colours are paints for the shirt mesh. The picker previews each paint.
export const shirts = [
    { name: "Original", paint: "" },
    { name: "Graphite", paint: "#343540" }, // tokens-ok: 3D shirt material
    { name: "Cobalt", paint: "#436dff" }, // tokens-ok: 3D shirt material
    { name: "Rose", paint: "#ffa6ca" }, // tokens-ok: 3D shirt material
    { name: "Mint", paint: "#95ead0" }, // tokens-ok: 3D shirt material
    { name: "Tangerine", paint: "#ff7032" }, // tokens-ok: 3D shirt material
    { name: "Ivory", paint: "#f9f8ee" }, // tokens-ok: 3D shirt material
];

type Account = Pick<UserContextState, "isSignedIn" | "user" | "userData">;
const storageKey = (account: Account) =>
    "oncyber:console-avatar:" +
    (account.isSignedIn ? account.user.id : "guest");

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
    if (!active && !account.isSignedIn) {
        // Carry an explicitly saved guest character into a fresh tab, too.
        const { id, name, url } = chosen;
        rememberTravelAvatar(account.userData, { id, name, url });
    }
    const tint =
        stored.id === chosen.id &&
        Number.isInteger(stored.shirt) &&
        shirts[stored.shirt]
            ? stored.shirt
            : 0;
    return { character: chosen, shirt: tint };
}

export function wearOutfit(account: Account, outfit: Outfit) {
    const {
        character: { id, name, url },
        shirt,
    } = outfit;
    const avatar = { id, name, url };
    rememberTravelAvatar(account.userData, avatar);
    let stored = true;
    try {
        // Only the character travels. Shirt dye belongs to this home preview.
        localStorage.setItem(
            storageKey(account),
            JSON.stringify({ id, shirt })
        );
    } catch {
        stored = false;
    }
    const settings = settingsWithAvatar(account.userData?.settings, avatar);
    return { stored, settings };
}
