import { useEffect, useRef } from "react";
import { gameDevice, sendGameHealth } from "./gameHealth";
import { fetchGameRelease } from "./gameDisabled";
import { previewHealthEnabled } from "./previewHealth";
import {
    createTransportMonitor,
    TRANSPORT_SAMPLE_RATE,
    type TransportMonitor,
    type TransportWindow,
} from "./transportHealth";

// One sample decision for a visit, not for packets or for reconnects. The
// release may resolve after the page joins the room; don't reconnect to tag it.
export function useTransportHealth(
    game: string | null,
    hostedRelease: string | null | undefined,
    roomType: TransportWindow["roomType"],
    directPolicy: TransportWindow["directPolicy"]
) {
    const monitor = useRef<TransportMonitor | null>(null);
    const release = useRef(hostedRelease);
    release.current = hostedRelease;
    useEffect(() => {
        if (!game) return;
        const local = process.env.NODE_ENV === "development";
        const preview = previewHealthEnabled();
        if (
            !local &&
            !preview &&
            (process.env.NEXT_PUBLIC_VERCEL_ENV === "preview" ||
                !process.env.NEXT_PUBLIC_POSTHOG_KEY)
        )
            return;
        const rate = local || preview ? 1 : TRANSPORT_SAMPLE_RATE;
        if (Math.random() >= rate) return;
        const device = gameDevice();
        const visit = preview ? crypto.randomUUID() : undefined;
        let fallbackRelease = "unknown";
        let current = true;
        if (!release.current)
            void fetchGameRelease(game)
                .then((id) => {
                    if (current) fallbackRelease = id || "unknown";
                })
                .catch(() => {});
        const observer = createTransportMonitor({
            roomType,
            directPolicy,
            sampleRate: rate,
            send: (window) =>
                sendGameHealth(
                    {
                        game,
                        device,
                        release: release.current || fallbackRelease,
                        ...window,
                        gameEnvironment: local
                            ? "local"
                            : preview
                            ? "dev"
                            : "production",
                        gameBuild:
                            process.env.NEXT_PUBLIC_GAME_HEALTH_BUILD ||
                            "unknown",
                    },
                    visit
                ),
        });
        monitor.current = observer;
        const pagehide = () => observer.flush();
        window.addEventListener("pagehide", pagehide);
        return () => {
            observer.dispose();
            current = false;
            monitor.current = null;
            window.removeEventListener("pagehide", pagehide);
        };
    }, [game, roomType, directPolicy]);
    return monitor;
}
