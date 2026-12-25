/**
 * Is there a hiss under the game? What people call white noise is a sound
 * that never stops and has no notes in it: a crowd, a wind or a room made
 * of filtered noise and left on. This finds one in a few seconds, whatever
 * else is playing, because everything else leaves gaps in the treble: a
 * drum or a voice leaves them in time, a chord leaves them between its
 * tones, and a hiss leaves none. See docs/games/sound.md.
 */

/** Where a hiss is heard (Hz). Wind, sea and engines live lower down. */
const FROM = 1500;
const TO = 9000;
/** Looks in a handful. It answers for the last one to two handfuls. */
const LOOKS = 15;
/** How even the treble has to be: pure noise is 0.56, a chord under 0.1. */
const EVEN = 0.25;
/** Quieter than this nobody hears it (decibels under full scale). */
const QUIET = -55;
/**
 * What an analyser's window takes off, and that the quietest of two dozen
 * looks at a noise lies this far under it: a level is given without them.
 */
const LOST = 21;

/** Decibels for each step of pitch, as an analyser gives them. */
type Look = Float32Array;

/** The quietest each step has been over the last looks. */
function createFloor(size: number, rate: number) {
    const step = rate / size;
    const first = Math.ceil(FROM / step);
    const count = Math.max(0, Math.floor(TO / step) - first);
    let now = new Float64Array(count).fill(Infinity);
    let before: Float64Array | null = null;
    let looks = 0;
    return {
        look(decibels: Look) {
            if (looks === LOOKS) {
                before = now;
                now = new Float64Array(count).fill(Infinity);
                looks = 0;
            }
            looks++;
            for (let i = 0; i < count; i++)
                now[i] = Math.min(now[i], 10 ** (decibels[first + i] / 10));
        },
        /** How much is left there, and how evenly it lies; null too early. */
        read(): { level: number; even: number } | null {
            if (!before || !count) return null;
            let sum = 0;
            let logs = 0;
            for (let i = 0; i < count; i++) {
                const floor = Math.max(1e-15, Math.min(now[i], before[i]));
                sum += floor;
                logs += Math.log(floor);
            }
            return {
                level: 10 * Math.log10(sum),
                even: Math.exp(logs / count) / (sum / count),
            };
        },
    };
}

export interface HissMeter {
    /**
     * One look with a short window, which sees the gaps in time, and one
     * with a long window, which sees the gaps between two tones.
     */
    look(short: Look, long: Look): void;
    /**
     * How loud the hiss is, in decibels under full scale (-46 was one that
     * a visitor asked to have taken out), or null where there is none, or
     * where it has not looked for long enough.
     */
    level(): number | null;
}

export function createHissMeter(options: {
    rate: number;
    short: number;
    long: number;
}): HissMeter {
    const time = createFloor(options.short, options.rate);
    const tone = createFloor(options.long, options.rate);
    return {
        look(short, long) {
            time.look(short);
            tone.look(long);
        },
        level() {
            const a = time.read();
            const b = tone.read();
            if (!a || !b || a.even < EVEN || b.even < EVEN) return null;
            const level = Math.round(a.level + LOST);
            return level < QUIET ? null : level;
        },
    };
}
