/** @jest-environment node */
import handler from "../../../../pages/api/commerce/screen";
import { auth } from "@utils/middlewares/authMiddleware";
import { ORIGIN } from "./terms";

jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));
const mockTransaction = jest.fn();
jest.mock("@utils/firebaseAdmin", () => ({
    db: {
        collection: (path: string) => ({
            doc: (id: string) => path + "/" + id,
        }),
        runTransaction: (run: unknown) => mockTransaction(run),
    },
}));

const settings = {
    VERCEL: "1",
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "dev-commerce",
    VERCEL_GIT_REPO_OWNER: "oncyberio",
    VERCEL_GIT_REPO_SLUG: "oncyber",
    VERCEL_GIT_PULL_REQUEST_ID: "",
    GAME_TEMPO_SCREEN_KEY: "test-only",
    GAME_TEMPO_MAINNET: "",
    PRIVY_GAME_SIGNING_ORIGIN: ORIGIN,
};
const previousEnv = process.env,
    previousFetch = globalThis.fetch;
const model = jest.fn(),
    account = "0x" + "A".repeat(40);
const body = {
    action: "allowance",
    large: false,
    largeShare: false,
    highFee: false,
    newDestination: false,
    missingQuote: false,
};
const headers = {
    host: new URL(ORIGIN).host,
    origin: ORIGIN,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "x-oc-screen": "1",
};
const invoke = async (changes: Record<string, unknown> = {}) => {
    const req = {
        method: "POST",
        headers,
        cookies: {},
        query: {},
        body,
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
    return {
        code: res.status.mock.calls[0][0],
        data: res.json.mock.calls[0]?.[0],
    };
};
const output = (text: string) => ({
    ok: true,
    json: async () => ({
        status: "completed",
        output: [
            {
                type: "message",
                role: "assistant",
                status: "completed",
                content: [{ type: "output_text", text }],
            },
        ],
    }),
});
let used: number;
beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...previousEnv, ...settings };
    globalThis.fetch = model;
    (auth as jest.Mock).mockResolvedValue(account);
    used = 0;
    mockTransaction.mockImplementation((run) =>
        run({
            get: async () => ({
                exists: !!used,
                data: () => ({ requests: used }),
            }),
            set: (ref: string, data: { requests: number }) => {
                expect(ref).toMatch(
                    new RegExp(
                        "^aiUsageDaily/" +
                            account.toLowerCase() +
                            "_tempo-screen_[0-9]{8}$"
                    )
                );
                used = data.requests;
            },
        })
    );
});
afterEach(() => {
    process.env = previousEnv;
    globalThis.fetch = previousFetch;
    jest.useRealTimers();
});
test("rejects untrusted sites, other deployments, token overrides and arbitrary fields", async () => {
    for (const patch of [
        { origin: "null" },
        { host: "other" },
        { "sec-fetch-site": "cross-site" },
        { "x-oc-screen": "0" },
        { authorization: "Bearer ignored" },
    ])
        expect((await invoke({ headers: { ...headers, ...patch } })).code).toBe(
            404
        );
    expect((await invoke({ method: "GET" })).code).toBe(404);
    expect((await invoke({ query: { token: "ignored" } })).code).toBe(404);
    for (const fields of [
        { message: "custom" },
        { address: account },
        { large: "true" },
        { action: "sign" },
    ])
        expect((await invoke({ body: { ...body, ...fields } })).code).toBe(400);
    for (const patch of [
        { VERCEL_ENV: "production" },
        { GAME_TEMPO_MAINNET: "off" },
        { PRIVY_GAME_SIGNING_ORIGIN: "https://www.oncyber.com" },
        { VERCEL_GIT_PULL_REQUEST_ID: "42" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
    ]) {
        process.env = { ...previousEnv, ...settings, ...patch };
        expect((await invoke()).code).toBe(404);
    }
    expect(auth).not.toHaveBeenCalled();
    expect(model).not.toHaveBeenCalled();
});
test("no dedicated key or no login incurs no paid or quota calls", async () => {
    delete process.env.GAME_TEMPO_SCREEN_KEY;
    expect(await invoke()).toEqual({ code: 200, data: { source: "rules" } });
    process.env.GAME_TEMPO_SCREEN_KEY = settings.GAME_TEMPO_SCREEN_KEY;
    (auth as jest.Mock).mockRejectedValueOnce(Error("signed out"));
    expect((await invoke()).code).toBe(401);
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(model).not.toHaveBeenCalled();
});
test("reserves capacity before the call, sends only validated flags and enforces daily cap", async () => {
    used = 19;
    model.mockImplementation(async () => {
        expect(used).toBe(20);
        return output('{"decision":"review"}');
    });
    expect(await invoke()).toEqual({
        code: 200,
        data: { source: "ai", decision: "review" },
    });
    expect((await invoke()).code).toBe(429);
    expect(model).toHaveBeenCalledTimes(1);
    const [url, request] = model.mock.calls[0],
        data = JSON.parse(request.body);
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(request.body).not.toContain(account);
    expect(request.body).not.toContain(settings.GAME_TEMPO_SCREEN_KEY);
    expect(JSON.parse(data.input)).toEqual(body);
    expect(data).toMatchObject({
        store: false,
        text: { format: { type: "json_schema", strict: true } },
    });
});
test("rejects refusal, unknown responses and malformed decisions without leaking provider output", async () => {
    for (const response of [
        { ok: false },
        output("bad"),
        output('{"decision":"allow"}'),
        output('{"decision":"standard","extra":true}'),
        { ok: true, json: async () => ({ status: "incomplete" }) },
    ]) {
        model.mockResolvedValueOnce(response);
        expect((await invoke()).code).toBe(503);
    }
    expect(used).toBe(5);
});
test("late quota reservation never starts a paid request", async () => {
    jest.useFakeTimers();
    let release: (value: boolean) => void;
    mockTransaction.mockImplementationOnce(
        () =>
            new Promise<boolean>((r) => {
                release = r;
            })
    );
    const response = invoke();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    jest.advanceTimersByTime(3001);
    expect((await response).code).toBe(503);
    release(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(model).not.toHaveBeenCalled();
});
