import { GAME_MESSAGE_PREFIX } from "./contract.ts";
import { pageOrigin } from "./pageOrigin.ts";

/**
 * What of Oncyber can stand over a game while it is played, beside the
 * menu's button (top left) and the chat with the microphone (bottom left),
 * which are always there. All of it is in the page's menu too, where a
 * visitor pins what they want to keep.
 */
export const SCREEN_PARTS = [
    /** Who is here, and for a moderator their buttons. */
    "people",
    /** The visitor's party. */
    "party",
    /** What the game lets a visitor set (gameSettings.ts). */
    "settings",
    /** The visitor's name, picture and balance, for a game that sells. */
    "account",
] as const;
export type ScreenPart = (typeof SCREEN_PARTS)[number];

/**
 * Says what more stands over this game from the start. Without a word from
 * it, that is nothing. What a visitor pinned or took off stays the way they
 * left it. Say it after `hello`, and again whenever it changes: the people here
 * during the first round, then `[]`. An older page leaves things as they are.
 */
export function showOnScreen(
    parts: readonly ScreenPart[],
    win: Window = window
) {
    if (win.parent === win) return;
    win.parent.postMessage(
        {
            type: `${GAME_MESSAGE_PREFIX}screen`,
            parts: parts.filter((part) => SCREEN_PARTS.includes(part)),
        },
        pageOrigin(win.location)
    );
}
