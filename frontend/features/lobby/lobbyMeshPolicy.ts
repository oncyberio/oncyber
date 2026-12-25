import { getTurnIceServers } from "@utils/voiceChat/turnCredentials";

export function meshBudget(cores: number, phone: boolean, saveData: boolean) {
    if (saveData) return 0;
    if (phone || !cores || cores <= 4) return 3;
    return 7;
}

// Social discovery needs separate consent from games and voice. Never
// expose ICE addresses merely because somebody walked up to the viewer.
export function lobbyMeshPolicy(policy: string | undefined, endpoint: string) {
    if (
        (policy !== "direct" && policy !== "relay") ||
        typeof RTCPeerConnection === "undefined" ||
        !globalThis.isSecureContext
    )
        return;
    const limit = () => {
        try {
            if (
                document.hidden ||
                localStorage.getItem("oncyber:lobby-mesh") !== policy
            )
                return 0;
            return meshBudget(
                navigator.hardwareConcurrency,
                navigator.maxTouchPoints > 0,
                Boolean((navigator as any).connection?.saveData)
            );
        } catch {
            return 0;
        }
    };
    if (!limit()) return;
    let request: Promise<RTCIceServer[]> | undefined;
    return {
        limit,
        ice: async (): Promise<RTCConfiguration | null> => {
            request ??= getTurnIceServers(2500, endpoint).finally(() => {
                request = undefined;
            });
            const turn = await request;
            if (policy === "relay")
                return turn.length
                    ? { iceTransportPolicy: "relay", iceServers: turn }
                    : null;
            return {
                iceServers: [
                    { urls: "stun:stun1.l.google.com:19302" },
                    ...turn,
                ],
            };
        },
    };
}
