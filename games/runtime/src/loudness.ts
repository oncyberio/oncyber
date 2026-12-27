/**
 * How loud a game is, and what brings it to the level every game has, so
 * nobody reaches for the volume between two games or loses a friend's voice
 * under one. Measured as broadcast and consoles do (ITU-R BS.1770, in
 * LUFS): the ear's own weighting, over time, without the silences.
 * See docs/games/sound.md, "The same loudness for every game".
 */

/** Sony's recommendation for games (ASWG-R001): at home, and on a phone. */
export const TARGET_LUFS = -24;
export const PHONE_TARGET_LUFS = -18;
/** The most a game is turned up: more would raise its noise with it. */
export const MAX_BOOST_DB = 9;
export const MAX_CUT_DB = 24;

/** A look is this long, and quieter ones than this are silence. */
export const BLOCK_SECONDS = 0.4;
const SILENCE_LUFS = -70;
/** What lies this far under the rest does not count: a pause, a menu. */
const RELATIVE_GATE = 10;
/** Looks a second. */
export const LOOKS_PER_SECOND = 10;
/** Looks before a game is turned down, and before it is turned up. */
const CUT_AFTER = 5;
const BOOST_AFTER = 30;
/** What an earlier visit measured counts as this many looks. */
const REMEMBERED = 200;

const STEP = 0.1;
const TOP = 10;
const BINS = Math.round((TOP - SILENCE_LUFS) / STEP);

/** Loudness of weighted sound, from the mean square of each channel, added. */
export const lufs = (power: number) => -0.691 + 10 * Math.log10(power);
const powerOf = (loudness: number) => 10 ** ((loudness + 0.691) / 10);

/** Counts looks, and answers for all of them: the integrated loudness. */
export function createLoudness() {
    // How many looks were how loud, so an hour takes no more room than a minute.
    const counts = new Float64Array(BINS);
    let looks = 0;
    const add = (loudness: number, times = 1) => {
        if (!(loudness > SILENCE_LUFS)) return;
        const bin = Math.min(
            BINS - 1,
            Math.floor((loudness - SILENCE_LUFS) / STEP)
        );
        counts[bin] += times;
        looks += times;
    };
    const mean = (above: number) => {
        let power = 0;
        let count = 0;
        for (let i = 0; i < BINS; i++) {
            const loudness = SILENCE_LUFS + (i + 0.5) * STEP;
            if (!counts[i] || loudness <= above) continue;
            power += counts[i] * powerOf(loudness);
            count += counts[i];
        }
        return count ? lufs(power / count) : null;
    };
    return {
        /** One look: the mean squares of its weighted channels, added. */
        look(power: number) {
            if (power > 0) add(lufs(power));
        },
        /** Start from what an earlier visit measured. */
        remember(loudness: number) {
            add(loudness, REMEMBERED);
        },
        get looks() {
            return looks;
        },
        /** In LUFS, or null while nothing has been heard. */
        integrated(): number | null {
            const all = mean(-Infinity);
            return all === null ? null : mean(all - RELATIVE_GATE);
        },
    };
}

/** Decibels that bring a game this loud to `target`, as far as it is known. */
export function trimFor(
    loudness: number | null,
    looks: number,
    target: number
): number {
    if (loudness === null || looks < CUT_AFTER) return 0;
    const wanted = Math.max(
        -MAX_CUT_DB,
        Math.min(MAX_BOOST_DB, target - loudness)
    );
    return wanted > 0 && looks < BOOST_AFTER ? 0 : wanted;
}

/**
 * The weighting, as a browser's own filters: a shelf for the head and a
 * high pass for the ear. They follow the standard's curve at any sample
 * rate (the test holds them against its table). A high pass takes its Q in
 * decibels here.
 */
export const WEIGHTING = [
    { type: "highshelf", frequency: 1500, gain: 4, Q: 0 },
    {
        type: "highpass",
        frequency: 38.135,
        gain: 0,
        Q: 20 * Math.log10(0.5003),
    },
] as const;

/** The limiter: above this many decibels under full scale sound is held. */
const LIMIT_DB = -4;
const LIMIT_RATIO = 20;
/**
 * A browser's compressor turns everything up by itself, by its
 * specification: the 0.6th power of what it takes from a full-scale sound.
 * This takes that back.
 */
const MAKEUP = 10 ** ((LIMIT_DB * (1 - 1 / LIMIT_RATIO) * 0.6) / 20);
/**
 * A sudden blast gets past a limiter for a moment. From BEND on the ceiling
 * bends it, and nothing leaves above CEILING: 1 dB under full scale, less a
 * little for what a speaker draws between two samples.
 */
const BEND = 0.75;
const CEILING = 0.85;

export function ceilingCurve(points = 4097) {
    const room = CEILING - BEND;
    return Float32Array.from({ length: points }, (_, i) => {
        const x = (2 * i) / (points - 1) - 1;
        const over = Math.abs(x) - BEND;
        if (over <= 0) return x;
        return Math.sign(x) * (BEND + room * Math.tanh(over / room));
    });
}

export interface Leveller {
    /** What the game makes goes here to be measured. */
    readonly heard: AudioNode;
    /** What is to be heard goes in here, and comes out of `to`. */
    readonly input: AudioNode;
    /** Look once. Call it LOOKS_PER_SECOND times a second while it plays. */
    look(): void;
    remember(loudness: number): void;
    /** In LUFS, before the trim; null while nothing has been heard. */
    loudness(): number | null;
    /** True once a visit has heard enough to be worth remembering. */
    sure(): boolean;
    /** Decibels the game is turned up or down by. */
    trim(): number;
    dispose(): void;
}

/** Null where the browser is missing a part: the game then plays as it is. */
export function createLeveller(
    context: BaseAudioContext,
    to: AudioNode,
    target: number
): Leveller | null {
    if (
        !context.createBiquadFilter ||
        !context.createChannelSplitter ||
        !context.createDynamicsCompressor ||
        !context.createWaveShaper
    )
        return null;
    // Two ears always: a mono sound plays on both speakers and counts twice.
    const heard = context.createGain();
    heard.channelCount = 2;
    heard.channelCountMode = "explicit";
    let weighted: AudioNode = heard;
    const filters = WEIGHTING.map(({ type, frequency, gain, Q }) => {
        const filter = context.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = frequency;
        filter.gain.value = gain;
        filter.Q.value = Q;
        weighted.connect(filter);
        weighted = filter;
        return filter;
    });
    const split = context.createChannelSplitter(2);
    weighted.connect(split);
    const ears = [0, 1].map((side) => {
        const ear = context.createAnalyser();
        ear.fftSize = 32768;
        split.connect(ear, side);
        return ear;
    });
    const samples = new Float32Array(32768);
    const block = Math.min(
        samples.length,
        Math.round(BLOCK_SECONDS * context.sampleRate)
    );

    const level = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = LIMIT_DB;
    limiter.knee.value = 0;
    limiter.ratio.value = LIMIT_RATIO;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.12;
    const makeup = context.createGain();
    makeup.gain.value = MAKEUP;
    const ceiling = context.createWaveShaper();
    ceiling.curve = ceilingCurve();
    level.connect(limiter);
    limiter.connect(makeup);
    makeup.connect(ceiling);
    ceiling.connect(to);

    const meter = createLoudness();
    let trim = 0;
    let own = 0;
    const settle = (at_once = false) => {
        const wanted = trimFor(meter.integrated(), meter.looks, target);
        // Under half a decibel nobody hears: hold still.
        if (Math.abs(wanted - trim) < 0.5 && wanted !== 0) return;
        const down = wanted < trim;
        trim = wanted;
        const gain = 10 ** (trim / 20);
        const now = context.currentTime;
        level.gain.cancelScheduledValues(now);
        if (at_once) level.gain.value = gain;
        // Quickly out of the way, slowly up, so it is never heard moving.
        else level.gain.setTargetAtTime(gain, now, down ? 0.5 : 2);
    };
    return {
        heard,
        input: level,
        look() {
            let power = 0;
            for (const ear of ears) {
                ear.getFloatTimeDomainData(samples);
                let sum = 0;
                for (let i = samples.length - block; i < samples.length; i++)
                    sum += samples[i] * samples[i];
                power += sum / block;
            }
            const before = meter.looks;
            meter.look(power);
            if (meter.looks === before) return;
            own++;
            settle();
        },
        remember(loudness) {
            // Only before this visit has heard for itself.
            if (own || meter.looks) return;
            meter.remember(loudness);
            settle(true);
        },
        loudness: () => meter.integrated(),
        sure: () => own >= 20 * LOOKS_PER_SECOND,
        trim: () => trim,
        dispose() {
            for (const node of [
                heard,
                ...filters,
                split,
                ...ears,
                level,
                limiter,
                makeup,
                ceiling,
            ])
                node.disconnect();
        },
    };
}
