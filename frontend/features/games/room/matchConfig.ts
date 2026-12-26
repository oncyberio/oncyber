import { getTurnIceServers } from "@utils/voiceChat/turnCredentials";
import type { IceConfig } from "./matchMesh";

const STUN = [
    {
        urls: [
            "stun:stun1.l.google.com:19302",
            "stun:stun2.l.google.com:19302",
        ],
    },
];

// Only the site can turn this on, for the games it names: state and events
// take separate ways, so a game is tried with it first. A game's manifest,
// URL and frame messages cannot authorize IP exposure or supply an endpoint.
export function matchConfig(
    policy: string | undefined,
    games: string | undefined,
    game: string
): IceConfig | undefined {
    const named = (games ?? "").split(",").map((id) => id.trim());
    if (!game || !named.includes(game)) return;
    if (typeof RTCPeerConnection === "undefined" || !globalThis.crypto?.subtle)
        return;
    // Straight from one player to the other, who can then see the address it
    // comes from. No relay: whoever cannot be reached so plays by the room.
    if (policy === "direct") return async () => ({ iceServers: STUN });
    if (policy !== "relay") return;
    let pending: Promise<RTCIceServer[]> | undefined;
    return async () => {
        pending ??= getTurnIceServers().finally(() => {
            pending = undefined;
        });
        const turn = await pending;
        return turn.length
            ? { iceTransportPolicy: "relay", iceServers: turn }
            : null;
    };
}
