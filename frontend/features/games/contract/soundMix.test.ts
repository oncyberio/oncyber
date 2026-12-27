import { createGameAudioBridge, createSoundStore } from "./gameAudio";
import {
    SOUND_MIX_KEY,
    createSoundMixStore,
    readBuses,
    readSoundMix,
    soundBusOf,
    soundMixSettings,
} from "./soundMix";

function memory() {
    const values = new Map<string, string>();
    return {
        values,
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
    };
}
const nobody = { addEventListener() {}, removeEventListener() {} } as any;
const full = { music: 100, effects: 100, ambience: 100, dialogue: 100 };

test("reads anything saved as a valid mix", () => {
    for (const bad of [null, "{bad", { levels: 3, loudness: [] }])
        expect(readSoundMix(bad)).toEqual({ levels: full, loudness: {} });
    expect(
        readSoundMix({
            levels: { music: 40, effects: 900, ambience: "loud" },
            loudness: { tag: -14, broken: null, silly: 40 },
        })
    ).toEqual({
        levels: { ...full, music: 40 },
        loudness: { tag: -14 },
    });
});

test("one level for the music, in every game", () => {
    const storage = memory();
    const mix = createSoundMixStore(storage, nobody);
    mix.setLevel("music", 50);
    expect(mix.message("tag").levels).toEqual({
        music: 0.25,
        effects: 1,
        ambience: 1,
        dialogue: 1,
    });
    expect(mix.message("golf")).toEqual(mix.message("tag"));
    const later = createSoundMixStore(storage, nobody);
    expect(later.get().levels.music).toBe(50);
});

test("a game is remembered as loud as it was, and only so many are", () => {
    const storage = memory();
    const mix = createSoundMixStore(storage, nobody);
    mix.setLoudness("tag", -12.5);
    mix.setLoudness("golf", "loud");
    expect(mix.message("tag")).toMatchObject({ loudness: -12.5 });
    expect(mix.message("golf")).not.toHaveProperty("loudness");
    for (let i = 0; i < 100; i++) mix.setLoudness(`game-${i}`, -20);
    const kept = JSON.parse(storage.values.get(SOUND_MIX_KEY)!).loudness;
    expect(Object.keys(kept)).toHaveLength(60);
    expect(kept["game-99"]).toBe(-20);
    expect(kept.tag).toBeUndefined();
});

test("the page draws a slider for what the game uses, and nothing else", () => {
    const buses = readBuses(["effects", "music", "lasers", 4]);
    expect(buses).toEqual(["music", "effects"]);
    expect(readBuses("music")).toEqual([]);
    const rows = soundMixSettings(buses, { ...full, music: 35 });
    expect(rows.map(({ label, value }) => [label, value])).toEqual([
        ["Music", 35],
        ["Effects", 100],
    ]);
    expect(rows.map(({ id }) => soundBusOf(id))).toEqual(["music", "effects"]);
    // A game may have a setting called "music" of its own.
    expect(soundBusOf("music")).toBeNull();
});

test("the game's output hears the mix, and tells the page about itself", () => {
    const mix = createSoundMixStore(memory(), nobody);
    const sent: any[] = [];
    const used: string[][] = [];
    const audio = createGameAudioBridge({
        post: (_kind, data) => sent.push(data),
        store: createSoundStore(memory(), nobody),
        gestures: nobody,
        mix,
        game: "tag",
        onBuses: (buses) => used.push(buses),
    });
    audio.receive({ hello: true });
    expect(sent.pop()).toMatchObject({ muted: false, levels: { music: 1 } });
    audio.receive({ buses: ["music"] });
    // Kept for the next visit, and never sent back to the game that said it.
    audio.receive({ loudness: -11 });
    expect(sent).toEqual([]);
    expect(used).toEqual([[], ["music"]]);
    expect(mix.get().loudness).toEqual({ tag: -11 });
    mix.setLevel("music", 0);
    expect(sent.pop()).toMatchObject({ levels: { music: 0 } });
    audio.dispose();
    mix.setLevel("music", 10);
    expect(sent).toEqual([]);
});
