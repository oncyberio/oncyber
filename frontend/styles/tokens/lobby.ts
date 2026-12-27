import { baseTokens as base } from "./base";
import { dockControl } from "./dock";

/**
 * Lobby UI that floats over the 3D scene: glass panels, the experience dock,
 * curved card pickers and chat. Warm, soft glass (December 2026), shared
 * with the game HUD (./game.ts): tinted enough to read over moving worlds
 * without a blur behind it, since blurring a live canvas costs every frame.
 * Only the few small parts that stay on the screen are clear (`clear`).
 */
export const lobbyTokens = {
    color: {
        ink: base.color.ink,
        secondary: base.color.secondary,
        controlInk: "#e8e9ec",
        tooltipInk: "#c2c5cc",
        chatInk: "#e4e7ee",
        noticeInk: "#ced3dc",
        noticeStrong: "#f0f1f5",
        noticeAction: "#e9edf5",
        noticeMuted: "#a4adbb",
        micOn: "#46e99a",
        /** The dot beside how many people are here now. */
        live: "#46e99a",
        micOff: "#ff6161",
        micPending: "#ffc554",
        meta: "#969daa",
        metaSoft: "#9ba4b2",
    },
    glass: {
        fallback: "#282624",
        tint: "rgba(40, 38, 36, 0.6)",
        profileWash: "rgba(40, 38, 36, 0.52)",
        profileFade: "rgba(40, 38, 36, 0.16)",
        sheen: "linear-gradient(135deg, #ffffff0e, #ffffff02 38%, transparent 62%, #bddbff08)",
        blur: 8,
        panelBlur: 4,
        shadow: "0 6px 18px #00000030",
        textShadow: "0 1px 2px #00000080",
    },
    /**
     * Clear glass over a moving world: the chat, the menu's button and what
     * stands beside it. It has next to no colour of its own. The rim
     * catches the light, and what is behind shows through, brought down
     * where it is bright, so white words read over a white wall too. Its
     * one mixin is `clearGlass` (features/content-host/clearGlass.ts), for
     * small parts only: seeing through costs a little every frame.
     */
    clear: {
        fill: "linear-gradient(180deg, #ffffff2b, #ffffff0a 46%, #ffffff1f)",
        rim: "inset 0 0 0 0.75px #ffffff47, inset 1.5px 2px 1px -1.2px #ffffffeb, inset -1.5px -2px 1px -1.2px #ffffffb3, inset 0 0 9px #ffffff24, 0 1px 2px #0000001f, 0 6px 18px #00000033",
        /** What it does to what is behind it. */
        see: "blur(7px) contrast(0.74) brightness(0.68) saturate(1.9)",
        /** After the lens, which blurs and darkens by itself. */
        bent: "saturate(1.7)",
        /** Bright, middle and dark tones as the lens lets them through. */
        tones: "0.02 0.22 0.36 0.45 0.5",
        /** Where nothing behind it can be filtered: a tint does the same. */
        plain: "linear-gradient(180deg, #ffffff29, #ffffff0d 46%, #ffffff1f), #12121699",
        /** Under white words and icons on it. */
        textShadow: "0 1px 2px #00000073",
        mark: "drop-shadow(0 1px 1.5px #00000073)",
        /** Under a white icon that lies on the world, with no glass. */
        bare: "drop-shadow(0 1px 2px #000000b0) drop-shadow(0 0 6px #00000066)",
        /** The quieter words on it. */
        secondary: "#ffffffcc",
        /**
         * The light a pointer brings into it, from the middle out: close to
         * the pointer, on the far side, and both again in the rim.
         */
        light: {
            near: "#ffffff66, #ffffff29 34%, #ffffff0a 70%, transparent",
            /** Along the far side: how deep it lies, how soft it is. */
            deep: 7,
            far: "7px -3px #ffffff80",
            rim: 1.25,
            rimNear: "#fff, #ffffff80 42%, transparent",
            rimFar: "#ffffffbf, transparent",
        },
    },
    /** Panels drawn into the scene itself for a headset (the VR menu):
     * near solid, since nothing behind them can be tinted or blurred. */
    vr: {
        panel: "rgba(16, 16, 15, 0.94)",
        chip: "rgba(16, 16, 15, 0.9)",
        clear: "rgba(0, 0, 0, 0)",
    },
    /** The top bar over the lobby and spaces. */
    header: {
        /** The immersive navbar and the checkout directly beneath it. */
        experienceHeight: 88,
        experienceGutter: 24,
        /** A phone's left and right gutter, slim so the row spreads wide
         * (Rayan, 2026-12-04); the notch's safe area still wins. */
        phoneGutter: 10,
        /** Contrast for floating account details and activity over bright sky. */
        textShadow: "0 1px 3px #000000b3, 0 0 12px #00000080",
    },
    /** Chat floats over the world without a panel behind it. */
    chat: {
        menu: "linear-gradient(155deg, #ffffff0e, transparent 60%), #121216ed",
        disc: 38,
        touchDisc: 40,
        bar: 264,
        touchBar: 250,
        tint: "linear-gradient(155deg, #ffffff26, #ffffff05 52%, #ffffff14), #121216ca",
        rim: "inset 0 0 0 1px #ffffff66, inset 0 2px 4px #ffffff26, inset 0 -2px 4px #ffffff12, 0 2px 7px #00000026",
        /** Desktop width of the chat column, in the lobby and in spaces:
         * the open bar with the two round buttons it opens out of. */
        width: 304,
        /** A phone on its side: narrower, so the joystick fits above it
         * (Rayan, 2026-12-04). */
        phoneLandscapeWidth: 200,
        /** The message bar on a phone: a little taller than the dock's
         * buttons, an easy target for a thumb (Rayan, 2026-12-11). */
        phoneComposerHeight: 50,
        /** Soft lift for lines over the world; not an outline. */
        textShadow:
            "0 1px 2px #000000e6, 0 0 4px #000000d9, 0 0 10px #000000ab",
        /** Shaded wash behind the lines above the input. */
        scrim: "linear-gradient(to top, #0000008c, #00000070 60%, #00000033 86%, transparent)",
        /** Fades the wash out at its sides so it has no edge. */
        scrimMask:
            "linear-gradient(to right, transparent, #000 16%, #000 84%, transparent)",
    },
    /** Chat lines shown above the speaker's head in the 3D scene. Stronger
     * than the chat list's shadow: these sit over bright avatars and sky. */
    speech: {
        textShadow: "0 1px 2px #000000d9, 0 0 10px #000000a6",
        backdrop:
            "radial-gradient(closest-side, #000000b3, #00000073 55%, transparent)",
        ink: "#f4f5f8",
        photoShadow: "0 1px 4px #000000a6",
    },
    /**
     * Name tags over avatars, in the lobby and in spaces: browser text in a
     * small glass chip with the visitor's picture, like the menu rows.
     * Sizes are in ems of the tag's font size, which follows distance.
     */
    nameTag: {
        ink: base.color.ink,
        fill: "#282624b3",
        border: base.color.line.soft,
        /** The pill's 1.5 px rim as the DOM draws it (speech bubbles). */
        rim: "#ffffff4d",
        shadow: "0 1px 6px #00000052",
        photoFill: "#383532",
        /** Text height in world metres, before the screen clamp below. */
        fontMetres: 0.081,
        /** Far tags keep shrinking to here, so distance reads. */
        minPx: 9,
        maxPx: 17,
        photoEm: 1.55,
        gapEm: 0.42,
        /** Longest name before it ends in an ellipsis. */
        maxNameEm: 11,
    },
    control: {
        size: 40,
        touchSize: 36,
        /** Rayan 2026-12-03: bigger dock buttons on phones. */
        dockTouchSize: 44,
        ...dockControl,
        radius: base.radius.control,
        dockPressed: dockControl.pressed,
        border: base.color.line.soft,
        hoverBorder: "#ffffff2b",
        dockPressedBorder: "#ffffff45",
        tooltip: "#282624f2",
        chip: "#282624b3",
        notice: "#282624e6",
    },
    panel: {
        width: 656,
        compactWidth: 368,
        /** The worlds and avatars search bars share one width. */
        searchWidth: 480,
        /** The chat scrim's tones as a pool behind unboxed labels. */
        labelWash:
            "radial-gradient(closest-side, #00000047, #00000024 55%, transparent)",
        gap: 8,
        perspective: 1000,
        dockHeight: 40,
        radius: base.radius.card,
        cardRadius: base.radius.control,
        iconRadius: 10,
        border: base.color.line.strong,
        cardHover: base.color.line.hover,
        cardSelected: base.color.line.selected,
    },
    /** Convex cylinder used by the dock's card pickers (degrees). */
    curve: { edgeAngle: 7, maxAngle: 10, viewportInset: 48 },
    /**
     * UI in 3D: type drawn inside the lobby scene. Sizes are world metres,
     * tracking is in em. Used by the travel backdrop behind the avatar.
     */
    world: {
        ink: base.color.ink,
        secondary: base.color.secondary,
        /** Destination name, standing behind the avatar. */
        title: {
            capHeight: 0.5,
            tracking: -0.015,
            maxGlyphs: 48,
            opacity: 0.94,
        },
        /** Loading stage above the name, in mono caps. */
        status: { capHeight: 0.065, tracking: 0.24, gap: 0.17, opacity: 0.72 },
        /** Distance behind the avatar, cap-centre height, and phone fit. */
        backdrop: { distance: 2.6, height: 0.7, maxWidthRatio: 0.86 },
    },
} as const;
