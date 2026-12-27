import { useSyncExternalStore } from "react";

/**
 * What stands over the 3D while the Start screen is closed, beside the
 * menu's button and the chat with the microphone, which are always there
 * (docs/plans/start-screen/README.md).
 *
 * The world has the rest of the screen to itself. A gallery and a hangout
 * begin with what Oncyber made them with, a game with nothing but what its
 * maker asks for. Controls always stay in the menu.
 * A pinned panel stays over the world here, also the next time, and what is
 * taken off stays away the same way.
 */

/** A game to play, a space to look at, or a place to be with people. */
export type PlaceKind = "game" | "gallery" | "hangout";

/** The menu's own panels, which a pin keeps down the side of the world. */
export const PANELS = ["people", "party", "settings"] as const;
export type PanelPart = (typeof PANELS)[number];
/** The emotes, and the visitor, top right. */
const PIECES = ["emotes", "account"] as const;
export type Part = PanelPart | (typeof PIECES)[number];
const PARTS: readonly string[] = [...PIECES, ...PANELS];
export const isPart = (id: unknown): id is Part =>
    typeof id === "string" && PARTS.includes(id);

/** What a game asks for (games/runtime/src/screen.ts), if it makes sense. */
export const readParts = (raw: unknown): Part[] | undefined =>
    Array.isArray(raw) ? raw.slice(0, 32).filter(isPart) : undefined;

export interface Here {
    /** Its id or address: every place is as its visitor left it. */
    place: string;
    kind: PlaceKind;
    /** What a game's maker wants on it, in place of what games begin with. */
    screen?: readonly Part[];
}

/**
 * A part's own switch, as one of its place's actions: `active` says whether
 * the part is on the screen, and a press turns it round. For a world behind
 * a frame, which keeps this for what it draws itself. Never drawn.
 */
export const shownId = (part: Part) => `${part}-shown`;

const STARTS: Record<PlaceKind, readonly Part[]> = {
    // Nothing in the way of the game.
    game: [],
    gallery: ["account"],
    hangout: ["emotes", "account"],
};
/** What a place begins with, before its visitor changes anything. */
export const starts = (part: Part, { kind, screen }: Here) =>
    (screen ?? STARTS[kind]).includes(part);

type Choices = Partial<Record<Part, boolean>>;
/** By place, the one last changed at the end. */
type State = ReadonlyMap<string, Choices>;
const NOTHING: State = new Map();
const KEY = "oncyber:on-screen";
/** Places remembered: more than anyone goes back to. */
const MOST_PLACES = 60;

function read(): State {
    try {
        const said = JSON.parse(localStorage.getItem(KEY) || "[]");
        return new Map(
            (said as [string, Choices][])
                .filter(([place, choices]) => place && choices)
                .map(([place, choices]) => [
                    place,
                    Object.fromEntries(
                        Object.entries(choices).filter(
                            ([part, on]) =>
                                isPart(part) && typeof on === "boolean"
                        )
                    ),
                ])
        );
    } catch {
        // No storage, or something else under the name.
        return NOTHING;
    }
}

let state: State | undefined;
const now = () => (state ??= typeof window === "undefined" ? NOTHING : read());
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
};
const put = (next: State | undefined) => {
    state = next;
    listeners.forEach((listener) => listener());
};
const stands = (all: State, part: Part, here: Here) =>
    all.get(here.place)?.[part] ?? starts(part, here);

/** Whether a part is on the screen in this place. */
export const onScreen = (part: Part, here: Here) => stands(now(), part, here);

/** Puts a part on the screen of this place, or takes it off. */
export function putOnScreen(part: Part, here: Here, on: boolean) {
    if (onScreen(part, here) === on) return;
    const next = new Map(now());
    const { [part]: _, ...choices } = next.get(here.place) ?? {};
    next.delete(here.place);
    // As the place begins is nothing to remember: that can change.
    if (starts(part, here) !== on) choices[part] = on;
    if (Object.keys(choices).length) next.set(here.place, choices);
    for (const place of next.keys())
        if (next.size > MOST_PLACES) next.delete(place);
    try {
        localStorage.setItem(KEY, JSON.stringify([...next]));
    } catch {
        /* private mode: it holds until the page is closed */
    }
    put(next);
}

/** For tests: as on a first visit. */
export const forgetOnScreen = () => put(undefined);

/** The parts that are on the screen here, and their switch. */
export function useOnScreen(here: Here) {
    const current = useSyncExternalStore(subscribe, now, () => NOTHING);
    return {
        has: (part: Part) => stands(current, part, here),
        put: (part: Part, on: boolean) => putOnScreen(part, here, on),
    };
}
