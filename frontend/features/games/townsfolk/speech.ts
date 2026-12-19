/** One utterance at a time, heard on the page: audio never passes through
 * the game frame. What the staff answer is read, not spoken (`readLine`). */
type Recognition = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult(event: {
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
    }): void;
    onerror(event: { error: string }): void;
    onend(): void;
    start(): void;
    abort(): void;
};
type Recognizer = new () => Recognition;
export function recognizer() {
    if (typeof window === "undefined") return;
    const host = window as Window & {
        SpeechRecognition?: Recognizer;
        webkitSpeechRecognition?: Recognizer;
    };
    return host.SpeechRecognition || host.webkitSpeechRecognition;
}

export function listenOnce(
    Engine: Recognizer,
    heard: (text: string, final: boolean) => void,
    fail: (message: string) => void
) {
    let active = true;
    let mic: Recognition;
    let timeout: ReturnType<typeof setTimeout>;
    function stop() {
        if (!active) return;
        active = false;
        clearTimeout(timeout);
        try {
            mic?.abort();
        } catch {
            /* already closed */
        }
    }
    function end(error = "") {
        if (!active) return;
        stop();
        fail(
            error === "not-allowed" || error === "service-not-allowed"
                ? "Microphone unavailable. Type instead."
                : "I missed that. Try again or type."
        );
    }
    try {
        mic = new Engine();
        mic.lang = navigator.language || "en";
        mic.continuous = false;
        mic.interimResults = true;
        mic.onresult = ({ results }) => {
            if (!active) return;
            const parts = Array.from(results);
            const text = parts
                .map((p) => p[0].transcript)
                .join(" ")
                .trim()
                .slice(0, 400);
            if (!text) return;
            const final = parts.every((part) => part.isFinal);
            if (final) stop();
            heard(text, final);
        };
        mic.onend = () => end();
        mic.onerror = (e) => end(e.error);
        timeout = setTimeout(end, 16000);
        mic.start();
    } catch {
        end("not-allowed");
    }
    return stop;
}

/** How long one word of a line takes to read, as it used to be spoken. */
export const WORD_MS = 385;

/**
 * Time a line as it is read. The staff have no voice: a line is read in its
 * bubbles and in the chat (Rayan, 2026-12-19: "dont do the tts its not
 * needed"). `beat` comes once for each word after the first, which is the
 * caller's own, so the worker's hands still mark the words, and `done`
 * when the line is over. Returns how to call it off.
 */
export function readLine(text: string, beat: () => void, done: () => void) {
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const duration = Math.min(25000, Math.max(3000, words * WORD_MS + 500));
    let word = 1;
    const pulse = setInterval(() => {
        if (++word > words) clearInterval(pulse);
        else beat();
    }, WORD_MS);
    const end = setTimeout(() => {
        clearInterval(pulse);
        done();
    }, duration);
    return () => {
        clearInterval(pulse);
        clearTimeout(end);
    };
}
