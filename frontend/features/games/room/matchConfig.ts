import { getTurnIceServers } from "@utils/voiceChat/turnCredentials";
import type { IceConfig, MatchRoute } from "./matchRoute";

const STUN = [
    {
        urls: [
            "stun:stun1.l.google.com:19302",
            "stun:stun2.l.google.com:19302",
        ],
    },
];

/** The oldest runtime that keeps packets in order over two ways
 * (`MATCH_PROTOCOL` in games/runtime/src/match.ts), as `hello` says it. */
export const MATCH_PROTOCOL = 2;
/**
 * Games whose builds from before that may connect anyway. None is named in
 * the code: the site names the ones it tried in NEXT_PUBLIC_GAME_DIRECT_GAMES
 * (docs/games/direct-results.md, multiplayer/HOTFOOT-WAN.md). Rebuilt on the
 * current runtime, a game needs no entry.
 */
const list = (value: string | undefined) =>
    (value ?? "").split(",").map((id) => id.trim());

/**
 * What a table's `rtc` means from a room server that names no route. Only a
 * site that asks for "direct" and names the game takes it for the open way,
 * as before routes were sent. Everything else reads it as the closed one.
 */
export const unsaidTableRoute = (
    game: string,
    policy: string | undefined,
    tried: string | undefined
): MatchRoute =>
    policy === "direct" && !!game && list(tried).includes(game)
        ? "direct"
        : "relay";

/**
 * Whether this page may connect players of `game`, and how. On unless the
 * site says otherwise (docs/games/direct.md); the room has the last word on
 * the route. A game's manifest, URL and frame messages cannot turn it on
 * where the site or the room did not, nor name a server.
 */
export function matchConfig({
    game,
    protocol,
    policy,
    tried,
    except,
}: {
    game: string;
    /** `match` from the game's `hello`; 0 for a build that says nothing. */
    protocol: number;
    /** NEXT_PUBLIC_GAME_DIRECT. */
    policy?: string;
    /** NEXT_PUBLIC_GAME_DIRECT_GAMES: older builds that were tried. */
    tried?: string;
    /** NEXT_PUBLIC_GAME_DIRECT_EXCEPT: games that keep to the room. */
    except?: string;
}): IceConfig | undefined {
    // A value this page does not know turns it off, as a typo should.
    if (policy && !["on", "direct", "relay"].includes(policy)) return;
    if (!game || list(except).includes(game)) return;
    if (!(protocol >= MATCH_PROTOCOL) && !list(tried).includes(game)) return;
    if (typeof RTCPeerConnection === "undefined" || !globalThis.crypto?.subtle)
        return;
    let pending: Promise<RTCIceServer[]> | undefined;
    const relays = () =>
        (pending ??= getTurnIceServers().finally(() => {
            pending = undefined;
        }));
    return async (route) => {
        if (route === "direct" && policy !== "relay") {
            // Straight from one player to the other, who can then see the
            // address it comes from. A relay is the second choice.
            const turn = policy === "direct" ? [] : await relays();
            return { iceServers: [...STUN, ...turn] };
        }
        const turn = await relays();
        return turn.length
            ? { iceTransportPolicy: "relay", iceServers: turn }
            : null;
    };
}
