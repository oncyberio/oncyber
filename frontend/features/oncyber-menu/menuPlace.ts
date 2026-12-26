import { useEffect, useRef, useSyncExternalStore } from "react";
import type {
    GameSetting,
    GameSettingValue,
} from "@features/games/contract/gameSettings";
import {
    oncyberMenuOpen,
    subscribeControllerSettings,
} from "@features/controller/controllerStore";
import { shown } from "@features/controller/pagePad";

/** One line of a menu: what it says, and what it does. */
export interface MenuRow {
    id: string;
    label: string;
    run(): void;
}
/** Someone in the same place as the visitor. */
export interface MenuPerson {
    id: string;
    name: string;
    avatar?: string;
}

/**
 * What the Oncyber menu knows about the place it is opened over. A page
 * says it with `useMenuPlace`; the lobby and Home are read from the page
 * (`placeHere`).
 */
export interface MenuPlace {
    title?: string;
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
    /** Who else is here now. */
    people?: MenuPerson[];
    /** Opens the place's own People panel. */
    openPeople?(): void;
    /**
     * Whether the menu's key reaches the page from here. A game keeps the
     * keyboard to itself, so only one whose build hands the key over says so.
     */
    keyboard?: boolean;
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
const LOBBY_BACK = ".lobby-place .back-button";
const find = (selector: string) =>
    Array.from(document.querySelectorAll<HTMLElement>(selector)).find(shown);

/**
 * The place under the menu: what the page said, else the lobby or Home as
 * they are on the page. Null anywhere else.
 */
export function placeHere(): MenuPlace | null {
    const said = menuPlace();
    if (said) return said;
    const back = find(LOBBY_BACK);
    if (back)
        return {
            title: "Lobby",
            leave: () => back.click(),
            sound: true,
            keyboard: true,
        };
    return find(HOME) ? { title: "Oncyber", keyboard: true } : null;
}

/** The place under an open menu, live. */
export function usePlaceHere(): MenuPlace | null {
    const said = useSyncExternalStore(subscribe, menuPlace, () => null);
    // The lobby and Home don't change under a menu: read as it opens.
    const found = useRef<MenuPlace | null>();
    if (said) return said;
    return (found.current ??= placeHere());
}
