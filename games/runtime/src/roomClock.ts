/**
 * The party room's time, with a proven limit on how wrong it can be.
 *
 * Two players on an uneven route cannot tell it from two clocks that
 * disagree. A third clock both can ask, the room's, settles part of that.
 * The room's answer was written after the question left and before it came
 * back, so half the way there and back is the most it can be wrong by.
 * Every answer gives such a range for the difference between the room's
 * clock and this page's; the truth is in all of them, so what is left is
 * never wider than the quickest answer's, however slow the others were.
 *
 * The question is asked and timed in the game's own frame, so the hop to
 * the page counts as part of the way. No clock is compared across frames,
 * and the computer's date is never used.
 */

/** Two ordinary crystals drift apart by less than this, ms per ms. */
export const DRIFT = 0.0002;
/** Questions are asked quickly at first, then only to keep up with drift. */
export const FIRST_ASKS = 6;
export const FIRST_EVERY = 400;
export const THEN_EVERY = 10_000;
/** An answer slower than this proves too little to be worth keeping. */
const LATE = 2000;
/** Agreement for this long is stale: the page slept, or the room is gone. */
const STALE = 60_000;

export interface RoomTime {
    /** The room's time now, ms. Its zero means nothing; only compare. */
    time: number;
    /** The most `time` can be wrong by, ms. */
    error: number;
    /**
     * Whose time it is. "room": one clock, so the limit is proven. "edge":
     * the clock nearest each player; the limit also trusts those clocks to
     * agree as closely as the page says. Never compare one with the other.
     */
    source: "room" | "edge";
}

export function createRoomClock(
    ask: (id: number) => void,
    now: () => number = () => performance.now()
) {
    const asked = new Map<number, number>();
    let id = 0,
        count = 0,
        next = -Infinity;
    let from = 0,
        to = 0,
        at = 0,
        heard = -Infinity,
        source: unknown,
        kind: RoomTime["source"] = "room";
    // Browsers round their clock down, some to a whole millisecond. One
    // reading with a fraction shows this one is finer than that.
    let grain = 1;
    const read = () => {
        const t = now();
        if (!Number.isInteger(t)) grain = 0.1;
        return t;
    };
    const reset = () => {
        asked.clear();
        count = 0;
        next = heard = -Infinity;
        source = undefined;
    };
    return {
        reset,
        /** Call as often as the time is wanted. It asks when it is due. */
        time(): RoomTime | null {
            const t = read();
            if (t >= next) {
                next = t + (++count < FIRST_ASKS ? FIRST_EVERY : THEN_EVERY);
                for (const [old, sent] of asked)
                    if (t - sent > LATE) asked.delete(old);
                asked.set(++id, t);
                ask(id);
            }
            if (t - heard > STALE) return null;
            const wide = (t - at) * DRIFT;
            return {
                time: t + (from + to) / 2,
                error: (to - from) / 2 + wide,
                source: kind,
            };
        },
        /**
         * `answer`: the room's time. `room`: changes with the room's clock.
         * `within`: for an edge clock, how far it can be from the others, ms.
         */
        receive(
            which: unknown,
            answer: unknown,
            room?: unknown,
            within?: unknown
        ) {
            const sent = asked.get(which as number);
            if (sent === undefined) return;
            asked.delete(which as number);
            const t = read();
            if (!Number.isFinite(answer) || t - sent > LATE) return;
            const edge = within !== undefined;
            if (edge && !((within as number) >= 0)) return;
            const loose = grain + (edge ? (within as number) : 0);
            // Written between `sent` and `t`, each read up to a grain early.
            const low = (answer as number) - t - loose,
                high = (answer as number) - sent + loose;
            const wide = (t - at) * DRIFT;
            const lowest = Math.max(low, from - wide),
                highest = Math.min(high, to + wide);
            // Ranges that exclude each other: a clock stood still (a laptop
            // slept) or it is another room's. Only the newest one counts.
            const fresh =
                heard === -Infinity || room !== source || lowest > highest;
            from = fresh ? low : lowest;
            to = fresh ? high : highest;
            source = room;
            kind = edge ? "edge" : "room";
            at = heard = t;
        },
    };
}
