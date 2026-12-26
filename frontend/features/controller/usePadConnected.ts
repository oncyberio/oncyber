import { useSyncExternalStore } from "react";
import { connectedPads } from "../../../games/runtime/src/pad";

function subscribe(read: () => void) {
    window.addEventListener("focus", read);
    window.addEventListener("gamepadconnected", read);
    window.addEventListener("gamepaddisconnected", read);
    return () => {
        window.removeEventListener("focus", read);
        window.removeEventListener("gamepadconnected", read);
        window.removeEventListener("gamepaddisconnected", read);
    };
}

const connected = () => connectedPads().length > 0;

// Home renders on the server. Hydrate the same neutral indicator before
// reading any controllers already connected in this browser.
export function usePadConnected() {
    return useSyncExternalStore(subscribe, connected, () => false);
}
