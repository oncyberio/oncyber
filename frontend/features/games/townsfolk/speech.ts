/** One utterance at a time. Audio never passes through the game frame. */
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

export const WORD_MS = 385;

const readingTime = (words: number) =>
    Math.min(25000, Math.max(3000, words * WORD_MS + 500));

/** The first word starts with the bubble. Mark the rest at reading pace. */
export function readLine(text: string, beat: () => void, done: () => void) {
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const duration = readingTime(words);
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

/** Only a voice-enabled creator character can answer a spoken question aloud. */
export function sayLine(
    text: string,
    lang: string,
    volume: number,
    beat: () => void,
    done: () => void
) {
    let active = true;
    const synth = window.speechSynthesis;
    let line: SpeechSynthesisUtterance | undefined;
    const duration = readingTime(text.split(/\s+/).length);
    let timeout = setTimeout(finish, duration);
    function stop() {
        if (!active) return;
        active = false;
        clearTimeout(timeout);
        if (line) synth.cancel();
    }
    function finish() {
        if (!active) return;
        stop();
        done();
    }
    if (volume && synth && window.SpeechSynthesisUtterance) {
        try {
            line = new SpeechSynthesisUtterance(text);
            line.lang = lang;
            line.volume = volume;
            const voices = synth
                .getVoices()
                .filter((v) => v.lang.split("-")[0] === lang.split("-")[0]);
            const local = voices.filter((v) => v.localService);
            const suitable = local.length ? local : voices;
            if (suitable.length) line.voice = suitable[0];
            line.onboundary = (e) => {
                if (active && e.name === "word") beat();
            };
            line.onstart = () => {
                if (!active) return;
                clearTimeout(timeout);
                timeout = setTimeout(finish, duration + 5000);
                beat();
            };
            line.onend = finish;
            // No voices installed: time the acting and captions as a read.
            line.onerror = () => {
                line = undefined;
            };
            synth.speak(line);
        } catch {
            line = undefined;
        }
    }
    return stop;
}
