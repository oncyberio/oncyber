import { getTurnIceServers } from "@utils/voiceChat/turnCredentials";
import type { IceConfig } from "./matchMesh";

// Only the trusted parent can opt in. A game's manifest, URL and frame
// messages cannot authorize IP exposure or supply an ICE endpoint.
export function matchConfig(policy: string | undefined): IceConfig | undefined {
    if (typeof RTCPeerConnection === "undefined" || !globalThis.crypto?.subtle)
        return;
    if (policy !== "direct" && policy !== "relay") return;
    try {
        if (
            policy === "direct" &&
            localStorage.getItem("oncyber:direct-games") !== "1"
        )
            return;
    } catch {
        return;
    }
    let pending: Promise<RTCIceServer[]> | undefined;
    return async () => {
        pending ??= getTurnIceServers().finally(() => {
            pending = undefined;
        });
        const turn = await pending;
        if (policy === "relay")
            return turn.length
                ? { iceTransportPolicy: "relay", iceServers: turn }
                : null;
        return {
            iceServers: [
                {
                    urls: [
                        "stun:stun1.l.google.com:19302",
                        "stun:stun2.l.google.com:19302",
                    ],
                },
                ...turn,
            ],
        };
    };
}
