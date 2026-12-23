/** @jest-environment node */
import handler, { config } from "../../../../pages/api/commerce/relay";
import { auth } from "@utils/middlewares/authMiddleware";
import { hasGameLogin } from "@utils/auth/gameLogin";
import origins from "./origins.json";
import { OUSD, RECIPIENT } from "./terms";

jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));
jest.mock("@utils/auth/gameLogin", () => ({ hasGameLogin: jest.fn() }));
const mockTransaction = jest.fn();
jest.mock("@utils/firebaseAdmin", () => ({
    db: {
        collection: (name: string) => ({
            doc: (id: string) => name + "/" + id,
        }),
        runTransaction: (run: unknown) => mockTransaction(run),
    },
}));

const env = process.env;
const originalFetch = globalThis.fetch;
const relay = jest.fn();
const write = jest.fn();
const account = "player-test";
const cookies = { _CCA: account, [account]: "private-session" };
const headers = {
    host: new URL(origins.preview).host,
    origin: origins.preview,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "x-oc-relay": "1",
};
const request = {
    owner: "0x" + "12".repeat(20),
    recipient: "0x" + "12".repeat(20),
    destination: 1,
    output: "500000000000000",
};
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const quote = { requestId: "opaque-quote" };
let row: { minute: number; count: number } | undefined;

beforeEach(() => {
    jest.resetAllMocks();
    process.env = {
        ...env,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        VERCEL_GIT_PULL_REQUEST_ID: "",
        GAME_TEMPO_MAINNET: "",
        PRIVY_GAME_WALLET: "tempo-mainnet",
        PRIVY_GAME_SIGNING_ORIGIN: origins.preview,
        GAME_RELAY_API_KEY: "  server-test-key  ",
    };
    (auth as jest.Mock).mockResolvedValue(account);
    (hasGameLogin as jest.Mock).mockReturnValue(true);
    row = undefined;
    write.mockImplementation((_, value) => {
        row = value;
    });
    mockTransaction.mockImplementation((run) =>
        run({ get: async () => ({ data: () => row }), set: write })
    );
    globalThis.fetch = relay.mockResolvedValue({
        ok: true,
        json: async () => quote,
    });
});

afterEach(() => {
    process.env = env;
    globalThis.fetch = originalFetch;
    jest.useRealTimers();
});

async function invoke(changes: Record<string, unknown> = {}) {
    const req = {
        method: "POST",
        headers,
        cookies,
        query: {},
        body: request,
        ...changes,
    };
    const res = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        end: jest.fn(),
    };
    await handler(req as any, res as any);
    expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    const code = res.status.mock.calls[0][0];
    if (code !== 200) {
        expect(res.json).not.toHaveBeenCalled();
        expect(res.end).toHaveBeenCalledWith();
    }
    return { code, data: res.json.mock.calls[0]?.[0] };
}

test("the server proxy is disabled without its own key and outside the designated preview", async () => {
    const trusted = process.env;
    for (const override of [
        { GAME_RELAY_API_KEY: " " },
        { GAME_RELAY_API_KEY: undefined },
        { VERCEL_ENV: "production" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { VERCEL_GIT_PULL_REQUEST_ID: "123" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { GAME_TEMPO_MAINNET: "off" },
        { PRIVY_GAME_WALLET: "sepolia" },
        { PRIVY_GAME_SIGNING_ORIGIN: origins.production },
    ]) {
        process.env = { ...trusted, ...override };
        expect((await invoke()).code).toBe(404);
    }
    expect(auth).not.toHaveBeenCalled();
    expect(relay).not.toHaveBeenCalled();
});

test("enabling production Tempo checkout does not enable Relay", async () => {
    const { tempoAppId, tempoEmbeddedEnabled } = require("./serverConfig");
    Object.assign(process.env, {
        VERCEL_ENV: "production",
        VERCEL_GIT_COMMIT_REF: "main",
        PRIVY_GAME_SIGNING_ORIGIN: origins.production,
        PRIVY_TEMPO_APP_ID: tempoAppId,
        PRIVY_TEMPO_APP_SECRET: "test-only",
        PRIVY_GAME_SESSION_KEY: "x".repeat(32),
        PRIVY_GAME_JWT_PRIVATE_KEY: "test-only",
    });
    expect(tempoEmbeddedEnabled(process.env)).toBe(true);
    for (const origin of [origins.production, origins.preview]) {
        const h = { ...headers, origin, host: new URL(origin).host };
        expect((await invoke({ headers: h })).code).toBe(404);
    }
    expect(auth).not.toHaveBeenCalled();
    expect(relay).not.toHaveBeenCalled();
});

test("only same-origin JSON POSTs without bearer or query overrides reach authentication", async () => {
    expect(config.api.bodyParser.sizeLimit).toBe("1kb");
    for (const patch of [
        { host: "other.test" },
        { origin: "null" },
        { origin: origins.production },
        { "sec-fetch-site": "cross-site" },
        { "content-type": "text/plain" },
        { "x-oc-relay": undefined },
        { authorization: "Bearer ignored" },
    ]) {
        expect((await invoke({ headers: { ...headers, ...patch } })).code).toBe(
            404
        );
    }
    expect((await invoke({ method: "GET" })).code).toBe(404);
    expect((await invoke({ query: { token: "ignored" } })).code).toBe(404);
    expect(auth).not.toHaveBeenCalled();
    expect(relay).not.toHaveBeenCalled();
});

test("rejects unbounded or substituted routes before quota or upstream use", async () => {
    for (const patch of [
        { owner: RECIPIENT },
        { owner: OUSD },
        { owner: "0x" + "z".repeat(40) },
        { recipient: "0x" + "0".repeat(40) },
        { recipient: usdc },
        { recipient: OUSD },
        { destination: 792703809 },
        { destination: "8453" },
        { destination: 4217 },
        { token: "not-an-auth-path" },
        { originCurrency: usdc },
        { txs: [{}] },
        { output: "0" },
        { output: "10000000000000001" },
        { output: "0100000" },
        { output: "1e6" },
        { output: 100000 },
        { output: "100000.0" },
    ]) {
        expect((await invoke({ body: { ...request, ...patch } })).code).toBe(
            400
        );
    }
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(relay).not.toHaveBeenCalled();
});

test("both account authentication and a current game login are required before reserving quota", async () => {
    (auth as jest.Mock).mockRejectedValueOnce(Error("signed out"));
    expect((await invoke()).code).toBe(401);
    for (const id of ["", "not/an/account", "a".repeat(129)]) {
        (auth as jest.Mock).mockResolvedValueOnce(id);
        expect((await invoke()).code).toBe(401);
    }
    (hasGameLogin as jest.Mock).mockReturnValueOnce(false);
    expect((await invoke()).code).toBe(401);
    expect(hasGameLogin).toHaveBeenCalledWith(cookies, account);
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(relay).not.toHaveBeenCalled();
});

test.each(["500000000000000", "10000000000000000"])(
    "builds a v3 quote of %s units and sends the API key only to Relay",
    async (output) => {
        expect(await invoke({ body: { ...request, output } })).toEqual({
            code: 200,
            data: quote,
        });
        expect(auth).toHaveBeenCalledWith({
            headers,
            cookies,
            method: "POST",
            query: {},
        });
        expect(write).toHaveBeenCalledWith("gameRelayUsage/" + account, {
            minute: expect.any(Number),
            count: 1,
        });
        expect(write.mock.invocationCallOrder[0]).toBeLessThan(
            relay.mock.invocationCallOrder[0]
        );
        expect(relay).toHaveBeenCalledTimes(1);
        const [url, options] = relay.mock.calls[0];
        expect(url).toBe("https://api.relay.link/quote/v3");
        expect(options).toMatchObject({
            method: "POST",
            redirect: "error",
            cache: "no-store",
        });
        expect(options.headers).toEqual({
            "Content-Type": "application/json",
            "x-api-key": "server-test-key",
        });
        expect(JSON.parse(options.body)).toEqual({
            user: request.owner,
            recipient: request.recipient,
            originChainId: 4217,
            originCurrency: OUSD.toLowerCase(),
            destinationChainId: 1,
            destinationCurrency: "0x" + "0".repeat(40),
            tradeType: "EXACT_OUTPUT",
            amount: output,
            explicitDeposit: true,
            includeProtocolData: true,
        });
    }
);

test("caps quote attempts at twelve per minute and counts upstream failures", async () => {
    jest.useFakeTimers();
    const minute = Math.floor(Date.now() / 60000);
    row = { minute, count: 11 };
    relay.mockRejectedValueOnce(Error("private provider error"));
    expect((await invoke()).code).toBe(503);
    expect((await invoke()).code).toBe(429);
    expect(relay).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(60000);
    expect((await invoke()).code).toBe(200);
    expect(row).toEqual({ minute: minute + 1, count: 1 });
});

test("quota storage failures never start an upstream request", async () => {
    mockTransaction.mockRejectedValueOnce(Error("storage unavailable"));
    expect((await invoke()).code).toBe(503);
    expect(relay).not.toHaveBeenCalled();
});

test("does not echo provider errors or retry a rejected request", async () => {
    for (const status of [429, 401, 500]) {
        relay.mockResolvedValueOnce({
            ok: false,
            status,
            json: async () => ({ error: "private" }),
        });
        expect((await invoke()).code).toBe(status === 429 ? 429 : 422);
    }
    relay.mockResolvedValueOnce({
        ok: true,
        json: async () => {
            throw Error("malformed");
        },
    });
    expect((await invoke()).code).toBe(503);
    expect(relay).toHaveBeenCalledTimes(4);
});

test("aborts a stalled upstream quote", async () => {
    jest.useFakeTimers();
    relay.mockImplementationOnce(() => new Promise(() => {}));
    const task = invoke();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(relay).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(9001);
    expect((await task).code).toBe(503);
    expect(relay.mock.calls[0][1].signal.aborted).toBe(true);
});
