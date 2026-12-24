/** Verifies Oncyber account sessions (HS256) on room join and login. */
import { createHmac, timingSafeEqual } from "crypto";

const b64url = (value: Buffer) => value.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (part: string) => JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));

const OVERLAP_MS = 90 * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 60;

type SessionKeys = { current: string; previous?: string; cutover?: number };

/** Use the same UTC cutover on every verifier. A partial rollout must not
 * silently re-enable the old key after its retirement. */
function sessionKeys(secret: string | undefined, now: number): SessionKeys | undefined {
    if (secret !== undefined) return secret ? { current: secret } : undefined;
    const { SECRET_JWT_KEY: previous, SESSION_JWT_KEY: current, SESSION_JWT_ROTATE_AT: at } = process.env;
    if (!current && !at) return previous ? { current: previous } : undefined;
    if (!current || Buffer.byteLength(current.trim()) < 32 || current === previous) return;
    if (!at || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(at)) return;
    const cutover = Date.parse(at);
    if (!Number.isSafeInteger(cutover) || cutover <= 0 || new Date(cutover).toISOString() !== at.replace("Z", ".000Z")) return;
    if (now < cutover && !previous) return;
    return { current, previous: now < cutover + OVERLAP_MS ? previous : undefined, cutover };
}

/** The account the token was issued to, or undefined when it does not verify. */
export function verifyOncyberToken(token: unknown, secret?: string, now = Date.now()): string | undefined {
    return verifyOncyberSession(token, secret, now)?.user;
}

/** Room commerce needs the verified expiry as well as the account. */
export function verifyOncyberSession(token: unknown, secret?: string, now = Date.now()): { user: string; expiresAt?: number } | undefined {
    if (typeof token !== "string" || token.length > 4096 || !Number.isFinite(now)) return;
    const parts = token.split(".");
    if (parts.length !== 3) return;
    try {
        const keys = sessionKeys(secret, now);
        if (!keys || decode(parts[0]).alg !== "HS256") return;
        const actual = Buffer.from(parts[2]);
        const matches = (key: string) => {
            const expected = Buffer.from(b64url(createHmac("sha256", key).update(`${parts[0]}.${parts[1]}`).digest()));
            return actual.length === expected.length && timingSafeEqual(actual, expected);
        };
        const previous = !matches(keys.current);
        if (previous && (!keys.previous || !matches(keys.previous))) return;
        const { user, iat, exp, nbf } = decode(parts[1]);
        if (typeof user !== "string" || (typeof exp === "number" && exp * 1000 <= now)) return;
        if (keys.cutover === undefined) {
            return { user, expiresAt: Number.isSafeInteger(exp) ? exp * 1000 : undefined };
        }
        const nowSeconds = Math.floor(now / 1000);
        if (!user.trim() || !Number.isSafeInteger(iat) || iat <= 0 || !Number.isSafeInteger(exp) || exp <= iat) return;
        if (iat > nowSeconds + CLOCK_SKEW_SECONDS) return;
        if (nbf !== undefined && (!Number.isFinite(nbf) || nbf > nowSeconds)) return;
        if (previous && iat > keys.cutover / 1000 + CLOCK_SKEW_SECONDS) return;
        // A joined player cannot keep issuing commerce proofs past key retirement.
        return { user, expiresAt: previous ? Math.min(exp * 1000, keys.cutover + OVERLAP_MS) : exp * 1000 };
    } catch {
        return undefined;
    }
}

/** True only when `token` proves the caller is `userId`. */
export function provesUser(userId: unknown, token: unknown) {
    const verified = verifyOncyberToken(token);
    return typeof userId === "string" && !!verified && verified.toLowerCase() === userId.toLowerCase();
}
