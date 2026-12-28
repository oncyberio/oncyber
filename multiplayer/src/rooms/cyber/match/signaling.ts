import { performance } from "perf_hooks";
import { generateKeyPairSync, randomBytes, sign } from "crypto";
import type { Client, Room } from "colyseus";
import { PacketBudget } from "./roster";
import { hasTurn } from "../../../utils/turnIssuer";

/** How two players may connect: "direct" also tries TURN; "relay" only TURN. */
export type MatchRoute = "direct" | "relay";
type Env = Record<string, string | undefined>;

/**
 * The one place that decides how matches travel (docs/games/direct.md). Null
 * is the room. A page may choose less than it is told, never more.
 *
 * GAME_DIRECT            unset or "1": on. "relay": on, through TURN only, for
 *                        parties too. "0", "off" or anything else: the room.
 * GAME_DIRECT_STRANGERS  for tables in public rooms. Unset or "relay": TURN
 *                        only, so nobody learns a stranger's address.
 *                        "direct": as in a party. Anything else: the room.
 */
export function matchRoute(party: boolean, env: Env = process.env): MatchRoute | null {
    const all = env.GAME_DIRECT || "1";
    if (!["1", "on", "true", "direct", "relay"].includes(all)) return null;
    const strangers = env.GAME_DIRECT_STRANGERS || "relay";
    if (all !== "relay" && (party || strangers === "direct")) return "direct";
    if (!party && !["relay", "direct"].includes(strangers)) return null;
    // Without a relay to offer, do not have every pair try and fail.
    return hasTurn(env) ? "relay" : null;
}

/** Only relay candidates, without the address behind them. Null if none. */
export function relayedSdp(sdp: string) {
    if (!/^a=candidate:.* typ relay\b/m.test(sdp)) return null;
    return sdp
        .replace(/^a=candidate:(?!.* typ relay\b).*(?:\r?\n|$)/gm, "")
        .replace(/^(a=candidate:.*) raddr \S+ rport \d+/gm, "$1 raddr 0.0.0.0 rport 0")
        .replace(/^c=.*?(\r?)$/gm, "c=IN IP4 0.0.0.0$1")
        .replace(/^(m=application) \d+/gm, "$1 9");
}

// The authenticated room connection is the trust anchor. Never accept a
// client-supplied signing key, sender, seat, timestamp or destination scope.
// Short-lived attestations bind the entire SDP (including DTLS fingerprint)
// to a specific pair of live sessions. No SDP or ICE information is logged.
function rotate(now: number) {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
        namedCurve: "prime256v1",
    });
    return {
        privateKey,
        jwk: publicKey.export({ format: "jwk" }),
        until: now + 15 * 60_000,
    };
}
let key: ReturnType<typeof rotate> | undefined;

type Seat = { id: string; scope: string };
export function signSignal(room: string, from: string, sender: Seat, to: string, recipient: Seat, msg: any, now: number, route: MatchRoute = "direct") {
    if (!sender || !recipient || from === to || sender.scope !== recipient.scope || msg?.scope !== sender.scope) return null;
    const { kind, nonce } = msg;
    let { sdp = "" } = msg;
    if (typeof nonce !== "string" || !/^[0-9a-f]{24}$/.test(nonce)) return null;
    if (!["hello", "ready", "offer", "answer", "close"].includes(kind) || typeof sdp !== "string") return null;
    if (kind !== "close" && from < to !== (kind === "hello" || kind === "offer")) return null;
    if (kind === "offer" || kind === "answer") {
        if (sdp.length > 8192 || !/^a=fingerprint:sha-256 (?:[A-F0-9]{2}:){31}[A-F0-9]{2}\r?$/im.test(sdp)) return null;
        const media = sdp.match(/^m=.*/gm);
        if (media?.length !== 1 || !media[0].startsWith("m=application ")) return null;
        // Whatever the page was built with, no address leaves here.
        if (route === "relay") sdp = relayedSdp(sdp);
        if (!sdp) return null;
    } else if (sdp) return null;
    const claim = JSON.stringify({
        v: 1,
        room,
        scope: sender.scope,
        from,
        seat: sender.id,
        to,
        target: recipient.id,
        kind,
        nonce,
        sdp,
        issued: now,
    });
    if (!key || now >= key.until) key = rotate(now);
    const signature = sign("sha256", Buffer.from(claim), {
        key: key.privateKey,
        dsaEncoding: "ieee-p1363",
    }).toString("base64");
    return { claim, signature, jwk: key.jwk };
}

// Never goes back and never jumps, unlike Date.now(). All members of a room
// ask this one process, so its zero does not matter. `CLOCK` tells a page
// when it reaches another process, whose times cannot be compared.
const CLOCK = randomBytes(6).toString("hex");
const clock = () => Math.round(performance.now() * 100) / 100;

export class MatchSignals {
    private budgets = new Map<string, PacketBudget>();
    readonly enabled: boolean;
    /** Sent with the roster or table: may connect, and by which way. */
    readonly notice: { rtc?: 1; route?: MatchRoute };

    constructor(room: Room, channel: string, route: MatchRoute | null, seat: (session: string) => Seat | null) {
        this.enabled = route !== null;
        this.notice = route ? { rtc: 1, route } : {};
        room.onMessage(channel, (client: Client, msg: any) => {
            if (!this.enabled) return;
            const now = Date.now();
            const from = client.sessionId;
            if (!this.budgets.get(from)?.take(now)) return;
            const sender = seat(from);
            if (!sender) return;
            // A round trip with the room's time; never echo arbitrary input.
            if (msg?.kind === "ping" && Number.isSafeInteger(msg.id)) {
                client.send(channel, { pong: msg.id, at: clock(), clock: CLOCK });
                return;
            }
            const to = msg?.to;
            if (typeof to !== "string" || to.length > 64) return;
            const packet = signSignal(room.roomId, from, sender, to, seat(to), msg, now, route);
            if (packet) room.clients.find((c) => c.sessionId === to)?.send(channel, packet);
        });
    }
    join(id: string) {
        if (this.enabled) this.budgets.set(id, new PacketBudget(5, 24, Date.now()));
    }
    leave(id: string) {
        this.budgets.delete(id);
    }
}
