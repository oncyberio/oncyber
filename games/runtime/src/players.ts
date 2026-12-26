/**
 * Several people on one computer, each with a controller. The page asks a
 * second controller to join, gives that person a place in the party (an
 * ordinary roster member that has `with`, roster.ts) and tells the game
 * whose each controller is; the readers in pad.ts, rumble.ts and
 * deviceControls.ts then answer for one person at a time. Only a game
 * whose game.json says `party.local` hears of them. See
 * docs/games/controllers.md, "Two people, two controllers".
 */

/** page -> game: `{ players }`, whose each controller is. */
export const PLAYERS_MESSAGE = "pad-players";
/** People on one computer, the visitor included. */
export const LOCAL_MAX = 4;

/** A controller that isn't the visitor's own. */
export interface PadPlayer {
    /** Their member id; "" while the page is still asking who holds it. */
    id: string;
    /** `Gamepad.index`; -1 while theirs is unplugged. */
    pad: number;
}

let players: readonly PadPlayer[] = [];
const listeners = new Set<(players: readonly PadPlayer[]) => void>();

/** A bounded copy; anything malformed drops out. */
export function readPadPlayers(value: unknown): PadPlayer[] {
    if (!Array.isArray(value)) return [];
    const ids = new Set<string>(),
        pads = new Set<number>();
    const out: PadPlayer[] = [];
    for (const one of value.slice(0, 16)) {
        const id = typeof one?.id === "string" ? one.id.slice(0, 64) : null;
        const pad = Number.isInteger(one?.pad) && one.pad >= 0 ? one.pad : -1;
        if (id === null || (!id && pad < 0)) continue;
        if ((id && ids.has(id)) || (pad >= 0 && pads.has(pad))) continue;
        ids.add(id);
        pads.add(pad);
        out.push({ id, pad });
    }
    return out;
}

export function setPadPlayers(next: readonly PadPlayer[]) {
    const same =
        next.length === players.length &&
        next.every(
            (one, i) => one.id === players[i].id && one.pad === players[i].pad
        );
    if (same) return;
    players = next.map(({ id, pad }) => ({ id, pad }));
    for (const listener of [...listeners]) {
        try {
            listener(players);
        } catch {
            // One listener's error must not stop the others.
        }
    }
}

/** The other people on this computer now, in the order they joined. */
export const padPlayers = (): readonly PadPlayer[] =>
    players.filter((one) => one.id);

/** Calls `listener` when someone joins, leaves or changes controller. */
export function onPadPlayers(
    listener: (players: readonly PadPlayer[]) => void
): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}

/**
 * Whose a controller is: "" the visitor's, a member id someone else's, and
 * null nobody's yet (the page is asking, and no game should answer it).
 */
export function padOwner(index: number): string | null {
    const one = players.find((player) => player.pad === index);
    return one ? one.id || null : "";
}
/** The controller of one of the other people; -1 without one. */
export const padOf = (id: string): number =>
    players.find((player) => player.id === id)?.pad ?? -1;
/** True for a member who plays on this computer beside the visitor. */
export const isPadPlayer = (id: string): boolean =>
    !!id && players.some((player) => player.id === id);
