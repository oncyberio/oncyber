// Server-only. Neither this secret nor the decoded record belongs in the game
// or the browser response. See multiplayer/src/identity/gameCommerce.ts.
import { createDecipheriv, createHmac } from "crypto";

export type RoomProof = {
    id: string;
    game: string;
    room: string;
    session: string;
    target: string;
    account: string;
    recipient: string;
    issuedAt: number;
    expiresAt: number;
} & (
    | { kind: "pair" }
    | { kind: "reward"; activity: "targets-v1"; score: 4 | 5 }
);

const visitId = (id: unknown) =>
    typeof id === "string" && /^[A-Za-z0-9_-]{1,96}$/.test(id);
const accountId = (id: unknown) =>
    typeof id === "string" &&
    /^[A-Za-z0-9_-][A-Za-z0-9_:@.+-]{0,127}$/.test(id);
const sameAccount = (a: string, b: string) =>
    a === b ||
    (/^0x[0-9a-f]{40}$/i.test(a) && a.toLowerCase() === b.toLowerCase());

/**
 * Bind to the API's own signed-in account, game and action. A pair proves
 * co-presence only at issuance. Match room, session and target to the quote
 * again before settling. Consume the id atomically with the ledger write.
 */
export function verifyRoomProof(
    proof: unknown,
    account: string,
    game: string,
    kind: RoomProof["kind"],
    now = Date.now()
): RoomProof | null {
    const secret = process.env.GAME_ROOM_PROOF_SECRET;
    if (
        !secret ||
        secret.trim().length < 32 ||
        secret === process.env.SECRET_JWT_KEY ||
        secret === process.env.SESSION_JWT_KEY ||
        (kind !== "pair" && kind !== "reward") ||
        !Number.isSafeInteger(now) ||
        !accountId(account) ||
        typeof game !== "string" ||
        !/^[a-z0-9][a-z0-9-]{0,62}$/.test(game) ||
        typeof proof !== "string" ||
        !/^[A-Za-z0-9_-]{64,2048}$/.test(proof)
    )
        return null;
    try {
        const aud = "oncyber:game-social:v1";
        const key = createHmac("sha256", secret)
            .update(aud + ":" + kind)
            .digest();
        const wire = Buffer.from(proof, "base64url");
        if (wire.toString("base64url") !== proof) return null;
        const bytes = Uint8Array.from(wire);
        const decipher = createDecipheriv(
            "aes-256-gcm",
            Uint8Array.from(key),
            bytes.subarray(0, 12)
        );
        decipher.setAuthTag(bytes.subarray(-16));
        const plaintext =
            decipher.update(bytes.subarray(12, -16), undefined, "utf8") +
            decipher.final("utf8");
        const p = JSON.parse(plaintext);
        if (
            p.aud !== aud ||
            p.kind !== kind ||
            p.game !== game ||
            !accountId(p.account) ||
            !sameAccount(p.account, account) ||
            !accountId(p.recipient) ||
            typeof p.id !== "string" ||
            !/^[a-f0-9]{32}$/.test(p.id) ||
            !visitId(p.room) ||
            !visitId(p.session) ||
            !visitId(p.target) ||
            !Number.isSafeInteger(p.issuedAt) ||
            !Number.isSafeInteger(p.expiresAt) ||
            p.issuedAt > now + 2000 ||
            p.expiresAt <= now ||
            p.expiresAt <= p.issuedAt ||
            p.expiresAt - p.issuedAt > (kind === "pair" ? 15_000 : 60_000)
        )
            return null;
        if (kind === "pair") {
            if (p.session === p.target || sameAccount(p.account, p.recipient))
                return null;
        } else if (
            p.session !== p.target ||
            p.account !== p.recipient ||
            p.activity !== "targets-v1" ||
            (p.score !== 4 && p.score !== 5)
        )
            return null;
        return p;
    } catch {
        return null;
    }
}
