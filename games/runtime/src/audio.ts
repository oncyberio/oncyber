/**
 * Game sound. A game routes every sound through one node, `output`; the page
 * owns what happens after it: the visitor's volume and mute (one setting for
 * the page and every game), lowering the game while someone speaks in voice
 * chat, silence while the game is suspended. No DOM here: the browser side
 * is audio-browser.ts. See docs/games/sound.md.
 */

import { createHissMeter, type HissMeter } from "./hiss.ts";
import { TARGET_LUFS, createLeveller } from "./loudness.ts";

/** The parts of a mix a visitor can set, the same in every game. */
export type BusName = "music" | "effects" | "ambience" | "dialogue";
export const BUSES: readonly BusName[] = [
    "music",
    "effects",
    "ambience",
    "dialogue",
];

/** What the page sends: `<id>:audio`. Every field is optional. */
export interface AudioMessage {
    volume?: number;
    muted?: boolean;
    /** Someone in voice chat is talking: lower the game. */
    speaking?: boolean;
    /** A trusted gesture happened on the page: sound may start. */
    gesture?: boolean;
    /** Answer with `<id>:audio-state`. */
    probe?: boolean;
    /**
     * Play a plain tone into the output, or stop it: the check's own, so a
     * game that is quiet just then can be muted and lowered too.
     */
    tone?: boolean;
    /** The visitor's level for each part of the mix, 0 to 1. */
    levels?: Partial<Record<BusName, number>>;
    /** How loud the game was on an earlier visit, in LUFS. */
    loudness?: number;
}

/** Facts for `inspect()`, asserted by the sound stage of `games:check`. */
export interface AudioFacts {
    /** "running" once a gesture let sound start; "none" without Web Audio. */
    audioState: string;
    /** Sound has reached the SDK's node. */
    audioRouted: boolean;
    /** Something of the game's is connected to it, heard or not. */
    audioWired: boolean;
    /** Sounds that went around it: connections straight to a destination, media elements. */
    audioBypass: number;
    audioMuted: boolean;
    audioVolume: number;
    audioDucked: boolean;
    audioSuspended: boolean;
    /** The gain the SDK applies now, 0 to 1. */
    audioGain: number;
    /** Peak of what the game sends in, and of what leaves for the speakers. */
    audioInput: number;
    audioLevel: number;
    /**
     * A hiss that never stops under the game: how loud, in decibels under
     * full scale. Null when there is none, or before two dozen probes.
     */
    audioHiss: number | null;
    /** How loud the game is, in LUFS, before it is levelled; null unheard. */
    audioLoudness: number | null;
    /** The loudness every game is brought to, and by how many decibels. */
    audioTarget: number;
    audioTrim: number;
}

/** How far the game drops while someone speaks. */
export const DUCK_GAIN = 0.3;

// The parts of Web Audio this file touches, so tests can fake them.
interface Param {
    value: number;
    setTargetAtTime(value: number, time: number, constant: number): unknown;
    cancelScheduledValues(time: number): unknown;
}
interface Node {
    connect(target: unknown): unknown;
    disconnect(): void;
}
interface Analyser extends Node {
    fftSize: number;
    smoothingTimeConstant?: number;
    getFloatTimeDomainData(samples: Float32Array): void;
    getFloatFrequencyData?(decibels: Float32Array): void;
}
interface Tone extends Node {
    frequency: { value: number };
    start(): void;
    stop(): void;
}
export interface AudioContextLike {
    state: string;
    currentTime: number;
    sampleRate?: number;
    destination: unknown;
    createGain(): Node & { gain: Param };
    createAnalyser?(): Analyser;
    createOscillator?(): Tone;
    resume(): Promise<void>;
    suspend(): Promise<void>;
    close(): Promise<void>;
}

export interface GameAudio<Context = AudioContextLike, Output = unknown> {
    /** Null where the browser has no Web Audio; every method still works. */
    readonly context: Context | null;
    /** Connect every sound here, never to `context.destination`. */
    readonly output: Output | null;
    /**
     * A part of the mix the visitor has a slider for, in the page's Settings.
     * Connect music here, blows there, and build no sliders. What fits none
     * goes to `output`.
     */
    bus(name: BusName): Output | null;
    /** The buses the game has asked for. */
    readonly buses: readonly BusName[];
    /** True for a node the game may connect its sound to. */
    takes(node: unknown): boolean;
    /** Measure how loud the game is now; the browser side calls it. */
    measure(): void;
    /** The game's loudness in LUFS, once it is known well enough to keep. */
    readonly loudness: number | null;
    readonly muted: boolean;
    readonly volume: number;
    /** True when sound can be heard: started, not muted, not suspended. */
    readonly audible: boolean;
    /** Apply what the page sent. Returns true when the page asked for the facts. */
    receive(message: unknown): boolean;
    /** Start sound. Only works inside, or after, a trusted gesture. */
    unlock(): Promise<boolean>;
    /**
     * Someone in voice chat is talking, as the game's own voice helper hears
     * it (voice.ts `connectVoice().onTalking`). The game is lowered while
     * this or the page's `speaking` is true.
     */
    setTalking(talking: boolean): void;
    /** Silence for `suspend()`, and bring back for `restore()`. */
    suspend(): void;
    restore(): void;
    /** Called with every change of mute, volume or state, to refresh a label. */
    onChange(listener: () => void): () => void;
    inspect(): AudioFacts;
    /** Counted in `audioBypass`; the browser side reports them. */
    reportBypass(): void;
    /** The game connected something to `output` (`audioWired`). */
    reportWired(): void;
    dispose(): void;
}

const round = (value: number | null) =>
    value === null ? null : Math.round(value * 10) / 10;
const unit = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value)
        ? Math.max(0, Math.min(1, value))
        : fallback;

export function createGameAudio<Context extends AudioContextLike>(
    context: Context | null,
    { target: loudness = TARGET_LUFS }: { target?: number } = {}
): GameAudio<Context, ReturnType<Context["createGain"]>> {
    let volume = 1,
        muted = false,
        speaking = false,
        talking = false,
        suspended = false,
        wanted = false,
        routed = false,
        wired = false,
        bypass = 0,
        disposed = false;
    const listeners = new Set<() => void>();
    // The game's side, always 1:   output, and each bus -> its slider
    // Every game the same loudness: leveller (loudness.ts), a limiter in it
    // The page's side:              control -> speakers
    // The leveller hears a bus before its slider: a visitor who turns the
    // music off must not have the effects turned up for it.
    const output = context?.createGain() ?? null;
    const control = context?.createGain() ?? null;
    const tapIn = context?.createAnalyser?.() ?? null;
    const tapOut = context?.createAnalyser?.() ?? null;
    // A browser, or a test, without all of Web Audio plays the game as it is.
    const leveller =
        context && control
            ? createLeveller(context as any, control as any, loudness)
            : null;
    const mix: any = leveller?.input ?? control;
    const heard: any = leveller?.heard ?? output;
    const buses = new Map<BusName, { input: any; slider: any }>();
    const asked: BusName[] = [];
    if (context && output && control) {
        output.connect(mix);
        control.connect(context.destination);
        if (leveller) {
            output.connect(leveller.heard);
            for (const name of BUSES) {
                const input = context.createGain();
                const slider = context.createGain();
                input.connect(leveller.heard);
                input.connect(slider);
                slider.connect(mix);
                buses.set(name, { input, slider });
            }
        }
        if (tapIn && tapOut) {
            tapIn.fftSize = tapOut.fftSize = 2048;
            tapIn.smoothingTimeConstant = 0;
            heard.connect(tapIn);
            control.connect(tapOut);
        }
    }
    const samples = new Float32Array(2048);
    const peak = (tap: Analyser | null) => {
        if (!tap || context?.state !== "running") return 0;
        tap.getFloatTimeDomainData(samples);
        let max = 0;
        for (let i = 0; i < samples.length; i++)
            max = Math.max(max, Math.abs(samples[i]));
        return Math.round(max * 10000) / 10000;
    };
    // Looked for only while a check asks: a long window next to the short one.
    let hiss: HissMeter | null = null;
    let tapLong: Analyser | null = null;
    let looks: [Float32Array, Float32Array] | null = null;
    const listen = () => {
        if (!context || !output || context.state !== "running") return;
        if (!tapIn?.getFloatFrequencyData || !context.sampleRate) return;
        if (!hiss || !tapLong || !looks) {
            tapLong = context.createAnalyser?.() ?? null;
            if (!tapLong) return;
            tapLong.fftSize = 16384;
            tapLong.smoothingTimeConstant = 0;
            heard.connect(tapLong);
            looks = [new Float32Array(1024), new Float32Array(8192)];
            hiss = createHissMeter({
                rate: context.sampleRate,
                short: 2048,
                long: 16384,
            });
            return;
        }
        tapIn.getFloatFrequencyData(looks[0]);
        tapLong.getFloatFrequencyData?.(looks[1]);
        hiss.look(...looks);
    };
    let tone: { note: Tone; level: Node } | null = null;
    const setTone = (on: boolean) => {
        if (on === Boolean(tone) || !context?.createOscillator || !output)
            return;
        if (!on) {
            tone?.note.stop();
            tone?.level.disconnect();
            tone = null;
            return;
        }
        const note = context.createOscillator();
        const level = context.createGain();
        note.frequency.value = 440;
        level.gain.value = 0.05;
        note.connect(level);
        // Not the game's doing (`audioWired`).
        const was = wired;
        level.connect(output);
        wired = was;
        note.start();
        tone = { note, level };
    };
    const target = () =>
        muted || suspended ? 0 : volume * (speaking || talking ? DUCK_GAIN : 1);
    const changed = () => listeners.forEach((listener) => listener());
    /** Fast to silence, quick to duck, slow to come back up after speech. */
    const apply = (constant: number) => {
        if (!context || !control) return;
        control.gain.cancelScheduledValues(context.currentTime);
        // A stopped clock runs no ramps: set the value outright.
        if (context.state !== "running" || constant === 0)
            control.gain.value = target();
        else
            control.gain.setTargetAtTime(
                target(),
                context.currentTime,
                constant
            );
    };
    apply(0);
    const settle = (promise: Promise<void> | undefined) =>
        (promise ?? Promise.resolve())
            .then(
                () => true,
                () => false
            )
            .then((ok) => {
                changed();
                return ok;
            });
    return {
        context,
        output: output as ReturnType<Context["createGain"]> | null,
        bus(name) {
            if (!BUSES.includes(name))
                throw new Error(
                    `no bus is called "${name}": ${BUSES.join(", ")}`
                );
            if (!asked.includes(name)) {
                asked.push(name);
                changed();
            }
            return buses.get(name)?.input ?? output;
        },
        get buses() {
            return asked;
        },
        takes: (node) =>
            node !== null &&
            (node === output ||
                [...buses.values()].some(({ input }) => input === node)),
        measure() {
            // Not the check's own tone, and not a stopped clock.
            if (context?.state === "running" && !suspended && !tone)
                leveller?.look();
        },
        get loudness() {
            return leveller?.sure() ? leveller.loudness() : null;
        },
        get muted() {
            return muted;
        },
        get volume() {
            return volume;
        },
        get audible() {
            return context?.state === "running" && target() > 0;
        },
        receive(message) {
            if (!message || typeof message !== "object" || disposed)
                return false;
            const m = message as AudioMessage;
            const before = `${volume}|${muted}|${speaking}`;
            const wasSpeaking = speaking || talking;
            volume = unit(m.volume, volume);
            if (typeof m.muted === "boolean") muted = m.muted;
            if (typeof m.speaking === "boolean") speaking = m.speaking;
            if (before !== `${volume}|${muted}|${speaking}`) {
                const ducked = speaking || talking;
                apply(
                    wasSpeaking && !ducked
                        ? 0.35
                        : ducked && !wasSpeaking
                        ? 0.06
                        : 0.02
                );
                changed();
            }
            if (m.levels && typeof m.levels === "object" && context)
                for (const [name, { slider }] of buses) {
                    const value = unit(m.levels[name], slider.gain.value);
                    slider.gain.cancelScheduledValues(context.currentTime);
                    if (context.state !== "running") slider.gain.value = value;
                    else
                        slider.gain.setTargetAtTime(
                            value,
                            context.currentTime,
                            0.02
                        );
                }
            if (
                typeof m.loudness === "number" &&
                m.loudness > -60 &&
                m.loudness < 6
            )
                leveller?.remember(m.loudness);
            if (m.gesture === true) void this.unlock();
            if (typeof m.tone === "boolean") setTone(m.tone);
            if (m.probe === true) listen();
            return m.probe === true;
        },
        async unlock() {
            if (!context || disposed) return false;
            wanted = true;
            if (suspended) return false;
            if (context.state === "running") return true;
            let resumed: Promise<void> | undefined;
            try {
                resumed = context.resume();
            } catch {
                return false;
            }
            const ok = await settle(resumed);
            apply(0);
            return ok && context.state === "running";
        },
        setTalking(next) {
            if (disposed || talking === (next === true)) return;
            const was = speaking || talking;
            talking = next === true;
            const ducked = speaking || talking;
            if (was !== ducked) apply(ducked ? 0.06 : 0.35);
            changed();
        },
        suspend() {
            if (suspended || disposed) return;
            suspended = true;
            apply(0);
            // Stops the game's scheduled notes too, not only their loudness.
            if (context?.state === "running")
                try {
                    void settle(context.suspend());
                } catch {
                    /* closed */
                }
            changed();
        },
        restore() {
            if (!suspended || disposed) return;
            suspended = false;
            apply(0);
            if (wanted && context)
                try {
                    void settle(context.resume());
                } catch {
                    /* closed */
                }
            changed();
        },
        onChange(listener) {
            listeners.add(listener);
            return () => void listeners.delete(listener);
        },
        inspect() {
            const audioInput = peak(tapIn);
            if (audioInput > 0 && !tone) routed = true;
            return {
                audioState: context?.state ?? "none",
                audioRouted: routed,
                audioWired: wired || routed,
                audioBypass: bypass,
                audioMuted: muted,
                audioVolume: volume,
                audioDucked: (speaking || talking) && !muted,
                audioSuspended: suspended,
                audioGain: control
                    ? Math.round(control.gain.value * 1000) / 1000
                    : 0,
                audioInput,
                audioLevel: peak(tapOut),
                audioHiss: hiss?.level() ?? null,
                audioLoudness: round(leveller?.loudness() ?? null),
                audioTarget: loudness,
                audioTrim: round(leveller?.trim() ?? 0)!,
            };
        },
        reportBypass() {
            bypass++;
        },
        reportWired() {
            wired = true;
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            listeners.clear();
            setTone(false);
            leveller?.dispose();
            const sides = [...buses.values()].flatMap((bus) => [
                bus.input,
                bus.slider,
            ]);
            for (const node of [
                output,
                ...sides,
                control,
                tapIn,
                tapOut,
                tapLong,
            ])
                try {
                    node?.disconnect();
                } catch {
                    /* closed */
                }
            if (context && context.state !== "closed")
                void context.close().catch(() => {});
        },
    };
}
