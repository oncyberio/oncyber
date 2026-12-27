import { useEffect, useMemo, useRef, useState } from "react";
import { createGameAudioBridge, soundStore } from "../contract/gameAudio";
import { readGameMessage } from "../contract/gameContract";
import type { GameSettingValue } from "../contract/gameSettings";
import {
    soundBusOf,
    soundMixSettings,
    soundMixStore,
    type SoundBus,
} from "../contract/soundMix";
import { GameControl } from "./gameControls";
import { heardSound } from "@features/sound/soundHint";

/**
 * Connects the game frame to the page's sound: the shared setting, the first
 * gesture, and whether someone in the room is speaking (from the page's
 * voice: `useGameSocial`'s `talking`). `send` is GamePage's, which puts each
 * message in the form the game speaks; `fromGame` vouches for the frame.
 * Returns the sliders for the parts of the mix the game uses, as rows for
 * Settings; `change` takes a changed row, and says whether it was one of them.
 */
export function useGameAudio({
    game,
    fromGame,
    send,
    speaking = false,
}: {
    game: string;
    fromGame: (event: MessageEvent) => boolean;
    send: (message: object) => void;
    speaking?: boolean;
}) {
    const io = useRef({ fromGame, send });
    io.current = { fromGame, send };
    const [buses, setBuses] = useState<SoundBus[]>([]);
    const [levels, setLevels] = useState(() => soundMixStore().get().levels);
    useEffect(
        () =>
            soundMixStore().subscribe(() =>
                setLevels(soundMixStore().get().levels)
            ),
        []
    );
    const speak = useRef<(speaking: boolean) => void>(() => {});
    useEffect(() => {
        const bridge = createGameAudioBridge({
            post: (kind, data) =>
                io.current.send({ type: `${game}:${kind}`, ...data }),
            mix: soundMixStore(),
            game,
            onBuses: setBuses,
        });
        speak.current = bridge.setSpeaking;
        const receive = (event: MessageEvent) => {
            if (!io.current.fromGame(event)) return;
            const kind = readGameMessage(event.data?.type, game)?.kind;
            // The game's output asks as soon as it exists (`hello: true`),
            // or its own sound control asks for mute.
            if (kind === "audio") {
                // The game is heard for the first time: the M label, once.
                if (event.data?.sounding === true) return heardSound();
                bridge.receive(event.data);
            }
            // Again once the game is up, in the form it greeted in.
            else if (kind === "ready") bridge.sync();
        };
        window.addEventListener("message", receive);
        return () => {
            window.removeEventListener("message", receive);
            speak.current = () => {};
            bridge.dispose();
        };
    }, [game]);
    useEffect(() => speak.current(speaking), [speaking]);
    const items = useMemo(
        () => soundMixSettings(buses, levels),
        [buses, levels]
    );
    return {
        items,
        change(id: string, value: GameSettingValue) {
            const bus = soundBusOf(id);
            if (bus) soundMixStore().setLevel(bus, Number(value));
            return bus !== null;
        },
    };
}

/** The page's own sound control; the game's control changes the same setting. */
export function GameSoundButton({ onDone }: { onDone?: () => void }) {
    const [muted, setMuted] = useState(false);
    useEffect(() => {
        setMuted(soundStore().get().muted);
        return soundStore().subscribe((setting) => setMuted(setting.muted));
    }, []);
    return (
        <GameControl
            aria-pressed={!muted}
            title={muted ? "Turn sound on" : "Turn sound off"}
            onClick={() => {
                soundStore().set({ muted: !muted });
                onDone?.();
            }}
        >
            {muted ? "Sound off" : "Sound on"}
        </GameControl>
    );
}
