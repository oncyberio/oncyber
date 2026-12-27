import { useEffect, useRef, useSyncExternalStore } from "react";
import type {
    GameSetting,
    GameSettingValue,
} from "@features/games/contract/gameSettings";
import {
    oncyberMenuOpen,
    subscribeControllerSettings,
} from "@features/controller/controllerStore";
import { readTools, shown } from "@features/controller/pagePad";
import type { ExperienceShellAction } from "@features/content-host/ExperienceShell";
import type ChatPiece from "@features/social/ChatPiece";
import {
    shownId,
    useOnScreen,
    type Here,
    type Part,
    type PlaceKind,
} from "./onScreen";

/** One line of a menu: what it says, and what it does. */
export interface MenuRow {
    id: string;
    label: string;
    run(): void;
}
/** Whether a part stays on the screen of this place, and its switch. */
export interface Pinning {
    on: boolean;
    turn(): void;
}

/**
 * What the Oncyber menu knows about the place it is opened over. A page
 * says it with `useMenuPlace`; Home is read from the page (`placeHere`).
 */
export interface MenuPlace {
    title?: string;
    /** What it is told apart by: a space's id, a game's. Else its title. */
    id?: string;
    /** What it is for, which decides what is on its screen (./onScreen). */
    kind?: PlaceKind;
    /** What a game's maker asked to have there instead. */
    screen?: readonly Part[];
    /** How it stands, beside its name: "Paused", "8 here", "Live match". */
    line?: string;
    /** What the place says about itself: who made it, what is in it. */
    about?(): void;
    /** Everything the place can do, by name (./startActions). */
    tools?: ExperienceShellAction[];
    /** The chat with the microphone, which the menu draws too. */
    piece?: React.ComponentProps<typeof ChatPiece>;
    /** Home itself: behind it there is nothing to go back to. */
    home?: boolean;
    /** A game, with controls of its own (./controlsHere). */
    game?: boolean;
    /** The keys that play an emote at once here: "1 – 9". */
    emoteKeys?: string;
    /**
     * The way out this place already has. Nothing in the menu ever leaves
     * the party. Left out on Home, which has nothing behind it.
     */
    leave?(): void;
    /** Where that way out leads, when it isn't Home: "Back to lobby". */
    leaveLabel?: string;
    /** Gives the keyboard back to the world as the menu closes. */
    resume?(): void;
    /** What the page offers here right now: stop looking, a rematch. */
    rows?: MenuRow[];
    /** The place's sound follows the site's one switch (features/sound). */
    sound?: boolean;
    /** What the game lets a visitor set, drawn by the page. */
    settings?: {
        items: GameSetting[];
        change(id: string, value: GameSettingValue): void;
    };
    /** Settings the place has a panel of its own for. */
    settingsRows?: MenuRow[];
    /**
     * Whether the menu's key reaches the page from here. A game keeps the
     * keyboard to itself, so only one whose build hands the key over says so.
     */
    keyboard?: boolean;
}

/** In every space (three/factory/player/instance.js). */
export const SPACE_EMOTE_KEYS = "1 – 9";

/** The place as what is on its screen knows it. */
export const placeOf = ({ id, title, kind, screen }: MenuPlace): Here => ({
    place: id ?? title ?? "",
    kind: kind ?? "gallery",
    screen,
});

/** The pin of every part here, as its place keeps it. */
export function usePins(place: MenuPlace | null): (part: Part) => Pinning {
    const screen = useOnScreen(placeOf(place ?? {}));
    return (part) => {
        const own = place?.tools?.find(({ id }) => id === shownId(part));
        const on = own ? !!own.active : screen.has(part);
        return {
            on,
            turn: own ? own.onClick : () => screen.put(part, !on),
        };
    };
}

/** After a press on something over it, the world has the keyboard again. */
export function backToWorld(place: MenuPlace) {
    if (place.resume) place.resume();
    else (document.activeElement as HTMLElement | null)?.blur();
}

const places: { current: MenuPlace }[] = [];
const listeners = new Set<() => void>();
const tell = () => [...listeners].forEach((listener) => listener());
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
};

/** The place on this page, as the page last said it. */
export const menuPlace = (): MenuPlace | null =>
    places[places.length - 1]?.current ?? null;
readTools(() => menuPlace()?.tools ?? []);

/**
 * Says what this page is to the Oncyber menu, for as long as it is on
 * screen. An open menu follows what the page says now. Null for none.
 */
export function useMenuPlace(place: MenuPlace | null) {
    const latest = useRef(place);
    latest.current = place;
    const here = !!place;
    useEffect(() => {
        if (!here) return;
        places.push(latest);
        return () => {
            places.splice(places.indexOf(latest), 1);
            tell();
        };
    }, [here]);
    useEffect(tell);
}

/** The menu is up: a page's own panels make way for it. */
export const useOncyberMenuOpen = () =>
    useSyncExternalStore(
        subscribeControllerSettings,
        oncyberMenuOpen,
        () => false
    );

const HOME = '[data-machine="home-console"]';
const find = (selector: string) =>
    Array.from(document.querySelectorAll<HTMLElement>(selector)).find(shown);

/**
 * The place under the menu: what the page said, else Home as it is on the
 * page. Null anywhere else.
 */
export function placeHere(): MenuPlace | null {
    const said = menuPlace();
    if (said) return said;
    return find(HOME) ? { title: "Oncyber", home: true, keyboard: true } : null;
}

/** The place under an open menu, live. */
export function usePlaceHere(): MenuPlace | null {
    const said = useSyncExternalStore(subscribe, menuPlace, () => null);
    // Home doesn't change under a menu: read as it opens.
    const found = useRef<MenuPlace | null>();
    if (said) return said;
    return (found.current ??= placeHere());
}
