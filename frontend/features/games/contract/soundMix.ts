/**
 * The visitor's level for each part of a game's mix, the same in every game,
 * and how loud each game was found to be. The page draws the sliders, so no
 * game builds its own. Saved in this browser. The game side is
 * games/runtime/src/audio.ts. See docs/games/sound.md.
 */
import type { GameSetting } from "./gameSettings";

export const SOUND_BUSES = [
    { id: "music", label: "Music" },
    { id: "effects", label: "Effects" },
    { id: "ambience", label: "Ambience" },
    { id: "dialogue", label: "Dialogue" },
] as const;
export type SoundBus = (typeof SOUND_BUSES)[number]["id"];

export const SOUND_MIX_KEY = "oncyber:sound-mix";
/** Games whose loudness is kept: the ones measured last. */
const GAMES_KEPT = 60;

export interface SoundMix {
    /** Percent, where a slider stands. */
    levels: Record<SoundBus, number>;
    /** LUFS by game id, the newest last. */
    loudness: Record<string, number>;
}

const isLoudness = (value: unknown): value is number =>
    typeof value === "number" && value > -60 && value < 6;

/** Anything in, a valid mix out. */
export function readSoundMix(value: unknown): SoundMix {
    let data: any = value;
    if (typeof value === "string") {
        try {
            data = JSON.parse(value);
        } catch {
            data = null;
        }
    }
    const levels = {} as SoundMix["levels"];
    for (const { id } of SOUND_BUSES) {
        const level = data?.levels?.[id];
        levels[id] =
            typeof level === "number" && Number.isFinite(level)
                ? Math.max(0, Math.min(100, Math.round(level)))
                : 100;
    }
    const known =
        data?.loudness && typeof data.loudness === "object"
            ? Object.entries(data.loudness).filter(([, it]) => isLoudness(it))
            : [];
    return {
        levels,
        loudness: Object.fromEntries(known.slice(-GAMES_KEPT)) as Record<
            string,
            number
        >,
    };
}

/** The buses a game says it uses, in the page's own order. */
export const readBuses = (value: unknown): SoundBus[] =>
    Array.isArray(value)
        ? SOUND_BUSES.map(({ id }) => id).filter((id) => value.includes(id))
        : [];

/** Half way on a slider sounds half as loud: the ear is not linear. */
const gainOf = (percent: number) => (percent / 100) ** 2;

export function createSoundMixStore(
    storage:
        | Pick<Storage, "getItem" | "setItem">
        | undefined = globalThis.localStorage,
    events: Pick<Window, "addEventListener"> | undefined = globalThis.window
) {
    const load = () => {
        try {
            return readSoundMix(storage?.getItem(SOUND_MIX_KEY));
        } catch {
            return readSoundMix(null);
        }
    };
    let mix = load();
    const listeners = new Set<() => void>();
    const publish = () => listeners.forEach((listener) => listener());
    const save = () => {
        try {
            storage?.setItem(SOUND_MIX_KEY, JSON.stringify(mix));
        } catch {
            /* storage blocked: it lasts for this visit */
        }
    };
    events?.addEventListener("storage", (event: StorageEvent) => {
        if (event.key !== SOUND_MIX_KEY) return;
        mix = load();
        publish();
    });
    return {
        get: () => mix,
        setLevel(bus: SoundBus, percent: number) {
            mix = readSoundMix({
                ...mix,
                levels: { ...mix.levels, [bus]: percent },
            });
            save();
            publish();
        },
        /** What a game measured of itself. Nothing on the page changes. */
        setLoudness(game: string, loudness: unknown) {
            if (!isLoudness(loudness)) return;
            const { [game]: _, ...others } = mix.loudness;
            mix = readSoundMix({
                ...mix,
                loudness: { ...others, [game]: loudness },
            });
            save();
        },
        /** What this game's output is told. */
        message(game: string) {
            const loudness = mix.loudness[game];
            return {
                levels: Object.fromEntries(
                    SOUND_BUSES.map(({ id }) => [id, gainOf(mix.levels[id])])
                ),
                ...(loudness === undefined ? {} : { loudness }),
            };
        },
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => void listeners.delete(listener);
        },
    };
}
export type SoundMixStore = ReturnType<typeof createSoundMixStore>;

let shared: SoundMixStore | undefined;
export const soundMixStore = () => (shared ||= createSoundMixStore());

/** A game's own setting ids have no colon, so these never meet one. */
const PREFIX = "sound:";

/** The sliders for the buses a game uses, as rows of the page's Settings. */
export const soundMixSettings = (
    buses: readonly SoundBus[],
    levels: SoundMix["levels"]
): GameSetting[] =>
    SOUND_BUSES.filter(({ id }) => buses.includes(id)).map(({ id, label }) => ({
        id: PREFIX + id,
        label,
        kind: "range",
        value: levels[id],
        min: 0,
        max: 100,
        step: 5,
        unit: "%",
    }));

/** The bus a row of soundMixSettings sets, or null for a game's own row. */
export const soundBusOf = (setting: string): SoundBus | null =>
    SOUND_BUSES.find(({ id }) => PREFIX + id === setting)?.id ?? null;
