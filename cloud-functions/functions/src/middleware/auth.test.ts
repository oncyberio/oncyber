import test, { afterEach, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import auth, { verify } from "./auth";

const legacy = "previous-test-key";
const current = "new-test-key-for-the-account-session";
const rotation = "2030-03-01T00:00:00Z";
const cutover = Date.parse(rotation) / 1000;
const retirement = cutover + 90 * 86400;
const env = process.env;
let now: number;

beforeEach(() => {
    now = cutover;
    mock.method(Date, "now", () => now * 1000);
    process.env = {
        ...env,
        SECRET_JWT_KEY: legacy,
        SESSION_JWT_KEY: current,
        SESSION_JWT_ROTATE_AT: rotation,
    };
});
afterEach(() => {
    mock.restoreAll();
    process.env = env;
});

const session = (key: string, claims = {}, options: jwt.SignOptions = {}) =>
    jwt.sign(
        {
            user: "player",
            iat: cutover - 120,
            exp: retirement + 100,
            ...claims,
        },
        key,
        options
    );

test("single-key deployments retain the existing verifier", async () => {
    delete process.env.SESSION_JWT_KEY;
    delete process.env.SESSION_JWT_ROTATE_AT;
    const original = jwt.sign({ user: "player" }, legacy);
    assert.equal(await verify(original), "player");
    process.env.SESSION_JWT_KEY = process.env.SESSION_JWT_ROTATE_AT = "";
    assert.equal(await verify(original), "player");
    await assert.rejects(verify(session(current)));
});

test("accepts both keys in staging and retires the old key at exactly 90 days", async () => {
    for (now of [cutover - 30, cutover, retirement - 1]) {
        assert.equal(await verify(session(legacy)), "player");
        assert.equal(await verify(session(current)), "player");
    }
    now = retirement;
    await assert.rejects(verify(session(legacy)));
    assert.equal(await verify(session(current)), "player");
    delete process.env.SECRET_JWT_KEY;
    assert.equal(await verify(session(current)), "player");
    await assert.rejects(verify(session(legacy)));
});

test("only the old key has a fixed issuance cutoff", async () => {
    now = cutover + 3600;
    assert.equal(
        await verify(session(legacy, { iat: cutover + 60 })),
        "player"
    );
    await assert.rejects(verify(session(legacy, { iat: cutover + 61 })));
    assert.equal(await verify(session(current, { iat: now })), "player");
});

test("rotation verifies session identity, algorithm and time constraints on both keys", async () => {
    for (const key of [legacy, current]) {
        for (const claims of [
            { user: "  " },
            { user: 42 },
            { exp: now },
            { exp: now + 0.5 },
            { exp: now + 1, iat: now + 1 },
            { nbf: now + 1 },
            { iat: -1 },
            { iat: now + 0.5 },
            { iat: now + 61 },
        ])
            await assert.rejects(verify(session(key, claims)));
        await assert.rejects(verify(jwt.sign({ user: "player" }, key)));
        await assert.rejects(verify(session(key, {}, { noTimestamp: true })));
        await assert.rejects(verify(session(key, {}, { algorithm: "HS384" })));
    }
});

test("partial or ambiguous rotation configuration never falls back to the old key", async () => {
    const staged = process.env;
    now = cutover - 1;
    for (const override of [
        { SESSION_JWT_KEY: "" },
        { SESSION_JWT_KEY: "short".padEnd(32) },
        { SESSION_JWT_KEY: current, SECRET_JWT_KEY: current },
        { SESSION_JWT_ROTATE_AT: "" },
        { SESSION_JWT_ROTATE_AT: "2030-02-30T00:00:00Z" },
        { SESSION_JWT_ROTATE_AT: "2030-03-01T00:00:00.000Z" },
        { SESSION_JWT_ROTATE_AT: "2030-03-01T00:00:00+00:00" },
        { SECRET_JWT_KEY: "" },
    ]) {
        process.env = { ...staged, ...override };
        await assert.rejects(verify(session(legacy)));
        await assert.rejects(verify(session(current)));
    }
});

test("Cloud Functions accept the new account token and return a generic 401 for invalid tokens", async () => {
    const req = { headers: { "x-token": session(current) }, user: undefined };
    let calls = 0;
    await auth(req, {}, () => calls++);
    assert.equal(req.user, "player");
    let status: number;
    let body: unknown;
    const res = {
        status(code: number) {
            status = code;
            return this;
        },
        json(message) {
            body = message;
        },
    };
    req.headers["x-token"] = "invalid";
    await auth(req, res, () => calls++);
    assert.equal(status, 401);
    assert.deepEqual(body, { error: "Unauthorized Access" });
    assert.equal(calls, 1);
});
