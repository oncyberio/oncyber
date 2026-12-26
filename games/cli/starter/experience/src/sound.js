// Every sound in %NAME%, synthesised into the runtime's one output
// (docs/games/sound.md): a soft city-and-wind bed on the ambience bus, and a
// chime on the effects bus when the golden hour begins and ends. The page
// owns volume, mute and a slider for each bus.
export function createSound(audio) {
    const ctx = audio?.context ?? null;
    const none = () => {};
    if (!ctx || !audio.output) return { chime: none, dispose: none };
    const effects = audio.bus("effects");
    const bed = ctx.createGain();
    bed.gain.value = 0.12;
    bed.connect(audio.bus("ambience"));
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 99;
    for (let i = 0; i < data.length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
    }
    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 300;
    wind.connect(filter).connect(bed);
    const hum = ctx.createOscillator();
    hum.frequency.value = 55;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.3;
    hum.connect(humGain).connect(bed);
    wind.start();
    hum.start();
    return {
        /** A falling or rising three-note chime. */
        chime(up = true) {
            const notes = up ? [523, 659, 784] : [784, 659, 523];
            notes.forEach((f, i) => {
                const t = ctx.currentTime + i * 0.18;
                const o = ctx.createOscillator();
                o.type = "triangle";
                o.frequency.value = f;
                const g = ctx.createGain();
                g.gain.setValueAtTime(0, t);
                g.gain.linearRampToValueAtTime(0.25, t + 0.02);
                g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
                o.connect(g).connect(effects);
                o.start(t);
                o.stop(t + 1);
            });
        },
        dispose() {
            try {
                wind.stop();
                hum.stop();
            } catch {}
            bed.disconnect();
        },
    };
}
