import { controllerPanelOpen } from "@features/controller/controllerStore";
import { padInFront, pressMenuKey } from "@features/controller/pagePad";
import {
    GAME_MENU_KEY,
    isTypingTarget,
} from "@features/games/contract/gameInput";
import { placeHere } from "./menuPlace";

/** O, for Oncyber: on a keyboard what Start is on a controller. */
export const MENU_KEY = GAME_MENU_KEY;
/** The same key as `aria-keyshortcuts` and a key cap write it. */
export const MENU_KEY_LABEL = "O";

/** O on its own, pressed outside a text field. */
export const isMenuKey = (event: KeyboardEvent) =>
    event.code === MENU_KEY &&
    !event.repeat &&
    !event.isComposing &&
    !event.defaultPrevented &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    !isTypingTarget(event.target);

/**
 * Opens the Oncyber menu with its key, over a game, a space, the lobby or
 * Home. Anywhere else (the docs, the Studio) an O is only an O.
 */
export function watchMenuKey(target: Window = window) {
    const key = (event: KeyboardEvent) => {
        if (!isMenuKey(event) || !padInFront(target)) return;
        if (!controllerPanelOpen() && !placeHere()) return;
        event.preventDefault();
        pressMenuKey(target.document);
    };
    target.addEventListener("keydown", key);
    return () => target.removeEventListener("keydown", key);
}
