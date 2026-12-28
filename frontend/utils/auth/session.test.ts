/** @jest-environment node */
import jwt from "jsonwebtoken";
import { ServerResponse } from "http";
import { auth } from "../middlewares/authMiddleware";
import { pageSession, signSession, verifySession } from "./session";
import { cookieSettings } from "../cookieSettings";
import { BasicServerSideProps } from "../serverside/BasicServerSideProps";
import { feedBasicServerSideProps } from "../serverside/feedBasicServerSideProps";

jest.mock(
    "@api/accounts/user/utils",
    () => ({
        fetchUserByWalletIdCached: async () => ({ id: "GoogleUser42" }),
    }),
    { virtual: true }
);

const oldKey = "previous-test-secret";
const newKey = "current-session-key-for-tests-only-12345";
const rotateAt = "2030-03-01T00:00:00Z";
const start = Date.parse(rotateAt) / 1000;
const end = start + 90 * 86400;
const user = "GoogleUser42";
const name = user.toLowerCase();
const valid = { user, iat: start - 3600, exp: start + 300 };
const legacy = jwt.sign(valid, oldKey);
const cookies = { _CCA: name, [name]: legacy };
const original = process.env;

function response() {
    return new ServerResponse({ method: "GET" } as any);
}

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(start * 1000);
    process.env = {
        ...original,
        SECRET_JWT_KEY: oldKey,
        SESSION_JWT_KEY: newKey,
        SESSION_JWT_ROTATE_AT: rotateAt,
    };
});
afterEach(() => {
    process.env = original;
    jest.useRealTimers();
});

test("old deployments and unconfigured development installations retain their existing contract", () => {
    delete process.env.SESSION_JWT_KEY;
    delete process.env.SESSION_JWT_ROTATE_AT;
    expect(jwt.verify(signSession(user), oldKey)).toMatchObject({
        user,
        exp: start + cookieSettings.maxAge,
    });
    expect(verifySession(jwt.sign({ user }, oldKey))).toBe(user);
    expect(pageSession(cookies, response()).token).toBe(legacy);
});

test("staging reads both keys, signs with the old key and leaves browsers alone until cutover", () => {
    jest.setSystemTime((start - 1) * 1000);
    const res = response();
    expect(jwt.verify(signSession(user), oldKey)).toMatchObject({ user });
    expect(verifySession(jwt.sign(valid, newKey))).toBe(user);
    expect(pageSession(cookies, res)).toEqual({ user, token: legacy });
    expect(res.hasHeader("Set-Cookie")).toBe(false);
    jest.setSystemTime(start * 1000);
    const issued = signSession(user);
    expect(jwt.verify(issued, newKey)).toMatchObject({
        user,
        exp: start + 30 * 86400,
    });
    expect(() => jwt.verify(issued, oldKey)).toThrow();
});

test.each(["landing", "game"])(
    "a returning %s visitor gets one replacement cookie and the same bearer in page props",
    async (route) => {
        const res = response();
        res.setHeader("Set-Cookie", "another=value");
        const context = {
            req: {
                headers: {
                    cookie: "_CCA=" + name + "; " + name + "=" + legacy,
                },
            },
            res,
        };
        const result =
            route === "landing"
                ? await feedBasicServerSideProps(context)
                : await BasicServerSideProps()(context);
        const token = (result as any).props.token;
        expect(jwt.verify(token, newKey)).toEqual(valid);
        expect((result as any).props.userId).toBe(user);
        const [other, updated] = res.getHeader("Set-Cookie") as string[];
        expect(other).toBe("another=value");
        expect(updated).toContain(name + "=" + token + ";");
        for (const flag of [
            "Max-Age=300",
            "Path=/",
            "Secure",
            "HttpOnly",
            "SameSite=Lax",
        ])
            expect(updated).toContain(flag);
        const next = response();
        expect(pageSession({ ...cookies, [name]: token }, next)).toEqual({
            user,
            token,
        });
        expect(next.hasHeader("Set-Cookie")).toBe(false);
        jest.setSystemTime(valid.exp * 1000);
        for (const value of [legacy, token])
            expect(() => verifySession(value)).toThrow();
    }
);

test("only the selected account is rotated and a CLI bearer never creates a browser cookie", async () => {
    const other = jwt.sign({ ...valid, user: "another" }, oldKey);
    const res = response();
    const selection = { ...cookies, _CCA: "another", another: other };
    const req = {
        cookies: selection,
        headers: { authorization: "Bearer " + legacy },
    };
    await expect(auth(req)).resolves.toBe(user);
    expect(pageSession(selection, res).user).toBe("another");
    expect(res.getHeader("Set-Cookie")).toEqual([
        expect.stringMatching(/^another=/),
    ]);
    expect(selection.another).toBe(other);
    expect(selection[name]).toBe(legacy);
    const mismatched = response();
    pageSession({ _CCA: "unrelated", unrelated: legacy }, mismatched);
    expect(mismatched.hasHeader("Set-Cookie")).toBe(false);
});

test("migration cannot extend a session past retirement or re-enable an old key", () => {
    const long = jwt.sign({ ...valid, exp: end + 1000 }, oldKey);
    jest.setSystemTime((end - 1) * 1000);
    const { token } = pageSession({ ...cookies, [name]: long }, response());
    expect(jwt.verify(token, newKey)).toMatchObject({ user, exp: end });
    jest.setSystemTime(end * 1000);
    expect(() => verifySession(long)).toThrow();
    expect(() => verifySession(token)).toThrow();
    delete process.env.SECRET_JWT_KEY;
    expect(verifySession(signSession(user))).toBe(user);
});

test("expired, invalid, unbounded and post-cutover old sessions never migrate", () => {
    jest.setSystemTime((start + 200) * 1000);
    for (const token of [
        "invalid",
        jwt.sign(valid, "different-key"),
        jwt.sign(valid, oldKey, { algorithm: "HS512" }),
        jwt.sign({ ...valid, user: " " }, oldKey),
        jwt.sign({ ...valid, exp: start }, oldKey),
        jwt.sign({ ...valid, iat: start + 61 }, oldKey),
        jwt.sign({ ...valid, nbf: start + 210 }, oldKey),
        jwt.sign({ ...valid, iat: start + 261 }, newKey),
        jwt.sign(valid, oldKey, { noTimestamp: true }),
        jwt.sign({ user }, oldKey),
    ]) {
        const res = response();
        expect(() => pageSession({ ...cookies, [name]: token }, res)).toThrow();
        expect(res.hasHeader("Set-Cookie")).toBe(false);
    }
});

test.each([
    ["", rotateAt],
    [newKey, ""],
    [oldKey, rotateAt],
    ["short", rotateAt],
    [newKey, "2030-02-30T00:00:00Z"],
    [newKey, "2030-03-01"],
    [newKey, "nonsense"],
])("invalid migration configuration fails closed (%#)", (key, at) => {
    process.env.SESSION_JWT_KEY = key;
    process.env.SESSION_JWT_ROTATE_AT = at;
    expect(() => verifySession(legacy)).toThrow();
    expect(() => signSession(user)).toThrow();
});

test("the site, arena and upload functions agree on issued, migrated and retired credentials", async () => {
    const {
        verifyOncyberToken,
    } = require("../../../multiplayer/src/identity/oncyberToken");
    const {
        verify: verifyUpload,
    } = require("../../../cloud-functions/functions/src/middleware/auth");
    async function consistent(token: string, allowed: boolean) {
        if (allowed) {
            expect(verifySession(token)).toBe(user);
            expect(verifyOncyberToken(token)).toBe(user);
            await expect(verifyUpload(token)).resolves.toBe(user);
        } else {
            expect(() => verifySession(token)).toThrow();
            expect(verifyOncyberToken(token)).toBeUndefined();
            await expect(verifyUpload(token)).rejects.toThrow();
        }
    }
    jest.setSystemTime((start - 300) * 1000);
    const old = signSession(user);
    await consistent(old, true);
    jest.setSystemTime(start * 1000);
    const rotated = pageSession({ ...cookies, [name]: old }, response()).token;
    expect(rotated).not.toBe(old);
    for (const token of [old, rotated, signSession(user)])
        await consistent(token, true);
    jest.setSystemTime((start + 86400 * 30 - 300) * 1000);
    for (const token of [old, rotated]) await consistent(token, false);
    const long = jwt.sign({ ...valid, exp: end + 300 }, oldKey);
    jest.setSystemTime((end - 1) * 1000);
    await consistent(long, true);
    jest.setSystemTime(end * 1000);
    await consistent(long, false);
    await consistent(signSession(user), true);
});
