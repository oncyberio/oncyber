import { useEffect, useState } from "react";
import { connectedPads } from "../../../games/runtime/src/pad";

export function usePadConnected() {
    const [connected, setConnected] = useState(
        () => typeof window !== "undefined" && connectedPads().length > 0
    );
    useEffect(() => {
        const read = () => setConnected(connectedPads().length > 0);
        read();
        window.addEventListener("focus", read);
        window.addEventListener("gamepadconnected", read);
        window.addEventListener("gamepaddisconnected", read);
        return () => {
            window.removeEventListener("focus", read);
            window.removeEventListener("gamepadconnected", read);
            window.removeEventListener("gamepaddisconnected", read);
        };
    }, []);
    return connected;
}
