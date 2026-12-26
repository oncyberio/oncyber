// Each Regular is a single unlit, skinned mesh. The ranges are the shirt
// and collar vertices in the bundled VRMs. Gain accounts for the baked dye.
export const shirtMasks: Record<string, [number, number, number]> = {
    "regulars-orange": [1053, 1522, 1.22],
    "regulars-orbit": [1082, 1537, 10.7],
    "regulars-haze": [1084, 1627, 1.8],
    "regulars-ember": [1083, 1550, 1.22],
    "regulars-tide": [1048, 1517, 1.22],
    "regulars-lemon": [1052, 1595, 3.6],
    "regulars-luna": [928, 1383, 8.1],
    "regulars-lime": [1053, 1522, 9.2],
};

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

// Keep the existing palette indices stable. Zero explicitly resets a previous
// color, including one saved by an older browser-only version of the picker.
export type ShirtSetting = { id: string; color: number };
export function savedShirt(id: string, setting?: ShirtSetting) {
    return setting?.id === id &&
        Number.isInteger(setting?.color) &&
        shirts[setting.color] &&
        Object.hasOwn(shirtMasks, id)
        ? setting.color
        : undefined;
}

// Only bundled Regulars have a shirt. Never turn a peer's URL or arbitrary
// profile value into a model address.
export function shirtPath(id: string, color: number) {
    if (
        !Object.hasOwn(shirtMasks, id) ||
        !Number.isInteger(color) ||
        !shirts[color]?.paint
    )
        return undefined;
    return (
        "/models/regulars/shirts/" +
        color +
        "/" +
        id.slice("regulars-".length) +
        ".vrm"
    );
}
export function shirtAtPath(url?: string): ShirtSetting | undefined {
    if (typeof url !== "string" || !url) return;
    const path =
        typeof location !== "undefined" && url.startsWith(location.origin + "/")
            ? url.slice(location.origin.length)
            : url;
    const match = /^\/models\/regulars\/shirts\/(\d+)\/([a-z]+)\.vrm$/.exec(
        path
    );
    if (!match) return;
    const id = "regulars-" + match[2],
        color = Number(match[1]);
    if (shirtPath(id, color) === path) return { id, color };
}

export function dressedUrl(
    avatar: { id: string; url: string },
    setting?: ShirtSetting
) {
    const color = savedShirt(avatar.id, setting);
    if (
        !color ||
        avatar.url !==
            "/models/regulars/" + avatar.id.slice("regulars-".length) + ".vrm"
    )
        return avatar.url;
    return shirtPath(avatar.id, color) ?? avatar.url;
}

export const guestOutfitKey = "oncyber:console-avatar:guest";
export function guestOutfit(): ShirtSetting | undefined {
    try {
        const item = JSON.parse(localStorage.getItem(guestOutfitKey));
        if (
            typeof item?.id === "string" &&
            Object.hasOwn(shirtMasks, item.id) &&
            Number.isInteger(item.shirt) &&
            shirts[item.shirt]
        ) {
            return { id: item.id, color: item.shirt };
        }
    } catch {
        /* Storage is optional. */
    }
}
