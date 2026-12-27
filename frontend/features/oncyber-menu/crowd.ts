import { useEffect, useRef, useSyncExternalStore } from "react";

/** Someone in the same place as the visitor. */
export interface PersonHere {
    id: string;
    name: string;
    avatar?: string;
    isLocal?: boolean;
    /** They look after the place too: nobody mutes or removes them here. */
    role?: string;
    /**
     * Whether their microphone is on. Left out for who can't speak, null
     * where the place can't tell.
     */
    mic?: boolean | null;
}

/** Someone who asks to be heard, or to show their screen. */
export interface PersonAsking {
    id: string;
    name: string;
    avatar?: string;
    /** "asks to speak" */
    what: string;
}

/**
 * Who is here and what this visitor may do about them, as the place says it.
 * The list down the side of the world and the menu's People panel both draw
 * this, so they never disagree.
 */
export interface Crowd {
    people: readonly PersonHere[];
    /** Everyone here, when the list only has those nearby. */
    count: number;
    asks: readonly PersonAsking[];
    /** Why the last answer or step did not go through. */
    error?: string;
    onAnswer?(id: string, yes: boolean): void;
    /** Left out for a visitor who may not. */
    onMute?(id: string): void;
    onRemove?(id: string): void;
    /** Opens the place's own People panel, with everything else. */
    onOpen?(): void;
}

let said: { current: Crowd } | null = null;
let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
};
const nobody = () => null;

/** Says who is here, for as long as the caller is on the page. */
export function useSayCrowd(crowd: Crowd) {
    const latest = useRef(crowd);
    latest.current = crowd;
    useEffect(() => {
        said = latest;
        return () => {
            if (said !== latest) return;
            said = null;
            tell();
        };
    }, []);
    useEffect(tell);
}
export const useCrowd = (): Crowd | null =>
    useSyncExternalStore(subscribe, () => said?.current ?? null, nobody);

/**
 * Where the list stands with everything else that is pinned (./Pinned). It
 * stands by itself where nothing else can be.
 */
export function setPeopleSlot(next: HTMLElement | null) {
    if (slot === next) return;
    slot = next;
    tell();
}
export const usePeopleSlot = () =>
    useSyncExternalStore(subscribe, () => slot, nobody);
