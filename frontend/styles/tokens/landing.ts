import { actionTokens as action } from "./action";
import { baseTokens as base } from "./base";

/** 2D landing page (`/`, `/landing-carousel`): quiet canvas, paper cards, blue actions. */
export const landingTokens = {
    color: {
        canvas: "#101010",
        panel: "#191919",
        surface: "#242424",
        hover: "#2c2c2c",
        ink: base.color.ink,
        secondary: base.color.secondary,
        muted: base.color.muted,
        line: base.color.line.subtle,
        lineStrong: base.color.line.default,
        paper: base.color.paper,
        paperInk: base.color.paperInk,
        paperMuted: "#6b6b65",
    },
    console: {
        background:
            "radial-gradient(ellipse at 50% 13%,#21242c 0%,#101115 38%,#090a0b 75%)",
        glass: "#14141abe",
        shade: "#0003",
        edge: "#1117",
        active: "#72f6b2",
        star: base.color.white,
        secondary: "#ffffffa6",
        detail: "#ffffffe8",
        bevel: "linear-gradient(150deg,#fff1,transparent 32%,#0002)",
        tileShadow: "0 15px 30px #0006,0 0 39px #fff2",
        tileEdge: "inset 0 1px 1px #ffffff63,inset 0 0 0 1px #ffffff25",
        textShadow: "0 3px 32px #03061750",
        type: {
            body: "clamp(15px,1.07vw,21px)",
            tab: "clamp(19px,1.49vw,32px)",
            title: "clamp(46px,min(5.3vw,9.5dvh),136px)",
            longTitle: "clamp(37px,min(4.46vw,8dvh),122px)",
            // Compact panels use the two licensed Aeonik weights at UI sizes.
            panel: {
                title: "clamp(19px, 5.7vw, 21px)",
                titleTracking: "-0.015em",
                cardTitle: 16,
                cardTracking: "-0.01em",
                reading: 15,
                labelTracking: "0.01em",
            },
        },
        space: {
            pad: "4.8vw",
            mobilePad: "6vw",
            gap: "clamp(15px,1.35vw,32px)",
            tools: "clamp(22px,2vw,44px)",
        },
        tileRadius: "clamp(11px,1.08vw,23px)",
    },
    radius: {
        card: base.radius.panel,
        compactCard: base.radius.card,
        control: base.radius.control,
        inset: base.radius.inset,
    },
    sidebar: {
        width: 380,
        inset: 16,
        shade: "#0005",
        shadow: "#0003",
    },
    shadow: {
        card: "0 12px 32px #00000026, 0 2px 6px #00000014",
        action: `inset 0 1px 0 #ffffff33, 0 2px 8px ${base.color.accentGlow}`,
    },
    /** The app-wide action spec (`actionTokens`), kept for existing imports. */
    action: {
        minHeight: action.size.minHeight,
        paddingY: action.size.paddingY,
        paddingX: action.size.paddingX,
        gap: action.size.gap,
        compactGap: action.size.compactGap,
        font: action.type.font,
    },
} as const;
