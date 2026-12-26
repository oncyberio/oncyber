/** @jest-environment node */
import { parse } from "cookie";
import { gameLoginCookie } from "@utils/auth/gameLogin";
import { signSession } from "@utils/auth/session";
import handler from "../../../../pages/api/commerce/luna-allowance";
import origins from "./origins.json";

const mockTransaction = jest.fn();
jest.mock("@utils/firebaseAdmin", () => ({
    db: {
        collection: (path: string) => ({
            doc: (id: string) => path + "/" + id,
        }),
        runTransaction: (work: unknown) => mockTransaction(work),
    },
}));

const account = "0x" + "A".repeat(40);
const device = "d".repeat(64);
const first = "a".repeat(64);
const second = "b".repeat(64);
const create = { account, device, previous: null, next: first };
const verify = { ...create, previous: first };
const headers = {
    origin: origins.preview,
    host: new URL(origins.preview).host,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "x-oc-luna-allowance": "1",
};
function login(id: string, owner = id) {
    const name = id.toLowerCase();
    const token = signSession(id);
    const proof = gameLoginCookie(headers, id, token, {
        type: id.startsWith("0x") ? "ethereum" : "web2",
        owner,
    });
    return { _CCA: name, [name]: token, ...parse(proof?.split(";")[0] ?? "") };
}

async function call(body: unknown, override = {}) {
    const res = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        end: jest.fn(),
    };
    await handler(
        {
            method: "POST",
            headers,
            cookies: login(account),
            query: {},
            body,
            ...override,
        } as any,
        res as any
    );
    expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    expect(res.end).toHaveBeenCalledWith();
    return res.status.mock.calls[0][0];
}

const original = process.env;
const docs = new Map<string, unknown>();
const tx = {
    get: async (id: string) => ({
        exists: docs.has(id),
        data: () => docs.get(id),
    }),
    set: jest.fn((id: string, data: unknown) => docs.set(id, data)),
    delete: jest.fn((id: string) => docs.delete(id)),
};
beforeEach(() => {
    process.env = {
        ...original,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_TARGET_ENV: "preview",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        VERCEL_GIT_PULL_REQUEST_ID: "",
        PRIVY_GAME_SIGNING_ORIGIN: origins.preview,
        PRIVY_GAME_SESSION_KEY: "test-game-key".repeat(3),
        PRIVY_GAME_JWT_PRIVATE_KEY: "test-only",
        PRIVY_GAME_WALLET: "tempo-mainnet",
        PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
        PRIVY_TEMPO_APP_SECRET: "test-only",
        GAME_TEMPO_MAINNET: "",
        GAMES_PREVIEW: "1",
        LUNA_SHARED_BUILD: "1",
        SECRET_JWT_KEY: "test-account-key".repeat(3),
        SESSION_JWT_KEY: "",
        SESSION_JWT_ROTATE_AT: "",
    };
    docs.clear();
    jest.clearAllMocks();
    // A losing Firestore transaction sees the winning write on retry.
    let queue = Promise.resolve();
    mockTransaction.mockImplementation((run) => {
        queue = queue.then(() => run(tx));
        return queue;
    });
});
afterEach(() => {
    process.env = original;
});

test("only one tab advances a checkpoint and stale tabs cannot restore or remove it", async () => {
    expect(await call(verify)).toBe(409);
    expect(await call(create)).toBe(204);
    expect(await call(create)).toBe(409);
    expect(await call(verify)).toBe(204);
    expect(tx.set).toHaveBeenCalledTimes(1);
    const update = { ...verify, next: second };
    expect(await Promise.all([call(update), call(update)])).toEqual([204, 409]);
    expect(await call(verify)).toBe(409);
    expect(await call({ ...verify, next: null })).toBe(409);
    expect(tx.delete).not.toHaveBeenCalled();
    expect(await call({ ...update, previous: second, next: null })).toBe(204);
    expect(docs.size).toBe(0);
    expect(await call({ ...create, next: null })).toBe(204);
    expect(tx.set).toHaveBeenCalledTimes(2);
});

test("commitments are opaque and bound to both the authenticated account and browser", async () => {
    expect(await call(create)).toBe(204);
    const other = "AnotherPlayer";
    const browser = "e".repeat(64);
    expect(
        await call({ ...verify, account: other }, { cookies: login(other) })
    ).toBe(409);
    expect(await call({ ...verify, device: browser })).toBe(409);
    expect(
        await call({ ...create, account: other }, { cookies: login(other) })
    ).toBe(204);
    expect(await call({ ...create, device: browser })).toBe(204);
    expect(docs.size).toBe(3);
    for (const [id, value] of docs) {
        expect(id).toMatch(/^gameSandboxLedger\/luna_allowance_[0-9a-f]{64}$/);
        expect(value).toEqual({
            commitment: expect.stringMatching(/^[0-9a-f]{64}$/),
        });
    }
    const records = JSON.stringify([...docs]);
    for (const text of [
        account.toLowerCase(),
        other,
        device,
        browser,
        first,
        process.env.PRIVY_GAME_SESSION_KEY,
    ])
        expect(records).not.toContain(text);
    const [a, b] = [...docs.keys()];
    docs.set(a, docs.get(b));
    expect(await call(verify)).toBe(409);
    docs.set(a, {});
    expect(await call(create)).toBe(409);
    expect(await call(verify)).toBe(409);
    mockTransaction.mockRejectedValueOnce(Error("offline"));
    expect(await call(verify)).toBe(503);
});

test("requires the matching primary account login and a strict same-origin request", async () => {
    expect(await call(create, { cookies: {} })).toBe(403);
    expect(await call(create, { cookies: login(account, "unrelated") })).toBe(
        403
    );
    expect(await call(create, { cookies: login("OtherPlayer") })).toBe(403);
    for (const patch of [
        { origin: "null" },
        { host: "other" },
        { "sec-fetch-site": "cross-site" },
        { "content-type": "text/plain" },
        { "x-oc-luna-allowance": undefined },
        { authorization: "Bearer ignored" },
    ])
        expect(await call(create, { headers: { ...headers, ...patch } })).toBe(
            404
        );
    expect(await call(create, { method: "GET" })).toBe(404);
    expect(await call(create, { query: { token: "ignored" } })).toBe(404);
    for (const patch of [
        { token: "ignored" },
        { remaining: "1" },
        { device: first.toUpperCase() },
        { previous: undefined },
        { previous: "0".repeat(63) },
        { next: 42 },
        { account: "guest" },
    ])
        expect(await call({ ...create, ...patch })).toBe(400);
    expect(mockTransaction).not.toHaveBeenCalled();
});

test("cannot create records outside the selected embedded preview", async () => {
    const enabled = process.env;
    for (const patch of [
        { VERCEL_GIT_COMMIT_REF: "other" },
        { VERCEL_TARGET_ENV: "production" },
        { VERCEL_GIT_PULL_REQUEST_ID: "1" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { GAME_TEMPO_MAINNET: "off" },
        { PRIVY_GAME_WALLET: "moderato" },
        { PRIVY_GAME_SESSION_KEY: "" },
        { PRIVY_TEMPO_APP_ID: "other" },
        { PRIVY_GAME_SIGNING_ORIGIN: origins.production },
    ]) {
        process.env = { ...enabled, ...patch };
        expect(await call(create)).toBe(404);
    }
    expect(mockTransaction).not.toHaveBeenCalled();
});
