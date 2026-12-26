import { useCallback, useEffect, useRef, useState } from "react";

export type Sound = "move" | "select" | "back";

const preference = "oncyber:console-muted";
export default function useFeedback() {
    const [message, setMessage] = useState("");
    const [savedNotice, setSavedNotice] = useState(false);
    const [muted, setMuted] = useState(false);
    const audio = useRef<AudioContext>();
    const timer = useRef<number>();
    useEffect(() => {
        try {
            setMuted(localStorage.getItem(preference) === "true");
        } catch {}
        return () => {
            clearTimeout(timer.current);
            void audio.current?.close().catch(() => {});
        };
    }, []);
    const notify = useCallback((text: string, kind?: "saved") => {
        setSavedNotice(kind === "saved");
        clearTimeout(timer.current);
        setMessage(text);
        timer.current = window.setTimeout(() => setMessage(""), 1900);
    }, []);
    const sound = useCallback(
        (name: Sound) => {
            if (muted || !window.AudioContext) return;
            try {
                const context = (audio.current ??= new AudioContext());
                if (context.state === "suspended")
                    void context.resume().catch(() => {});
                const note = context.createOscillator();
                const volume = context.createGain();
                const start = context.currentTime;
                note.frequency.value = { move: 480, back: 330, select: 640 }[
                    name
                ];
                volume.gain.setValueAtTime(0, start);
                volume.gain.linearRampToValueAtTime(0.035, start + 0.006);
                volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
                note.connect(volume).connect(context.destination);
                note.start(start);
                note.stop(start + 0.14);
            } catch {
                // Some embedded browsers disable audio until a touch gesture.
            }
        },
        [muted]
    );
    function toggle() {
        setMuted(!muted);
        try {
            localStorage.setItem(preference, String(!muted));
        } catch {}
    }
    return { muted, toggle, sound, message, notify, savedNotice };
}
