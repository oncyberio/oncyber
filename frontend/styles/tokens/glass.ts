/**
 * The clear glass of the SDK's phone controller (games/runtime,
 * mobileStyle.ts). It lies over a moving game, so its words and icons
 * carry a shadow of their own.
 */
export const clearGlassTokens = {
    rim: "inset 0 0 0 0.75px #ffffff47, inset 1.5px 2px 1px -1.2px #ffffffeb, inset -1.5px -2px 1px -1.2px #ffffffb3, inset 0 0 9px #ffffff24, 0 1px 2px #0000001f, 0 6px 18px #00000033",
    /** Where nothing behind it can be filtered: a tint does the same. */
    plain: "linear-gradient(180deg, #ffffff29, #ffffff0d 46%, #ffffff1f), #12121699",
    /** Under white words and icons on it. */
    textShadow: "0 1px 2px #00000073",
    mark: "drop-shadow(0 1px 1.5px #00000073)",
    light: {
        /** The light on its upper edge, from the middle out. */
        near: "#ffffff66, #ffffff29 34%, #ffffff0a 70%, transparent",
    },
} as const;

export const mobilePadTokens = {
    ink: "#fff",
    plate: "#0b0d1233",
    tint: "#0b0d12b3",
    rim: "#ffffff47",
    inner: "#ffffff87",
    pressed: "#f3f3f1",
    dark: "#0b0d12",
    sprint: "#38efce",
    glow: "#38efce55",
    face: "linear-gradient(180deg,#ffffff2b,#ffffff08 50%,#ffffff14),#0b0d125e",
    font: '"Oncyber Sans", "SpaceGrotesk", -apple-system, system-ui, sans-serif',
} as const;
