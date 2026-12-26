import { baseTokens as base } from "./base";

export const consoleCreate = {
    gameArt:
        "radial-gradient(ellipse at 70% 105%, #b2cbff 4%, #6986ed 60%, #35469d)",
    card: "#1c1d20",
    hover: "#28292c",
    secondary: "#ffffffbf",
    panel: "#191a1d",
    backdrop: "#04040669",
    /** Under an action that stays in view while the page scrolls below it. */
    stickyShade: "linear-gradient(transparent, #0d0e11 14px)",
    space: { small: 8, medium: 16, row: 20, large: 24, panel: 32 },
    title: "clamp(42px, min(4.1vw, 7.1vh), 82px)",
    mobileTitle: "clamp(30px, 8.7vw, 48px)",
    cardTitle: "clamp(29px, 2.45vw, 52px)",
    phone: 620,
    zoom: base.motion.standard * 3,
} as const;
