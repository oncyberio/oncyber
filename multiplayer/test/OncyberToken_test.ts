import assert from "assert";
import { createHmac } from "crypto";
import { commerceSecret, verifiedMember } from "../src/identity/gameCommerce";
import { provesUser, verifyOncyberSession, verifyOncyberToken } from "../src/identity/oncyberToken";

const b64 = (v: any) => Buffer.from(JSON.stringify(v)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function sign(claims: any, secret: string, alg = "HS256") {
    const head = b64({ alg, typ: "JWT" }), body = b64(claims);
    const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `${head}.${body}.${sig}`;
}

describe("Oncyber session tokens", () => {
    const secret = "s".repeat(40);
    const next = "n".repeat(32);
    const at = "2027-02-01T00:00:00Z";
    const cutover = Date.parse(at);
    const seconds = cutover / 1000;
    const retire = cutover + 90 * 24 * 60 * 60 * 1000;
    const user = "player";
    const claims = { user, iat: seconds - 120, exp: retire / 1000 + 3600 };
    const env = ["SECRET_JWT_KEY", "SESSION_JWT_KEY", "SESSION_JWT_ROTATE_AT", "GAME_ROOM_PROOF_SECRET"];
    const saved = env.map(key => process.env[key]);
    beforeEach(() => {
        process.env.SECRET_JWT_KEY = secret;
        delete process.env.SESSION_JWT_KEY;
        delete process.env.SESSION_JWT_ROTATE_AT;
    });
    afterEach(() => {
        env.forEach((key, i) => {
            if (saved[i] === undefined) delete process.env[key];
            else process.env[key] = saved[i];
        });
    });

    function rotate() {
        process.env.SESSION_JWT_KEY = next;
        process.env.SESSION_JWT_ROTATE_AT = at;
    }

    it("verifies the issued account", () => {
        const token = sign({ user: "0xAbC", exp: Math.floor(Date.now() / 1000) + 60 }, secret);
        assert.equal(verifyOncyberToken(token), "0xAbC");
        assert.equal(provesUser("0xabc", token), true);
        assert.equal(provesUser("0xother", token), false);
    });

    it("rejects forged, expired or none-alg tokens", () => {
        assert.equal(verifyOncyberToken(sign({ user: "a" }, "wrong-secret")), undefined);
        assert.equal(verifyOncyberToken(sign({ user: "a", exp: 1 }, secret)), undefined);
        assert.equal(verifyOncyberToken(sign({ user: "a" }, secret, "none")), undefined);
        assert.equal(provesUser("a", undefined), false);
    });

    it("retains legacy single-key and isolated explicit-key verification", () => {
        const old = sign({ user }, secret);
        process.env.SESSION_JWT_KEY = "";
        process.env.SESSION_JWT_ROTATE_AT = "";
        assert.equal(verifyOncyberToken(old), user);
        rotate();
        assert.equal(verifyOncyberToken(old, secret), user);
        assert.equal(verifyOncyberToken(old, next), undefined);
        assert.equal(verifyOncyberToken(old, ""), undefined);
        assert.equal(verifyOncyberToken(sign(claims, next), secret, cutover), undefined);
    });

    it("stages both keys and never extends the verified room membership", () => {
        rotate();
        const old = sign(claims, secret);
        const current = sign(claims, next);
        for (const now of [cutover - 1000, cutover, retire - 1]) {
            assert.deepStrictEqual(verifyOncyberSession(old, undefined, now), { user, expiresAt: retire });
            assert.deepStrictEqual(verifyOncyberSession(current, undefined, now), { user, expiresAt: claims.exp * 1000 });
        }
        assert.deepStrictEqual(verifiedMember({ userId: user, proof: old }, cutover), { account: user, expiresAt: retire });
        assert.equal(verifiedMember({ userId: user, proof: old }, retire), undefined);
        assert.equal(verifyOncyberToken(old, undefined, retire), undefined);
        assert.equal(verifyOncyberToken(current, undefined, retire), user);
        const short = sign({ ...claims, exp: seconds + 10 }, secret);
        assert.deepStrictEqual(verifyOncyberSession(short, undefined, cutover), { user, expiresAt: cutover + 10_000 });
        assert.equal(verifyOncyberToken(short, undefined, cutover + 10_000), undefined);
    });

    it("bounds legacy issuance by the cutover and checks both keys against the current clock", () => {
        rotate();
        const now = cutover + 120_000;
        const later = { ...claims, iat: seconds + 61 };
        assert.equal(verifyOncyberToken(sign({ ...claims, iat: seconds + 60 }, secret), undefined, now), user);
        assert.equal(verifyOncyberToken(sign(later, secret), undefined, now), undefined);
        assert.equal(verifyOncyberToken(sign(later, next), undefined, now), user);
        for (const key of [secret, next]) {
            for (const patch of [
                { user: "" }, { user: " " }, { iat: undefined }, { iat: 0 }, { iat: -1 }, { iat: seconds + 0.5 },
                { iat: seconds + 61 }, { iat: seconds + 10, exp: seconds + 10 },
                { exp: seconds }, { exp: undefined }, { exp: "later" }, { exp: seconds + 0.5 },
                { nbf: seconds + 1 }, { nbf: "invalid" },
            ]) assert.equal(verifyOncyberToken(sign({ ...claims, ...patch }, key), undefined, cutover), undefined);
            assert.equal(verifyOncyberToken(sign(claims, key, "none"), undefined, cutover), undefined);
        }
    });

    it("fails closed for incomplete, malformed, weak or duplicate rotation settings", () => {
        const old = sign(claims, secret);
        const current = sign(claims, next);
        for (const [key, stamp] of [
            [next, ""], ["", at], ["x".repeat(31) + " ", at], [secret, at],
            [next, "2027-02-30T00:00:00Z"], [next, "2027-02-01T00:00:00.000Z"],
            [next, "2027-02-01T00:00:00+00:00"], [next, "1970-01-01T00:00:00Z"], [next, "invalid"],
        ]) {
            process.env.SESSION_JWT_KEY = key;
            process.env.SESSION_JWT_ROTATE_AT = stamp;
            assert.equal(verifyOncyberToken(old, undefined, cutover), undefined);
            assert.equal(verifyOncyberToken(current, undefined, cutover), undefined);
        }
        rotate();
        delete process.env.SECRET_JWT_KEY;
        assert.equal(verifyOncyberToken(current, undefined, cutover - 1), undefined);
        assert.equal(verifyOncyberToken(current, undefined, cutover), user);
        assert.equal(verifyOncyberToken(current, undefined, retire), user);
        assert.equal(verifyOncyberToken(old, undefined, retire), undefined);
    });

    it("counts trimmed UTF-8 bytes but verifies with the exact new secret", () => {
        rotate();
        const key = " " + "é".repeat(16) + " ";
        process.env.SESSION_JWT_KEY = key;
        assert.equal(verifyOncyberToken(sign(claims, key), undefined, cutover), user);
        assert.equal(verifyOncyberToken(sign(claims, key.trim()), undefined, cutover), undefined);
    });

    it("rejects either account signing key as a room proof secret", () => {
        rotate();
        for (const key of [secret, next]) {
            process.env.GAME_ROOM_PROOF_SECRET = key;
            assert.equal(commerceSecret(), undefined);
        }
        const independent = "p".repeat(32);
        process.env.GAME_ROOM_PROOF_SECRET = independent;
        assert.equal(commerceSecret(), independent);
    });
});
