import {
    SOUND_STORAGE_KEY,
    soundStore,
} from "@features/games/contract/gameAudio";
import { playSound } from "@features/world-scripts/sounds";

// Host receipt feedback, only after a verified automatic purchase.
// Never defer a sound to a later interaction if verification took too long.
export function purchaseFeedback() {
    if (
        typeof document === "undefined" ||
        document.visibilityState !== "visible" ||
        !document.hasFocus() ||
        !navigator.userActivation?.isActive
    )
        return;
    try {
        if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
            navigator.vibrate?.(12);
    } catch {
        // Some devices disallow vibration.
    }
    try {
        // The shared store defaults to full volume, including when storage
        // is blocked. Require an explicit setting that still matches the dock.
        const { muted, volume } = soundStore().get();
        if (muted || volume <= 0) return;
        const saved = JSON.parse(
            localStorage.getItem(SOUND_STORAGE_KEY) || "null"
        );
        if (saved?.muted === false && saved.volume === volume)
            playSound("coin", volume * 0.1);
    } catch {
        // Optional feedback can never interrupt fulfillment.
    }
}
