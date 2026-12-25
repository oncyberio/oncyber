import { baseTokens } from "./base";

export const consoleStage = {
    screenFade: baseTokens.motion.standard * 3,
    /** A new cover crosses the wall lamp by lamp, from the middle outwards. */
    lampChange: baseTokens.motion.standard * 4,
    bootFade: 760,
    dark: "#06080d",
    vignette: `linear-gradient(180deg,#05060bd1,#0809128a 8%,transparent 19%,transparent 55%,#08090c48 71%,#06070af0 99%),
        linear-gradient(95deg,#0609169c,transparent 51%),
        radial-gradient(ellipse 38% 28% at 20% 53%,#0407119c,transparent),
        radial-gradient(ellipse 19% 47% at 85% 44%,#08091741,transparent)`,
    mobileVignette:
        "linear-gradient(180deg,#01050ccc,transparent 25%,transparent 42%,#04070a4d 52%,#050609f0 70%,#060609),linear-gradient(90deg,#0002,transparent)",
    shadow: "inset 0 0 12vw #05061435",
    pool: "#cfddff33",
    floor: "linear-gradient(90deg,#03050b80,transparent 1.5px) center top/12.4% 100%,linear-gradient(0deg,#0006,transparent 2px) center top/100% 20%,repeating-linear-gradient(0deg,#ffffff0a 0,transparent 2px,transparent 3px)",
} as const;
