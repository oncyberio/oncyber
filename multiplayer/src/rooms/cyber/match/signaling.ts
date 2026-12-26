import { performance } from "perf_hooks";
import { generateKeyPairSync, randomBytes, sign } from "crypto";
import type { Client, Room } from "colyseus";
import { PacketBudget } from "./roster";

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
export function signSignal(room: string, from: string, sender: Seat, to: string, recipient: Seat, msg: any, now: number) {
    if (!sender || !recipient || from === to || sender.scope !== recipient.scope || msg?.scope !== sender.scope) return null;
    const { kind, nonce, sdp = "" } = msg;
    if (typeof nonce !== "string" || !/^[0-9a-f]{24}$/.test(nonce)) return null;
    if (!["hello", "ready", "offer", "answer", "close"].includes(kind) || typeof sdp !== "string") return null;
    if (kind !== "close" && from < to !== (kind === "hello" || kind === "offer")) return null;
    if (kind === "offer" || kind === "answer") {
        if (sdp.length > 8192 || !/^a=fingerprint:sha-256 (?:[A-F0-9]{2}:){31}[A-F0-9]{2}\r?$/im.test(sdp)) return null;
        const media = sdp.match(/^m=.*/gm);
        if (media?.length !== 1 || !media[0].startsWith("m=application ")) return null;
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
    readonly enabled = process.env.GAME_DIRECT === "1";

    constructor(room: Room, channel: string, seat: (session: string) => Seat | null) {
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
            const packet = signSignal(room.roomId, from, sender, to, seat(to), msg, now);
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
