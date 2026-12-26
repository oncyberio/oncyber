/**
 * When a game draws a picture, and how sharp it is. A screen that asks 120
 * times a second gets one every time while the machine keeps up. When it
 * can't (it is hot, or busy with something else as well), an even picture
 * for every other time is far better to play than a stumble between the
 * two, so that comes first; sharpness goes only when even that is too much.
 * Both come back once there is room.
 *
 *     const pace = createPace({ top: phoneView() ? 60 : Infinity });
 *     const tick = (now) => {
 *         requestAnimationFrame(tick);
 *         if (paused) return pace.rest();
 *         if (!pace.beat(now)) return;
 *         session.tick((now - last) / 1000);
 *         last = now;
 *     };
 *
 * Nothing in here knows a browser: `beat` is called each time the screen
 * asks, with the time it gives, and says whether to draw now. See
 * docs/games/performance.md.
 */

/** No fast screen is brought below this many pictures a second. */
const LEAST = 57;
/** How sharp: all of it, then step by step less. */
export const SHARP = [1, 0.85, 0.72, 0.6, 0.5] as const;
/** Longer than this and nothing was being drawn: loading, another tab. */
const STALL = 120;
/** What follows such a stop says nothing about the machine either (ms). */
const SETTLE = 1500;
/**
 * How long a look at the frames is, and how many late ones are too many:
 * fewer when it is plain that the chip is what they waited for.
 */
const LOOK = 2000;
const MANY = 0.1;
const SOME = 0.03;
const FEW = 0.02;
/** Before the first try at more again; each that fails doubles it. */
const SOON = 20e3;
const LATE = 300e3;

const middle = (list: number[], at = 0.5) =>
    [...list].sort((a, b) => a - b)[Math.floor(list.length * at)];

/** When there was last more of it, when to try next, and how long after. */
type Way = { up: number; next: number; wait: number };

export interface Pace {
    /** The screen asks, at `now` (ms): is there a picture this time? */
    beat(now: number): boolean;
    /** Nothing is being drawn just now, on purpose (paused, hidden). */
    rest(): void;
    /**
     * How long the chip took over a picture, now and then (ms), when the
     * game can tell: WebGPU's `queue.onSubmittedWorkDone()`. It works
     * without, a little slower to see that the chip is what is late.
     */
    took(ms: number): void;
    /** Of all the points a picture can have, as a side of it: 1 is all. */
    readonly sharp: number;
    /** Pictures a second it is drawing at, once it knows the screen. */
    readonly rate: number;
}

/** `top` is the most pictures a second it ever draws. */
export function createPace({ top = Infinity }: { top?: number } = {}): Pace {
    let asked = -Infinity;
    let drawn = -Infinity;
    let from = -Infinity;
    /** From one time the screen asks to the next (ms), once known. */
    let gap = 0;
    /** A picture for each time it asks, or for every second one. */
    let each = 1;
    let level = 0;
    let gaps: number[] = [];
    let waits: number[] = [];
    let late = 0;
    let poor = 0;
    let good = 0;
    const took: number[] = [];
    const rate: Way = { up: -Infinity, next: 0, wait: SOON };
    const sharp: Way = { up: -Infinity, next: 0, wait: SOON };

    const begin = (now: number) => {
        from = now;
        waits = [];
        late = 0;
    };
    const slowest = () => Math.max(1, Math.floor(1000 / LEAST / gap));
    const fastest = () =>
        Math.min(slowest(), Math.max(1, Math.round(1000 / top / gap)));
    /**
     * What the chip needs for a picture, of the time there is for one. Not
     * a number when it doesn't say, which is neither much nor little.
     */
    const need = () => (took.length < 5 ? NaN : middle(took) / (gap * each));
    const more = (way: Way, now: number) => {
        way.up = now;
        good = poor = took.length = 0;
    };
    const less = (way: Way, now: number) => {
        // It had only just been given more: that was too soon.
        way.wait = now - way.up < 15e3 ? Math.min(LATE, way.wait * 2) : SOON;
        way.next = now + way.wait;
        good = poor = took.length = 0;
    };

    function learn(since: number) {
        gaps.push(since);
        if (gaps.length < 60) return;
        // Some of them come late, never early: the screen's own beat is
        // among the short ones.
        const now = middle(gaps, 0.25);
        gaps = [];
        if (Math.abs(now - gap) < gap * 0.12) return;
        gap = now;
        each = Math.min(slowest(), Math.max(fastest(), each));
        waits = [];
        late = 0;
    }

    function judge(now: number) {
        if (now - from < LOOK || waits.length < 20) return;
        const share = late / waits.length;
        // What nine in ten of them would have been on time for.
        const fits = Math.round(middle(waits, 0.9) / gap);
        const chip = need();
        begin(now);
        good = share < FEW ? good + 1 : 0;
        poor = share > (chip > 0.7 ? SOME : MANY) ? poor + 1 : 0;
        if (poor) {
            if (each < slowest()) {
                each = Math.min(slowest(), Math.max(each + 1, fits));
                less(rate, now);
            } else if (poor > 1 && level < SHARP.length - 1 && !(chip < 0.5)) {
                // (With a chip that has time to spare it wouldn't help.)
                level++;
                less(sharp, now);
            }
        } else if (good > 3) {
            if (level) {
                if (now > sharp.next && !(chip > 0.6)) {
                    level--;
                    more(sharp, now);
                }
            } else if (
                each > fastest() &&
                now > rate.next &&
                !((chip * each) / (each - 1) > 0.8)
            ) {
                each--;
                more(rate, now);
            }
        }
    }

    return {
        beat(now) {
            const since = now - asked;
            asked = now;
            if (!(since > 0 && since < STALL)) {
                begin(now + SETTLE);
                drawn = now;
                return true;
            }
            learn(since);
            const wait = now - drawn;
            if (gap && wait < (each - 0.5) * gap) return false;
            drawn = now;
            if (gap && now > from) {
                waits.push(wait);
                if (wait > (each + 0.5) * gap) late++;
                judge(now);
            }
            return true;
        },
        rest() {
            begin(asked + SETTLE);
        },
        took(ms) {
            took.push(ms);
            if (took.length > 9) took.shift();
        },
        get sharp() {
            return SHARP[level];
        },
        get rate() {
            return gap ? Math.round(1000 / (gap * each)) : 0;
        },
    };
}
