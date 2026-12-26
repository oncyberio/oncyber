// The game's sounds. There are none yet: this is where they go. Connect
// everything you play to `mix`, which goes into the runtime's one output
// (docs/games/sound.md). The page owns the volume and the mute button.
export function createSound(audio) {
    const context = audio?.context ?? null;
    // A browser with no Web Audio: a game with no sound.
    if (!context || !audio.output) return { dispose() {} };
    const mix = context.createGain();
    mix.connect(audio.output);
    return {
        dispose: () => mix.disconnect(),
    };
}
