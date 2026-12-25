import { GAME_MESSAGE_PREFIX } from "./contract.ts";

/**
 * How a Joy-Con moves in the hand that holds it: to point, to conduct, to
 * swing. The browser gives motion only to the page (WebHID, Chrome and Edge
 * on a computer), and only after the visitor connects it once in the page's
 * Controller panel. So a game asks, reads what there is, and always has a
 * stick or a button for the same thing. See docs/games/controllers.md.
 */
export const PAD_MOTION_MESSAGE = "pad-motion";

export interface HandMotion {
    /**
     * Where the front end is going, in radians a second: right and up
     * positive, however the Joy-Con is rolled in the hand.
     */
    turn: { x: number; y: number };
    /** How it is held, in radians: `x` rolled to the right, `y` pointing up. */
    tilt: { x: number; y: number };
    /** How hard it is moved, in g; 0 when still. */
    swing: number;
}
export interface PadMotion {
    left?: HandMotion;
    right?: HandMotion;
}

const number = (value: unknown, most: number) =>
    typeof value === "number" && Number.isFinite(value)
        ? Math.max(-most, Math.min(most, value))
        : 0;
function readHand(value: any): HandMotion | undefined {
    if (!value || typeof value !== "object") return undefined;
    return {
        turn: {
            x: number(value.turn?.x, 40),
            y: number(value.turn?.y, 40),
        },
        tilt: {
            x: number(value.tilt?.x, Math.PI),
            y: number(value.tilt?.y, Math.PI),
        },
        swing: Math.max(0, number(value.swing, 16)),
    };
}
/** What a message says about the hands, made safe. */
export function readPadMotion(value: unknown): PadMotion {
    const source = (value ?? {}) as Record<string, unknown>;
    const left = readHand(source.left),
        right = readHand(source.right);
    return { ...(left ? { left } : {}), ...(right ? { right } : {}) };
}

/** A Joy-Con that went quiet is not moving any more. */
const STALE_MS = 250;
const ASK_AGAIN_MS = 1000;

/**
 * Starts motion for as long as the game needs it: the page sends nothing
 * before this and nothing after `stop()`. `read()` is safe every frame and
 * empty with no motion.
 *
 *     const motion = watchPadMotion();
 *     const hand = motion.read().right;
 *     if (hand) cursor.x += hand.turn.x * seconds * reach;
 */
export function watchPadMotion(win: Window = window) {
    const type = `${GAME_MESSAGE_PREFIX}${PAD_MOTION_MESSAGE}`;
    let latest: PadMotion = {},
        heardAt = -Infinity,
        asked = 0,
        timer: ReturnType<typeof setTimeout> | undefined;
    const post = (on: boolean) => win.parent.postMessage({ type, on }, "*");
    const receive = (event: MessageEvent) => {
        if (event.source !== win.parent || event.data?.type !== type) return;
        clearTimeout(timer);
        latest = readPadMotion(event.data);
        heardAt = performance.now();
    };
    // The page may still be starting: ask until it answers.
    const ask = () => {
        post(true);
        if (++asked < 10) timer = setTimeout(ask, ASK_AGAIN_MS);
    };
    const framed = win.parent !== win;
    if (framed) {
        win.addEventListener("message", receive);
        ask();
    }
    return {
        read(): PadMotion {
            return performance.now() - heardAt > STALE_MS ? {} : latest;
        },
        stop() {
            if (!framed) return;
            clearTimeout(timer);
            win.removeEventListener("message", receive);
            latest = {};
            post(false);
        },
    };
}
