import { createCipheriv, createHmac, randomBytes } from "crypto";
import { verifyOncyberSession } from "./oncyberToken";

/** Only the room and the commerce API share this key. No JWT key fallback. */
export function commerceSecret() {
    const secret = process.env.GAME_ROOM_PROOF_SECRET;
    if (!secret || secret.trim().length < 32) return;
    if (secret === process.env.SECRET_JWT_KEY || secret === process.env.SESSION_JWT_KEY) return;
    return secret;
}

export const sameAccount = (a: string, b: string) => a === b || (/^0x[0-9a-f]{40}$/i.test(a) && a.toLowerCase() === b.toLowerCase());

/** Never read the mutable public profile or a game-provided user ID for payments. */
export function verifiedMember(options: Pick<JoinParams, "proof" | "userId">, now: number) {
    const auth = verifyOncyberSession(options.proof, undefined, now);
    if (!auth || !Number.isSafeInteger(auth.expiresAt) || auth.expiresAt <= now || !/^[A-Za-z0-9_-][A-Za-z0-9_:@.+-]{0,127}$/.test(auth.user) || typeof options.userId !== "string" || !sameAccount(auth.user, options.userId)) return;
    return { account: auth.user, expiresAt: auth.expiresAt };
}

interface Visit {
    game: string;
    room: string;
    session: string;
    target: string;
    account: string;
    recipient: string;
}

type Grant = { kind: "pair" } | { kind: "reward"; id: string; activity: "targets-v1"; score: number };

/**
 * Opaque to both clients. HMAC derives separate audience keys for presence
 * and outcomes. AES-GCM authenticates the whole record and hides both IDs.
 * The API verifies this artifact in commerce/social/roomProof.ts.
 */
export function sealRoomProof(secret: string, visit: Visit, grant: Grant, now: number, validUntil: number) {
    const aud = "oncyber:game-social:v1";
    const key = createHmac("sha256", secret)
        .update(aud + ":" + grant.kind)
        .digest();
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    const claims = {
        aud,
        ...visit,
        ...grant,
        id: grant.kind === "pair" ? randomBytes(16).toString("hex") : grant.id,
        issuedAt: now,
        expiresAt: Math.min(validUntil, now + (grant.kind === "pair" ? 15_000 : 60_000)),
    };
    return Buffer.concat([nonce, cipher.update(JSON.stringify(claims), "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64url");
}
