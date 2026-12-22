/** Verifies an Oncyber session JWT (HS256, signed with SECRET_JWT_KEY). */
import { createHmac, timingSafeEqual } from "crypto";

const b64url = (value: Buffer) => value.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (part: string) => JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));

/** The account the token was issued to, or undefined when it does not verify. */
export function verifyOncyberToken(token: unknown, secret = process.env.SECRET_JWT_KEY, now = Date.now()): string | undefined {
    return verifyOncyberSession(token, secret, now)?.user;
}

/** Room commerce needs the verified expiry as well as the account. */
export function verifyOncyberSession(token: unknown, secret = process.env.SECRET_JWT_KEY, now = Date.now()): { user: string; expiresAt?: number } | undefined {
    if (!secret || typeof token !== "string" || token.length > 4096) return undefined;
    const parts = token.split(".");
    if (parts.length !== 3) return undefined;
    try {
        if (decode(parts[0]).alg !== "HS256") return undefined;
        const expected = Buffer.from(b64url(createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest()));
        const actual = Buffer.from(parts[2]);
        if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
        const claims = decode(parts[1]);
        if (typeof claims.exp === "number" && claims.exp * 1000 <= now) return undefined;
        if (typeof claims.user !== "string") return undefined;
        return { user: claims.user, expiresAt: Number.isSafeInteger(claims.exp) ? claims.exp * 1000 : undefined };
    } catch {
        return undefined;
    }
}

/** True only when `token` proves the caller is `userId`. */
export function provesUser(userId: unknown, token: unknown) {
    const verified = verifyOncyberToken(token);
    return typeof userId === "string" && !!verified && verified.toLowerCase() === userId.toLowerCase();
}
