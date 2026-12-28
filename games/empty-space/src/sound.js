// The game's sounds. There are none yet: this is where they go. Connect each
// to the part of the mix it belongs to, and the page shows a slider for it:
//   audio.bus("music"), audio.bus("effects"), audio.bus("ambience") or
//   audio.bus("dialogue")
// Anything else goes to `mix`. The page owns volume and mute, and plays every
// game equally loud (docs/games/sound.md).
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
