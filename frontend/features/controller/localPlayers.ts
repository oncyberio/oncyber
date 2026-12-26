import {
    connectedPads,
    lastDevice,
    readPadState,
    type PadReading,
} from "../../../games/runtime/src/pad";
import { LOCAL_MAX, setPadPlayers } from "../../../games/runtime/src/players";
import { rumble } from "../../../games/runtime/src/rumble";
import { consoleInput, padInFront } from "./pagePad";

/**
 * Several people on one computer, a controller each. The visitor is player
 * one, with the keyboard and the first controller they touch. A button on
 * another controller asks whether that is someone else; if it is, they
 * travel with the visitor and count as one more in the party of every game
 * that takes them (features/games/room/localParty.ts). They have no account,
 * no chat and no voice.
 *
 * The page a visitor is on watches the controllers. Everyone who joined is
 * kept for the tab, so the lobby, a space and a game agree on who is here.
 */

export interface LocalAvatar {
    id: string;
    name: string;
    url: string;
    image: string;
}
const regular = (key: string, name: string): LocalAvatar => ({
    id: `regulars-${key}`,
    name,
    url: `/models/regulars/${key}.vrm`,
    image: `/models/regulars/${key}.webp`,
});
/** Who the others can be: the Regulars. A test keeps it level with the catalogue. */
export const LOCAL_AVATARS: readonly LocalAvatar[] = [
    regular("tide", "Tide"),
    regular("ember", "Ember"),
    regular("lime", "Lime"),
    regular("orange", "Orange"),
    regular("haze", "Haze"),
    regular("lemon", "Lemon"),
    regular("orbit", "Orbit"),
    regular("luna", "Luna"),
    regular("lumen", "Lumen"),
    regular("summer", "Summer"),
    regular("zenith", "Zenith"),
    regular("reed", "Reed"),
    regular("onyx", "Onyx"),
    regular("rex", "Rex"),
    regular("bramble", "Bramble"),
];
export const localAvatar = (id: string) =>
    LOCAL_AVATARS.find((one) => one.id === id) ?? LOCAL_AVATARS[0];

export interface LocalPlayer {
    /** A label on this device, never proof of identity or account access. */
    displayName?: string;
    /** 2 to 4: "Player 2". */
    slot: number;
    /** `Gamepad.index`; -1 while it is unplugged. */
    pad: number;
    padId: string;
    avatar: string;
}
export interface LocalState {
    players: readonly LocalPlayer[];
    /** The controller the page is asking about, as the player it would be. */
    asking: LocalPlayer | null;
    /**
     * Controllers nobody has claimed, while there is room for someone: the
     * press that brings up the question must not move the visitor.
     */
    spare: readonly number[];
    /** Waiting for a button, after "Add a player" in the Controller panel. */
    adding: boolean;
    /** Something to say about them, for a moment. */
    note: string;
}

/** An unplugged controller has this long to come back. */
export const AWAY_MS = 20_000;
/** A question nobody answers goes away. */
export const ASK_MS = 15_000;
const NOTE_MS = 4_000;
const KEY = "oncyber:local-players";
const LAST_AVATAR = "oncyber:local-player-avatar";

const EMPTY: LocalState = Object.freeze({
    players: Object.freeze([]) as readonly LocalPlayer[],
    asking: null,
    spare: Object.freeze([]) as readonly number[],
    adding: false,
    note: "",
}) as LocalState;
let state = EMPTY;
const listeners = new Set<() => void>();
export const localPlayers = () => state;
export const noLocalPlayers = () => EMPTY;

export function readLocalPlayers(value: unknown): LocalPlayer[] {
    if (!Array.isArray(value)) return [];
    const slots = new Set<number>();
    return value.slice(0, LOCAL_MAX - 1).flatMap((one) => {
        const slot = one?.slot;
        if (!Number.isInteger(slot) || slot < 2 || slot > LOCAL_MAX) return [];
        if (slots.has(slot)) return [];
        slots.add(slot);
        return [
            {
                slot,
                pad: Number.isInteger(one.pad) && one.pad >= 0 ? one.pad : -1,
                padId: String(one.padId ?? "").slice(0, 200),
                avatar: localAvatar(one.avatar).id,
                ...(typeof one.displayName === "string" &&
                one.displayName.trim()
                    ? { displayName: one.displayName.trim().slice(0, 64) }
                    : {}),
            },
        ];
    });
}
function stored() {
    try {
        return readLocalPlayers(
            JSON.parse(sessionStorage.getItem(KEY) ?? "null")
        );
    } catch {
        return [];
    }
}

/** The SDK's readers on this page: another player's pad is never player one's. */
function sharePads() {
    const { players, spare } = state;
    setPadPlayers([
        ...players.map(({ slot, pad }) => ({ id: `player-${slot}`, pad })),
        ...spare.map((pad) => ({ id: "", pad })),
    ]);
}
function set(next: Partial<LocalState>, keep = true) {
    const before = state;
    state = { ...state, ...next };
    state.spare = spareNow();
    if (state.players !== before.players && keep)
        try {
            if (state.players.length)
                sessionStorage.setItem(KEY, JSON.stringify(state.players));
            else sessionStorage.removeItem(KEY);
        } catch {
            // Kept for this page only.
        }
    sharePads();
    for (const listener of [...listeners]) listener();
}

let following = false;
export function subscribeLocalPlayers(listener: () => void) {
    if (!following) {
        following = true;
        // The lobby and the world open over it are two documents.
        window.addEventListener("storage", (event) => {
            if (event.key === KEY) set({ players: stored() }, false);
        });
        const players = stored();
        if (players.length) set({ players }, false);
    }
    listeners.add(listener);
    return () => void listeners.delete(listener);
}

let noteTimer: ReturnType<typeof setTimeout> | undefined;
export function sayToPlayers(note: string) {
    clearTimeout(noteTimer);
    set({ note });
    if (note) noteTimer = setTimeout(() => set({ note: "" }), NOTE_MS);
}

let limit = LOCAL_MAX;
/** How many the world on this page takes; 1 asks nobody (useLocalPlayers.ts). */
export function setLocalLimit(most: number) {
    limit = most;
    if (limit < 2 && (state.asking || state.adding))
        set({ asking: null, adding: false });
}
/** Whether one more could join here. */
export const roomForLocal = () => freeSlot() > 0;
export const freeSlot = () => {
    if (state.players.length + 1 >= limit) return 0;
    for (let slot = 2; slot <= LOCAL_MAX; slot++)
        if (!state.players.some((one) => one.slot === slot)) return slot;
    return 0;
};
function firstAvatar() {
    let last = "";
    try {
        last = localStorage.getItem(LAST_AVATAR) ?? "";
    } catch {
        // Private browsing: the first one.
    }
    const taken = new Set(state.players.map((one) => one.avatar));
    const free = LOCAL_AVATARS.filter((one) => !taken.has(one.id));
    return (free.find((one) => one.id === last) ?? free[0]).id;
}

type Pad = ReturnType<typeof connectedPads>[number] & { index?: number };
const indexed = () =>
    (connectedPads() as Pad[]).map((pad, at) => ({
        pad,
        index: pad.index ?? at,
        id: pad.id ?? "",
    }));
/** A button, not a stick: a worn stick drifts on its own. */
const pressed = (pad: Pad) => pad.buttons.some((button) => button?.pressed);

function spareNow(): readonly number[] {
    const { players, asking, adding, spare } = state;
    const open = asking || (freeSlot() && (first >= 0 || adding));
    const next = open
        ? indexed()
              .map((one) => one.index)
              .filter(
                  (index) =>
                      index !== first &&
                      !same.has(index) &&
                      !players.some((one) => one.pad === index)
              )
        : [];
    return next.join() === spare.join() ? spare : next;
}

/** Player one's controller, once they have pressed something on it. */
let first = -1;
/** Controllers that are player one's too, because they said so. */
const same = new Set<number>();
/** Since when each player's controller has been gone, by slot. */
const awaySince = new Map<number, number>();
let askedAt = 0;
let previous: PadReading | undefined;
/** Buttons still down from the press that asked, or opened the panel. */
const down = new Set<number>();

/** "Add a player": the next button pressed is theirs, even on the one pad. */
export function addLocalPlayer() {
    if (!freeSlot()) return;
    const pads = indexed();
    for (const { index, pad } of pads) if (pressed(pad)) down.add(index);
    // Player one uses the keyboard: the controller they have is free to give.
    if (lastDevice() !== "gamepad") first = -1;
    same.clear();
    askedAt = performance.now();
    set({ adding: true, note: "" });
}
export function removeLocalPlayer(slot: number) {
    const gone = state.players.find((one) => one.slot === slot);
    if (!gone) return;
    awaySince.delete(slot);
    // Not asked about again until it is plugged in anew or added by hand.
    if (gone.pad >= 0) same.add(gone.pad);
    set({ players: state.players.filter((one) => one !== gone) });
}
function ask(index: number, padId: string, now: number) {
    askedAt = now;
    down.add(index);
    previous = undefined;
    if (first === index) first = -1;
    set({
        adding: false,
        note: "",
        asking: { slot: freeSlot(), pad: index, padId, avatar: firstAvatar() },
    });
}
function join(player: LocalPlayer) {
    if (first === player.pad) first = -1;
    same.delete(player.pad);
    down.add(player.pad);
    set({
        adding: false,
        asking: null,
        players: [...state.players, player].sort((a, b) => a.slot - b.slot),
    });
    void rumble("select", { player: `player-${player.slot}` });
}

/** The console's own player sheet already obtained confirmation. */
export function joinLocalPlayer(
    index: number,
    avatar: string,
    displayName?: string
) {
    const device = indexed().find((one) => one.index === index);
    const slot = freeSlot();
    if (!device || !slot || state.players.some((one) => one.pad === index))
        throw new Error("Controller or local player slot unavailable");
    join({
        slot,
        pad: index,
        padId: device.id,
        avatar: localAvatar(avatar).id,
        ...(displayName ? { displayName } : {}),
    });
}

export function joinAsked() {
    const { asking } = state;
    if (!asking) return;
    try {
        localStorage.setItem(LAST_AVATAR, asking.avatar);
    } catch {
        // Asked again next time.
    }
    join(asking);
    sayToPlayers(`Player ${asking.slot} is in. You go into games together.`);
}
/** Not someone else: the controller is player one's as well. */
export function declineAsked() {
    if (state.asking) same.add(state.asking.pad);
    set({ asking: null, adding: false });
}
export function turnAvatar(by: 1 | -1) {
    const { asking } = state;
    if (!asking) return;
    const taken = new Set(state.players.map((one) => one.avatar));
    const free = LOCAL_AVATARS.filter((one) => !taken.has(one.id));
    const at = free.findIndex((one) => one.id === asking.avatar);
    const next = free[(at + by + free.length) % free.length];
    set({ asking: { ...asking, avatar: next.id } });
}

/** One look at the controllers. Exported for tests; `watchLocalPlayers` runs it. */
export function stepLocalPlayers(now: number, manualJoin = false) {
    const pads = indexed();
    // Browsers list no pad at all until one is pressed on this page.
    if (!pads.length && !awaySince.size && !state.players.length) {
        first = -1;
        if (state.asking) set({ asking: null });
        return;
    }
    const here = new Map(pads.map((one) => [one.index, one]));
    if (!here.has(first)) first = -1;
    for (const index of [...same]) if (!here.has(index)) same.delete(index);
    for (const index of [...down])
        if (!here.has(index) || !pressed(here.get(index)!.pad))
            down.delete(index);

    if (pads.length || awaySince.size) {
        let players = state.players;
        const owned = () =>
            new Set(players.filter((p) => p.pad >= 0).map((p) => p.pad));
        for (const player of players) {
            if (player.pad >= 0 && here.has(player.pad)) continue;
            // Back in, perhaps in another place in the browser's list.
            const taken = owned();
            const back = pads.find(
                (one) =>
                    one.id === player.padId &&
                    !taken.has(one.index) &&
                    one.index !== first &&
                    one.index !== state.asking?.pad
            );
            if (back) {
                awaySince.delete(player.slot);
                same.delete(back.index);
                players = players.map((one) =>
                    one.slot === player.slot ? { ...one, pad: back.index } : one
                );
                continue;
            }
            const since = awaySince.get(player.slot);
            if (since === undefined) awaySince.set(player.slot, now);
            if (since !== undefined && now - since > AWAY_MS) {
                awaySince.delete(player.slot);
                players = players.filter((one) => one.slot !== player.slot);
            } else if (player.pad >= 0)
                players = players.map((one) =>
                    one.slot === player.slot ? { ...one, pad: -1 } : one
                );
        }
        if (players !== state.players) set({ players });
    }

    // Home listens for A on a spare pad itself. Still track disconnects
    // and held buttons so a transition can't ask or confirm a second time.
    if (manualJoin && !state.adding && !state.asking) {
        // Home reserves the first unclaimed pad even before P1 presses it.
        // Otherwise, reconnecting P2 could claim P1's identical controller.
        if (first < 0 && state.players.every((p) => here.has(p.pad))) {
            first =
                pads.find(
                    ({ index }) => !state.players.some((p) => p.pad === index)
                )?.index ?? -1;
        }
        for (const { index, pad } of pads) {
            if (!pressed(pad)) continue;
            down.add(index);
        }
        return;
    }
    const { asking, adding } = state;
    if (asking) {
        const one = here.get(asking.pad);
        if (!one || now - askedAt > ASK_MS) return set({ asking: null });
        const reading = readPadState(one.pad, previous);
        previous = reading;
        if (down.has(asking.pad)) return;
        const { buttons } = reading;
        if (Object.values(buttons).some((button) => button.down)) askedAt = now;
        if (buttons["button-a"].down) return joinAsked();
        if (buttons["button-b"].down) return declineAsked();
        if (buttons["dpad-left"].down) turnAvatar(-1);
        if (buttons["dpad-right"].down) turnAvatar(1);
        return;
    }
    if (adding && now - askedAt > ASK_MS) return set({ adding: false });
    const owned = new Set(state.players.map((one) => one.pad));
    for (const { index, id, pad } of pads) {
        if (owned.has(index) || down.has(index) || !pressed(pad)) continue;
        if (adding ? index !== first : first >= 0 && index !== first) {
            if (same.has(index) || !freeSlot()) continue;
            return ask(index, id, now);
        }
        if (first < 0) first = index;
    }
    if (spareNow() !== state.spare) set({});
}

/** Runs while a controller is connected and this page is the one in use. */
export function watchLocalPlayers() {
    let frame = 0;
    const loop = () => {
        frame = requestAnimationFrame(loop);
        if (padInFront()) stepLocalPlayers(performance.now(), !!consoleInput());
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
}

/** For tests. */
export function resetLocalPlayers() {
    askedAt = 0;
    clearTimeout(noteTimer);
    first = -1;
    same.clear();
    down.clear();
    awaySince.clear();
    previous = undefined;
    limit = LOCAL_MAX;
    set(EMPTY);
}
