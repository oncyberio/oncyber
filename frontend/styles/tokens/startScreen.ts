import { baseTokens as base } from "./base";
import { landingTokens as landing } from "./landing";

/** Very slight, from a corner of the screen, with no edge to be seen. */
const cornerShade = (at: string) =>
    `radial-gradient(farthest-side at ${at}, #0000005e, #00000049 26%, #00000027 54%, #0000000c 78%, transparent)`;

/**
 * The Start screen: the menu over the paused game or the space it was opened
 * in, and what stays over the 3D once it is closed. Its parts are Home's own
 * (landingTokens.console); these are the sizes and shades it adds.
 * See docs/plans/start-screen/README.md.
 */
export const startScreen = {
    /** Top row and bottom row, as Home's two rows. */
    head: "clamp(94px, 12.9dvh, 152px)",
    foot: "clamp(92px, 12.35dvh, 164px)",
    /** A phone held upright stacks its places under the way back. */
    phoneHead: 74,
    phonePlaces: 58,
    /** Sideways there is little height: both rows shrink. */
    lowHead: 88,
    lowFoot: 70,
    /** What is moving from one place to another on the screen. */
    move: 420,
    /**
     * The menu comes in from its edges, part after part, and is there to be
     * used from the first moment. It goes the same way, all at once.
     */
    comeMs: 520,
    /** From one word, tool or row to the next. */
    stepMs: 32,
    goMs: 260,
    /** The white of what is chosen, on its way to the next choice. */
    glideMs: 280,
    /** Darkens the picture only where something is read. */
    shade: {
        left: "linear-gradient(90deg, #04060ee0, #04060eb8 22%, #04060e66 42%, #04060e1f 60%, transparent 74%)",
        top: "linear-gradient(180deg, #04060ed1, #04060e80 11%, transparent 27%)",
        foot: "linear-gradient(0deg, #04060eeb, #04060ea6 12%, transparent 32%)",
        right: "linear-gradient(270deg, #04060eeb, #04060ed4 24%, #04060ead 38%, #04060e4d 50%, transparent 63%)",
        phone: "linear-gradient(180deg, #04060ed9, #04060eb0 45%, #04060eeb)",
        /** Over Home, whose own words would show through the menu's. */
        home: "#04060ef0",
        /** Under a screen of its own over the menu: the controller's. */
        over: "#04060ebd",
        /** Behind the people here, whose names lie on the world itself. */
        list: "radial-gradient(72% 56% at 74% 46%, #04060e94, #04060e7a 34%, #04060e3d 66%, #04060e12 86%, transparent)",
        /**
         * Behind what lies on the world itself in two of its corners, as
         * behind the chat's lines: the microphone, and the visitor.
         */
        chat: cornerShade("0% 100%"),
        /** The same behind the chat's lines, which are longer to read. */
        lines: "radial-gradient(farthest-side at 0% 100%, #0000008c, #0000007a 40%, #0000004a 64%, #00000019 84%, transparent)",
        account: cornerShade("100% 0%"),
    },
    word: {
        /** The big actions: as large as the window gives them room for. */
        size: "clamp(28px, min(max(4.25vw, min(7.5vw, 54px)), 7.45dvh), 110px)",
        phoneSize: "min(11.8vw, 54px)",
        /** From one line to the next, in the size of the word. */
        step: 1.17,
        tracking: "-0.045em",
        shadow: "drop-shadow(0 0.02em 0.14em #03061766)",
        /** Not the one in focus; the one the menu will come back to. */
        rest: 0.46,
        kept: 0.62,
        /** While a panel has the focus, and how far they make room for it. */
        behind: 0.16,
        aside: 18,
        /** The one in focus steps forward. */
        lean: "0.07em",
    },
    place: {
        height: "clamp(58px, min(4.75vw, 8.7dvh), 122px)",
        radius: "clamp(9px, 0.8vw, 16px)",
        gap: "clamp(11px, 1.02vw, 24px)",
        /** The one in focus grows, as on Home. */
        grow: 1.18,
        rest: "brightness(0.8)",
        shadow: "0 8px 22px #00000059",
        glow: "0 0 17px #ffffff8c",
    },
    panel: {
        width: "clamp(300px, 27.5vw, 480px)",
        row: "clamp(44px, 5.6dvh, 60px)",
        /** Its middle, a little over the screen's. */
        middle: "47.5%",
        /** How far a row's white reaches out beyond its words. */
        reach: 14,
    },
    tool: {
        size: 44,
        icon: 24,
        /** Between two of them. */
        gap: "clamp(2px, 0.55vw, 14px)",
        end: 15,
    },
    /** What keeps a panel on the screen while its visitor plays. */
    pin: 34,
    /** Keys and buttons on white: a row or a button in focus. */
    onWhite: { edge: "#0b0d1247", quiet: "#0b0d12a6", live: "#0d8a52" },
    /** The people here and what else is pinned, down the world's right side. */
    list: { width: 276, phoneWidth: 244, row: 42, face: 28, tool: 32, gap: 26 },
    /**
     * The round buttons over a world, one size for a mouse and a finger:
     * the menu's in the top left corner, the way back in its place while
     * the menu is up, the chat, the microphone and what is open.
     */
    button: {
        size: 44,
        icon: 22,
        /** From the corner of the screen, and on a phone. */
        left: 24,
        top: 20,
        phoneLeft: 16,
        phoneTop: 14,
        /** How long the menu's says its name on arriving. */
        saysMs: 4200,
    },
    /**
     * The chat over a world: a speech bubble of glass, one of the round
     * buttons. Its three dots are the friends who are online, and its tail
     * is a drop of the same glass (features/social/ChatBubble).
     */
    bubble: {
        /**
         * A little larger than the round buttons, around the same middle.
         * The bar it opens into is as tall, so nothing gets smaller, and
         * must still be a slim one.
         */
        size: 48,
        dot: 5,
        gap: 4,
        /** A face in place of a dot: when there is one, two and three. */
        face: [21, 18, 17],
        /** How far a face lies over the one after it. */
        over: [0, 5, 5.5],
        ring: "0 0 0 0.75px #ffffff80",
        tail: 11,
        /** Filled while there is something new to read. */
        news: "0 1px 4px #00000066",
        /** A dot turns into a face, a little further than its size. */
        swellMs: 380,
        swell: "cubic-bezier(0.34, 1.5, 0.64, 1)",
        /** The dots go up one after the other, as when somebody writes. */
        sayMs: 900,
        say: 4,
    },
    /** The message bar the bubble opens into: as wide as the lines over it. */
    bar: {
        icon: 18,
        send: 34,
        cross: 17,
        /** Its words come this much after its glass has set out. */
        partMs: 90,
        /** Its glass is back in the bubble, whose own takes over. */
        backMs: 320,
    },
    /**
     * Home's microphone, on the world itself: the same drawing in the same
     * tones, and as large beside this bubble as there beside its button. A
     * live one is green all over, on a round no darker than it has to be.
     */
    mic: {
        icon: 28,
        ink: landing.console.detail,
        live: landing.console.active,
        ground: "#14141a59",
    },
    /** From the bubble to the microphone. */
    beside: 6,
    /** Leaving by holding the way back, as a controller's button does. */
    holdMs: 1000,
    /** Quick off the mark, with a long, soft end. */
    easeOut: "cubic-bezier(0.16, 1, 0.3, 1)",
    /** Out of sight: slow at first. */
    easeIn: "cubic-bezier(0.5, 0, 0.75, 0.4)",
} as const;
