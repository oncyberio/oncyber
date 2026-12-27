import { controlsOf } from "./controls.ts";
import type { DeviceInput } from "./devices.ts";
import {
    cleanLayout,
    padMap,
    setPadLayout,
    type PadLayout,
    type PadMap,
    type PadPresetInput,
} from "./padLayout.ts";

/**
 * Where the player's own buttons are kept. On Oncyber the page keeps them
 * for each game and draws the screen that changes them; a game opened on
 * its own keeps them in the browser and draws it itself (padRemap.ts).
 * `bindPageKeys` and `bindSessionKeys` make the link. See
 * docs/games/controllers.md.
 *
 * The message goes both ways. The game sends `{ map, controls }`, what can
 * be changed and everything a player can do (controls.ts), when it starts;
 * `{ open: true }` to have the page show the screen; `{ layout }` after a
 * change on a screen of its own. The page sends `{ layout }`, with
 * `{ ask: true }` when it wants the map and the controls again, and
 * `{ closed: true }` when the player is done.
 */
export const PAD_LAYOUT_MESSAGE = "pad-layout";

/** Where a browser keeps a game's layout, here and on the page. */
export const padLayoutKey = (game: string) => `oncyber:pad-layout:${game}`;

export function storedLayout(game: string, map?: PadMap): PadLayout {
    try {
        return cleanLayout(
            JSON.parse(localStorage.getItem(padLayoutKey(game)) ?? "null"),
            map
        );
    } catch {
        return {}; // a sandboxed frame, or private browsing
    }
}
export function storeLayout(game: string, layout: PadLayout) {
    try {
        if (Object.keys(layout).length)
            localStorage.setItem(padLayoutKey(game), JSON.stringify(layout));
        else localStorage.removeItem(padLayoutKey(game));
    } catch {
        // Kept for this visit.
    }
}

export interface PadLinkOptions {
    game: string;
    input: DeviceInput;
    presets?: readonly PadPresetInput[];
    post(message: object): void;
    /** Input stops while the game's own screen is open. */
    hold?(): void;
    release?(): void;
}
export interface PadLink extends PadLinkOptions {
    readonly map: PadMap;
    /** True once the page has spoken: it draws the screen and remembers. */
    readonly page: boolean;
    /** Called once when the page closes the screen this game opened. */
    closed?: () => void;
    /** Uses a layout and keeps it. */
    choose(layout: PadLayout): void;
}

let link: PadLink | undefined;
/** The running game's link, or undefined before its keys are bound. */
export const padLink = () => link;

export function linkPadLayout(options: PadLinkOptions) {
    const map = padMap(options.input, options.presets);
    let page = false;
    const mine: PadLink = {
        ...options,
        map,
        get page() {
            return page;
        },
        choose(layout) {
            const next = cleanLayout(layout, map);
            setPadLayout(next);
            if (page) options.post({ layout: next });
            else storeLayout(options.game, next);
        },
    };
    // Keys alone are worth showing too, with no button to move.
    const controls = controlsOf(options.input);
    const offer = () => {
        if (map.groups.length || controls.length)
            options.post({
                ...(map.groups.length ? { map } : {}),
                ...(controls.length ? { controls } : {}),
            });
    };
    if (map.groups.length) {
        link = mine;
        setPadLayout(storedLayout(options.game, map));
    }
    offer();
    return {
        receive(data: any) {
            // A nested interface names no buttons, and still draws them.
            const known = map.groups.length ? map : undefined;
            page = true;
            if (data?.closed === true) {
                const closed = mine.closed;
                mine.closed = undefined;
                return closed?.();
            }
            setPadLayout(cleanLayout(data?.layout, known));
            if (data?.ask === true) offer();
        },
        dispose() {
            if (link !== mine) return;
            link = undefined;
            setPadLayout({});
        },
    };
}
