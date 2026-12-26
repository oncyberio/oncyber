import jwt from "jsonwebtoken";

const rotationWindow = 90 * 24 * 60 * 60;
const clockSkew = 60;

export default async function auth(req, res, next) {
    try {
        req.user = await verify(req.headers["x-token"]);
        next();
    } catch {
        res.status(401).json({ error: "Unauthorized Access" });
    }
}

export async function verify(token: string): Promise<string> {
    const {
        SECRET_JWT_KEY: legacy,
        SESSION_JWT_KEY: current,
        SESSION_JWT_ROTATE_AT: rotation,
    } = process.env;
    if (!current && !rotation) {
        // Preserve the existing token contract until rotation is staged.
        if (!legacy) throw Error("Missing signing key");
        return (jwt.verify(token, legacy) as jwt.JwtPayload).user;
    }

    const now = Math.floor(Date.now() / 1000);
    const cutover = Date.parse(rotation) / 1000;
    if (
        !current ||
        current === legacy ||
        Buffer.byteLength(current.trim()) < 32 ||
        !rotation ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(rotation) ||
        !Number.isSafeInteger(cutover) ||
        cutover <= 0 ||
        new Date(cutover * 1000).toISOString().replace(".000Z", "Z") !==
            rotation ||
        (!legacy && now < cutover)
    )
        throw Error("Invalid session key rotation");

    // Stage verification before the issuer switches keys. No token can
    // extend use of the old key past the original session lifetime.
    const keys = [{ key: current, latest: now + clockSkew }];
    if (legacy && now < cutover + rotationWindow)
        keys.push({ key: legacy, latest: Math.min(now, cutover) + clockSkew });
    for (const { key, latest } of keys) {
        let claims: jwt.JwtPayload | string;
        try {
            claims = jwt.verify(token, key, {
                algorithms: ["HS256"],
                clockTimestamp: now,
            });
        } catch {
            continue;
        }
        if (
            typeof claims !== "string" &&
            typeof claims.user === "string" &&
            claims.user.trim() &&
            Number.isSafeInteger(claims.iat) &&
            claims.iat > 0 &&
            claims.iat <= latest &&
            Number.isSafeInteger(claims.exp) &&
            claims.exp > claims.iat &&
            claims.exp > now
        )
            return claims.user;
    }
    throw Error("Failed to authenticate token.");
}
