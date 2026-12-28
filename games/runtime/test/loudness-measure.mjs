// Games made as loud and as different as they come, played through the
// output in a browser's own Web Audio, faster than real time. What it should
// come to is in loudness-browser.test.mjs.
const RATE = 48000;

/** Every game: a sample for each moment, two ears alike. */
const noise = () => Math.random() * 2 - 1;
const beat = (t) =>
    Math.exp(-(t % 0.5) / 0.12) * Math.sin(2 * Math.PI * 55 * (t % 0.5)) +
    0.3 * Math.exp(-((t + 0.25) % 0.5) / 0.03) * noise() +
    0.15 * Math.sin(2 * Math.PI * 330 * t);
export const GAMES = {
    // Mixed like a loud record, clipping on every beat.
    loud: (t) => Math.max(-1, Math.min(1, 2.5 * beat(t))),
    fair: (t) => 0.25 * beat(t),
    quiet: (t) => 0.09 * beat(t),
    // Blows with silence between them.
    sparse: (t) => (t % 2 < 0.4 ? 0.8 * Math.exp(-(t % 2) / 0.1) * noise() : 0),
};

export async function measure({ createGameAudio, loudness: tools }) {
    const { WEIGHTING, createLoudness } = tools;

    async function play(game, seconds, { before, during } = {}) {
        const context = new OfflineAudioContext(2, RATE * seconds, RATE);
        // It says "suspended" while it is being set up. A game's runs.
        Object.defineProperty(context, "state", { get: () => "running" });
        const audio = createGameAudio(context);
        const buffer = context.createBuffer(1, RATE * seconds, RATE);
        const samples = buffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = game(i / RATE);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(audio.output);
        source.start();
        before?.(audio, context);
        for (let look = 5; look < seconds * 10; look++)
            context.suspend(look / 10).then(() => {
                audio.measure();
                during?.(audio, look / 10);
                return context.resume();
            });
        const sound = await context.startRendering();
        return { sound, facts: audio.inspect() };
    }

    /** The loudness of a finished sound, by the same standard. */
    async function loudnessOf(sound, from) {
        const context = new OfflineAudioContext(2, sound.length, RATE);
        const source = context.createBufferSource();
        source.buffer = sound;
        let last = source;
        for (const { type, frequency, gain, Q } of WEIGHTING) {
            const filter = context.createBiquadFilter();
            filter.type = type;
            filter.frequency.value = frequency;
            filter.gain.value = gain;
            filter.Q.value = Q;
            last.connect(filter);
            last = filter;
        }
        last.connect(context.destination);
        source.start();
        const weighted = await context.startRendering();
        const meter = createLoudness();
        const block = 0.4 * RATE;
        for (
            let at = from * RATE;
            at + block <= sound.length;
            at += RATE / 10
        ) {
            let power = 0;
            for (const side of [0, 1]) {
                const ear = weighted.getChannelData(side);
                for (let i = at; i < at + block; i++) power += ear[i] * ear[i];
            }
            meter.look(power / block);
        }
        return meter.integrated();
    }

    /** The highest point between samples too: drawn at four times the rate. */
    async function truePeak(sound) {
        const context = new OfflineAudioContext(2, sound.length * 4, RATE * 4);
        const source = context.createBufferSource();
        source.buffer = sound;
        source.connect(context.destination);
        source.start();
        const drawn = await context.startRendering();
        let most = 0;
        for (const side of [0, 1])
            for (const v of drawn.getChannelData(side))
                most = Math.max(most, Math.abs(v));
        return 20 * Math.log10(most);
    }

    const result = { games: {} };
    await Promise.all(
        Object.entries(GAMES).map(async ([name, game]) => {
            const { sound, facts } = await play(game, 24);
            result.games[name] = {
                made: facts.audioLoudness,
                trim: facts.audioTrim,
                out: await loudnessOf(sound, 12),
                peak: await truePeak(sound),
            };
        })
    );
    // A visit that remembers starts at the right level, not after a while.
    const known = await play(GAMES.loud, 3, {
        before: (audio) => audio.receive({ loudness: result.games.loud.made }),
    });
    result.remembered = await loudnessOf(known.sound, 0.1);
    // With the music slider down, what is left is not turned up for it.
    const slid = await play(GAMES.fair, 12, {
        before(audio, context) {
            const music = context.createOscillator();
            const level = context.createGain();
            level.gain.value = 0.2;
            music.connect(level);
            level.connect(audio.bus("music"));
            music.start();
            audio.receive({ levels: { music: 0 } });
        },
    });
    const alone = await play(GAMES.fair, 12);
    result.slid = slid.facts.audioTrim;
    result.alone = alone.facts.audioTrim;
    result.slidMade = slid.facts.audioLoudness;
    result.aloneMade = alone.facts.audioLoudness;
    return result;
}
