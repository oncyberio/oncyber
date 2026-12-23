// Server only. Account sessions are independent of the Privy JWT exchange.
// Keep the verification policy in sync with multiplayer and Cloud Functions.
import type { ServerResponse } from "http";
import { serialize } from "cookie";
import jwt from "jsonwebtoken";
import { rotateGameLogin } from "./gameLogin";
import { cookieSettings } from "../cookieSettings";

const overlap = 90 * 86400;
const skew = 60;
const seconds = () => Math.floor(Date.now() / 1000);

function keys(now: number) {
    const legacy = process.env.SECRET_JWT_KEY;
    const key = process.env.SESSION_JWT_KEY;
    const date = process.env.SESSION_JWT_ROTATE_AT;
    if (!key && !date) return;
    const start = Date.parse(date) / 1000;
    if (
        !key ||
        Buffer.byteLength(key.trim()) < 32 ||
        key === legacy ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(date) ||
        !Number.isSafeInteger(start) ||
        start <= 0 ||
        new Date(start * 1000).toISOString() !== date.slice(0, -1) + ".000Z" ||
        (now < start && !legacy)
    )
        throw Error("Invalid session rotation configuration");
    return { key, start, end: start + overlap };
}

export function signSession(user: string, type?: string) {
    const now = seconds();
    const rotation = keys(now);
    const key =
        rotation && now >= rotation.start
            ? rotation.key
            : process.env.SECRET_JWT_KEY;
    return jwt.sign(
        { user, ...(type === undefined ? {} : { type }), iat: now },
        key,
        {
            algorithm: "HS256",
            expiresIn: cookieSettings.maxAge,
        }
    );
}

function read(token: string, now: number) {
    const rotation = keys(now);
    const legacy = process.env.SECRET_JWT_KEY;
    const invalid = () => Error("Invalid account session");
    if (!token || typeof token !== "string") throw invalid();

    function verify(key: string) {
        if (!key) throw invalid();
        const claims = jwt.verify(token, key, {
            algorithms: ["HS256"],
            clockTimestamp: now,
        });
        if (
            typeof claims === "string" ||
            typeof claims.user !== "string" ||
            !claims.user.trim()
        )
            throw invalid();
        if (
            rotation &&
            (!Number.isSafeInteger(claims.iat) ||
                claims.iat <= 0 ||
                claims.iat > now + skew ||
                !Number.isSafeInteger(claims.exp) ||
                claims.exp <= claims.iat)
        )
            throw invalid();
        return claims;
    }

    if (!rotation) return { claims: verify(legacy) };
    // All verifiers can be staged ahead of the coordinated signing change.
    try {
        return { claims: verify(rotation.key) };
    } catch {
        if (!legacy || now >= rotation.end) throw invalid();
    }
    const claims = verify(legacy);
    if (claims.iat > rotation.start + skew) throw invalid();
    return { claims, replace: now >= rotation.start ? rotation : undefined };
}

export function verifySession(token: string): string {
    return read(token, seconds()).claims.user;
}

// Only page loads can exchange the selected browser cookie. Explicit API
// credentials, account validation queries and CLI requests never set cookies.
export function pageSession(
    cookies: Record<string, string>,
    res: ServerResponse
) {
    const name = cookies?._CCA;
    const token = cookies?.[name];
    const now = seconds();
    const { claims, replace } = read(token, now);
    const user: string = claims.user;
    if (!replace || name !== user.toLowerCase()) return { user, token };

    // Preserve the original login time, privileges and absolute expiration.
    const exp = Math.min(claims.exp, replace.end);
    const updated = jwt.sign({ ...claims, exp }, replace.key, {
        algorithm: "HS256",
    });
    const maxAge = Math.min(cookieSettings.maxAge, exp - now);
    const cookie = serialize(name, updated, { ...cookieSettings, maxAge });
    const proof = rotateGameLogin(cookies, user, updated, maxAge);
    const existing = res.getHeader("Set-Cookie");
    const headers = existing == null ? [] : [existing].flat().map(String);
    res.setHeader("Set-Cookie", [
        ...headers,
        cookie,
        ...(proof ? [proof] : []),
    ]);
    return { user, token: updated };
}
