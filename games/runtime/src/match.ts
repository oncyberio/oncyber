/**
 * The real-time match channel between party members: 20 to 30 small
 * packets a second each, for games where members play each other (a rally,
 * a race). The slower relay (`net`) stays the place for turn state.
 *
 * The server enforces the limits below per sender and drops what exceeds
 * them, so this side paces itself to stay inside them: `state()` keeps
 * only the newest value (a late snapshot is worthless), `event()` queues
 * things that must each arrive (a hit, a point), and `pump()` sends what
 * the pace allows, once per frame.
 *
 * Packets may take two ways at once: straight to the other player, or by
 * the room (docs/games/direct.md). The page picks; a game never knows. With
 * `order`, which the party link and the matchmaker pass, the channel puts
 * back what one way alone gave for free. From any one sender:
 *
 *   - an event is handed over before any state sent after it;
 *   - a state is never handed over after a newer state, nor after an event
 *     sent later than it;
 *   - the last state arrives even if its packet was lost. A quarter of a
 *     second after a sender falls quiet, it goes once more, by the room, as
 *     what still holds now. Whoever has it already is not told twice.
 *
 * The limits are the server's (multiplayer/src/rooms/cyber/match/limits.ts)
 * and the page's (frontend/features/games/room/gameMatch.ts): the same three
 * numbers in all three files, held together by games/runtime/test/parity.test.mjs.
 */
/**
 * What a build says in `hello` (`match`) so that the page may use direct
 * links for it. 2: the order above holds whichever way a packet takes. A
 * build that says nothing keeps to the room, which has only one way.
 */
export const MATCH_PROTOCOL = 2;
/** Packets a second a member may send, averaged: the channel's limit. */
export const MATCH_RATE = 32;
/** How far ahead of the average a member may briefly get. */
export const MATCH_BURST = 16;
/**
 * The pace this side sends at: two under the limit, so a timer that fires
 * late and then catches up never crosses it.
 */
export const MATCH_SEND_RATE = 30;
/** Characters of JSON one packet may be on the wire, envelope included. */
export const MATCH_MAX_BYTES = 1200;
/** Events waiting for a send slot; older ones are dropped past this. */
export const MATCH_EVENT_QUEUE = 32;
/** How long a state says which event it follows: past this it has arrived. */
const EVENT_IN_FLIGHT_MS = 2000;
/** How long a state waits for the event it follows. The page has sent a lost
 * event again, by the room, after a second. */
const HOLD_MS = 1500;
/** The same, for an event from before the first packet heard: it may be on its
 * way, or this member may have arrived after it. */
const HOLD_NEW_MS = 300;
/** A sender this quiet sends its last state once more. */
const QUIET_MS = 250;

export type MatchKind = "state" | "event";
export interface MatchPacket {
    from: string;
    kind: MatchKind;
    seq: number;
    data: unknown;
}
export interface MatchChannelOptions {
    /**
     * Hands one packet to the page; `to` narrows it to one member. `sure`:
     * nothing follows this one, so the page must not risk losing it.
     */
    post(packet: unknown, to?: string, sure?: boolean): void;
    now?: () => number;
    /** Packets a second, at most MATCH_SEND_RATE. */
    rate?: number;
    /** Keep each sender's order across two ways, and hand packets over. */
    order?: {
        /** This client's member id, "" while unknown. */
        self(): string;
        /** Every packet `accept` lets through, in its sender's order. */
        deliver(packet: MatchPacket): void;
    };
}
export interface StateOptions {
    /**
     * For netcode that numbers its own samples (rollback): this state waits
     * for no event, is dropped for none, and is not sent a second time.
     */
    loose?: boolean;
}
/** What is known of one sender's packets. */
interface Heard {
    /** The first packet heard. */
    first: number;
    state: number;
    event: number;
    /** States handed over lately, to know a repeat by. */
    had: Set<number>;
    held: { packet: MatchPacket; after: number; until: number } | null;
}
export interface MatchStats {
    sent: number;
    /** Too large to send, or pushed out of a full event queue. */
    dropped: number;
    received: number;
    /** State packets that arrived after a newer one from the same sender. */
    stale: number;
    /** Packets the server reported dropping for rate or size. */
    limited: number;
}

/** Wire size the server measures: the JSON text of `[seq, kind, data]`. */
export function packetBytes(packet: unknown): number {
    try {
        return JSON.stringify(packet ?? null).length;
    } catch {
        return Infinity;
    }
}

export function createMatchChannel(options: MatchChannelOptions) {
    const now = options.now ?? (() => performance.now());
    const interval =
        1000 /
        Math.min(MATCH_SEND_RATE, Math.max(1, options.rate ?? MATCH_SEND_RATE));
    const stats: MatchStats = {
        sent: 0,
        dropped: 0,
        received: 0,
        stale: 0,
        limited: 0,
    };
    const events: { data: unknown; to?: string }[] = [];
    const lastState = new Map<string, number>();
    const { order } = options;
    let pending: { data: unknown; to?: string; loose: boolean } | null = null;
    let seq = 0;
    let nextAt = 0;
    // Keyed by recipient, "" for everyone: the newest event to each, and
    // the newest state that has not been sent a second time.
    const lastEvents = new Map<string, { seq: number; at: number }>();
    const lastStates = new Map<
        string,
        { seq: number; at: number; data: unknown }
    >();
    const heard = new Map<string, Heard>();

    /**
     * What a state says besides its value: `[again, after, id, seq, ...]`.
     * It is state `again` once more (0: it is new), and it follows event
     * `after`; the member `id` was sent event `seq` later still.
     */
    function mark(to: string, again: number) {
        const time = now();
        for (const [id, event] of lastEvents)
            if (time - event.at > EVENT_IN_FLIGHT_MS) lastEvents.delete(id);
        const after = Math.max(
            lastEvents.get("")?.seq ?? 0,
            (to && lastEvents.get(to)?.seq) || 0
        );
        const others: (string | number)[] = [];
        if (!to)
            for (const [id, event] of lastEvents)
                if (id && event.seq > after) others.push(id, event.seq);
        return again || after || others.length
            ? [again, after, ...others]
            : null;
    }

    function make(kind: 0 | 1, data: unknown, extra?: unknown) {
        let packet: unknown[] = [++seq, kind, data];
        if (packetBytes(packet) > MATCH_MAX_BYTES) {
            stats.dropped++;
            return false;
        }
        if (extra != null) {
            // A value that only just fits goes without its order.
            const marked = [...packet, extra];
            if (packetBytes(marked) <= MATCH_MAX_BYTES) packet = marked;
        }
        return packet;
    }
    function post(packet: false | unknown[], to?: string, sure = false) {
        if (!packet) return;
        if (sure) options.post(packet, to, true);
        else options.post(packet, to);
        stats.sent++;
    }
    function sendEvent({ data, to }: { data: unknown; to?: string }) {
        const packet = make(1, data);
        post(packet, to);
        if (!packet || !order) return;
        // One to everyone follows all that went before it.
        if (!to) lastEvents.clear();
        lastEvents.set(to ?? "", { seq, at: now() });
    }
    function sendPending(sure = false) {
        const { data, to, loose } = pending!;
        pending = null;
        const key = to ?? "";
        const packet = make(0, data, order && (loose ? 0 : mark(key, 0)));
        post(packet, to, sure && !!order);
        lastStates.delete(key);
        if (packet && order && !loose && !sure)
            lastStates.set(key, { seq, at: now(), data });
    }
    function sendAgain(key: string) {
        const { data, seq: again } = lastStates.get(key)!;
        lastStates.delete(key);
        const to = key || undefined;
        post(make(0, data, mark(key, again)), to, true);
    }
    /** Whose last state is due once more, or null. */
    function quiet(time: number) {
        for (const [key, last] of lastStates)
            if (
                time - last.at >= QUIET_MS &&
                !(pending && (pending.to ?? "") === key)
            )
                return key;
        return null;
    }

    function read(from: unknown, packet: unknown): MatchPacket | null {
        if (typeof from !== "string" || !from || !Array.isArray(packet))
            return null;
        const [n, kind, data] = packet;
        if (!Number.isInteger(n) || (kind !== 0 && kind !== 1)) return null;
        stats.received++;
        return { from, kind: kind === 0 ? "state" : "event", seq: n, data };
    }
    function release(peer: Heard) {
        const { packet } = peer.held!;
        peer.held = null;
        peer.state = packet.seq;
        peer.had.add(packet.seq);
        if (peer.had.size > 128)
            peer.had.delete(peer.had.values().next().value!);
        order!.deliver(packet);
    }
    /** The event never came (the room refused it, say): stop waiting. */
    function overdue(peer: Heard) {
        const { held } = peer;
        if (!held || now() < held.until) return;
        peer.event = Math.max(peer.event, held.after);
        release(peer);
    }

    return {
        stats,
        /** Replace the pending state and its optional single recipient. */
        state(
            data: unknown,
            to?: string,
            { loose = false }: StateOptions = {}
        ) {
            pending = { data, to, loose };
        },
        /** Something every receiver must get, in order. `to`: one member. */
        event(data: unknown, to?: string) {
            events.push({ data, to });
            if (events.length > MATCH_EVENT_QUEUE) {
                events.shift();
                stats.dropped++;
            }
        },
        /** Call once per frame. Sends at most one packet per pace interval. */
        pump() {
            const time = now();
            let sent = 0;
            // Catch up by at most two slots after a long frame, never a burst.
            if (nextAt < time - interval * 2) nextAt = time - interval * 2;
            while (nextAt <= time) {
                const event = events.shift();
                const again = event ? null : quiet(time);
                if (event) sendEvent(event);
                else if (again !== null) sendAgain(again);
                else if (pending) sendPending();
                else break;
                nextAt += interval;
                sent++;
            }
            for (const peer of heard.values()) overdue(peer);
            return sent;
        },
        /**
         * Send up to four waiting events and the newest state now, ahead
         * of the pace: for the last words before a tab is hidden, a game
         * leaves or a match ends, when no later frame will come to pump
         * them.
         */
        flush() {
            let sent = 0;
            while (events.length && sent < 4) {
                sendEvent(events.shift()!);
                nextAt = Math.max(nextAt, now()) + interval;
                sent++;
            }
            // No later frame will repeat what went out a moment ago.
            const key = pending ? pending.to ?? "" : null;
            for (const last of [...lastStates.keys()].slice(-4)) {
                if (last === key) continue;
                sendAgain(last);
                nextAt = Math.max(nextAt, now()) + interval;
                sent++;
            }
            if (pending) {
                sendPending(true);
                nextAt = Math.max(nextAt, now()) + interval;
                sent++;
            }
            return sent;
        },
        /**
         * A packet from the page. Null when malformed or a stale state.
         * With `order`, use `accept`: this one does not wait for anything.
         */
        receive(from: unknown, packet: unknown): MatchPacket | null {
            const message = read(from, packet);
            if (message && (packet as unknown[])[1] === 0) {
                if (message.seq <= (lastState.get(message.from) ?? 0)) {
                    stats.stale++;
                    return null;
                }
                lastState.set(message.from, message.seq);
            }
            return message;
        },
        /** A packet from the page, handed to `order.deliver` in its turn. */
        accept(from: unknown, packet: unknown) {
            const message = read(from, packet);
            if (!message || !order) return;
            const { seq: n } = message;
            let peer = heard.get(message.from);
            if (!peer) {
                peer = {
                    first: n,
                    state: 0,
                    event: 0,
                    had: new Set(),
                    held: null,
                };
                heard.set(message.from, peer);
            }
            if ((packet as unknown[])[1] === 1) {
                // Events keep their own order. The one a held state waits
                // for can no longer come once a later one has.
                if (peer.held && peer.held.packet.seq < n) release(peer);
                peer.event = Math.max(peer.event, n);
                order.deliver(message);
                // What the game did with it may have ended the match.
                if (
                    heard.get(message.from) === peer &&
                    peer.held &&
                    peer.held.after <= peer.event
                )
                    release(peer);
                return;
            }
            const extra: unknown = (packet as unknown[])[3];
            const newest = Math.max(peer.state, peer.held?.packet.seq ?? 0);
            if (n <= newest || (extra !== 0 && n < peer.event)) {
                stats.stale++;
                return;
            }
            const [again, all, ...others] = Array.isArray(extra) ? extra : [];
            if (peer.had.has(again)) {
                peer.state = Math.max(peer.state, n);
                return;
            }
            const mine = others.indexOf(order.self() || null);
            const event = mine < 0 ? 0 : others[mine + 1];
            const after = Math.max(
                Number.isInteger(all) ? all : 0,
                Number.isInteger(event) ? event : 0
            );
            const wait = after > peer.event && after < n;
            peer.held = {
                packet: message,
                after,
                until:
                    peer.held?.until ??
                    now() + (after > peer.first ? HOLD_MS : HOLD_NEW_MS),
            };
            if (wait) overdue(peer);
            else release(peer);
        },
        /** Drop the old seat's backlog and receive history, keeping totals. */
        reset() {
            events.length = 0;
            pending = null;
            nextAt = 0;
            lastState.clear();
            lastEvents.clear();
            lastStates.clear();
            heard.clear();
        },
        /** A sender starts over (reconnected, reloaded): accept its low seq. */
        forget(from: string) {
            lastState.delete(from);
            heard.delete(from);
        },
        /** The server said it dropped `count` of this client's packets. */
        limited(count: number) {
            stats.limited += Math.max(0, Math.floor(count) || 0);
        },
    };
}
export type MatchChannel = ReturnType<typeof createMatchChannel>;
