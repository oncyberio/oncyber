/** @jest-environment node */
import {
    askForJson,
    checkAiAccess,
    dailyUsage,
} from "@utils/worldScripts/server";
import { availableMicros, grayLimits, requestHold } from "./gray";
import {
    checkBuilderAccess,
    checkPurchaseAccess,
    reserveGray,
    settleGray,
} from "./budget";
import { starter } from "@features/world-builder/plan";
import { enqueue, getProject, saveProject } from "./project";
import { balances } from "./creditLedger";
import { runJob } from "./worker";

// Serialize transactions as Firestore does when they touch the same rollup.
const mockDocs = new Map<string, Record<string, any>>();
let mockQueue: Promise<unknown> = Promise.resolve();
jest.mock("@utils/firebaseAdmin", () => ({
    db: {
        collection: (name: string) => ({
            doc: (id: string) => {
                const path = name + "/" + id;
                return {
                    path,
                    get: async () => ({
                        exists: mockDocs.has(path),
                        data: () => mockDocs.get(path),
                    }),
                };
            },
        }),
        runTransaction: (fn: any) => {
            const next = mockQueue.then(() =>
                fn({
                    get: (ref: any) => ref.get(),
                    set: ({ path }: any, value: any, options: any) => {
                        mockDocs.set(
                            path,
                            options?.merge
                                ? { ...mockDocs.get(path), ...value }
                                : value
                        );
                    },
                })
            );
            mockQueue = next.catch(() => null);
            return next;
        },
    },
}));
jest.mock("@api/accounts/authenticate/utils/link", () => ({
    getAccountDoc: async () => null,
}));
jest.mock("@utils/siteAdmins", () => ({ isSiteAdmin: () => false }));

const baseEnv = process.env;
const original = global.fetch;
const fetcher = jest.fn();
const response = (data: unknown, status = 200) => ({
    ok: status === 200,
    status,
    json: async () => data,
});
const key = () => response({ data: { balance: "4", limit: 2, usage: 0.5 } });
const params = {
    model: "demo",
    brief: "Build",
    context: "here",
    maxTokens: 1800,
};
const limits = grayLimits({});
const price = requestHold(
    limits,
    params.brief,
    params.context,
    params.maxTokens
);
const usage = {
    userId: "owner",
    experienceId: "test",
    model: "demo",
    ok: true,
    costUsd: null,
    promptTokens: 1000,
    completionTokens: 100,
};
const entries = () =>
    Array.from(mockDocs)
        .filter(([path]) => path.startsWith("aiUsage/"))
        .map(([, value]) => value);

beforeEach(() => {
    process.env = {
        ...baseEnv,
        WORLD_SCRIPTS_AI_ALLOWLIST: "owner,other",
        WORLD_SCRIPTS_AI_DAILY_LIMIT: "5",
        WORLD_BUILDER_PROVIDER: "gray",
        WORLD_BUILDER_MODEL: "demo",
        GRAY_API_KEY: "demo-gray-key",
        OPENROUTER_API_KEY: "",
    };
    mockDocs.clear();
    global.fetch = fetcher.mockReset().mockImplementation(async () => key());
});
afterEach(() => {
    process.env = baseEnv;
    global.fetch = original;
    jest.useRealTimers();
});

test("Gray needs an explicit provider, key, and model. The existing script editor keeps its provider", async () => {
    expect((await checkAiAccess("owner")).allowed).toBe(false);
    expect((await checkBuilderAccess("owner")).allowed).toBe(false);
    mockDocs.set(balances("owner").path, {
        balanceMicros: 20000,
        heldMicros: 0,
    });
    expect(await checkBuilderAccess("owner")).toEqual({
        allowed: true,
        earlyAccess: true,
        budget: { remainingUsd: 0.1, limitUsd: 0.1 },
        credits: { balanceMicros: 20000, heldMicros: 0 },
    });
    expect(await checkBuilderAccess("denied")).toMatchObject({
        allowed: false,
        earlyAccess: false,
    });
    expect(await checkBuilderAccess("denied")).not.toHaveProperty("budget");
    process.env.OPENROUTER_API_KEY = "other-key";
    process.env.WORLD_BUILDER_PROVIDER = "grya";
    expect((await checkBuilderAccess("owner")).allowed).toBe(false);
    process.env.WORLD_BUILDER_PROVIDER = "gray";
    delete process.env.WORLD_BUILDER_MODEL;
    expect((await checkBuilderAccess("owner")).allowed).toBe(false);
    process.env.WORLD_BUILDER_MODEL = "demo";
    delete process.env.GRAY_API_KEY;
    expect((await checkBuilderAccess("owner")).allowed).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
});

test("stop sales before checkout if Gray cannot cover an edit, without requiring prior purchases", async () => {
    await expect(checkPurchaseAccess("denied")).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    for (const data of [
        null,
        { balance: 1.01 },
        { balance: 20, usage: 2, limit: 2 },
    ]) {
        fetcher.mockResolvedValueOnce(response({ data }));
        await expect(checkPurchaseAccess("owner")).rejects.toThrow(
            /temporarily unavailable/
        );
    }
    await expect(checkPurchaseAccess("owner")).resolves.toBeUndefined();
    expect(mockDocs.size).toBe(0);
});

test("rejects invalid prices, missing balances, an exhausted key or a deposit below the reserve", async () => {
    expect(grayLimits({ GRAY_DAILY_USD: "bad" })).toBeNull();
    expect(grayLimits({ GRAY_MAX_INPUT_PER_MILLION_USD: "-1" })).toBeNull();
    expect(
        availableMicros({ balance: "5.12", limit: "2", usage: "1.75" }, 1e6)
    ).toBe(250000);
    expect(availableMicros({ balance: -1 }, 0)).toBe(0);
    for (const data of [
        null,
        { balance: true },
        { balance: 2, limit: 1 },
        { balance: 1.00001 },
        { balance: 4, limit: 1, usage: 1 },
    ]) {
        fetcher.mockResolvedValueOnce(response({ data }));
        expect(
            (await reserveGray("owner", "test", params, limits)).allowed
        ).toBe(false);
    }
    fetcher.mockRejectedValueOnce(
        new Error("private connectivity information")
    );
    expect(await reserveGray("owner", "test", params, limits)).toMatchObject({
        allowed: false,
        reason: expect.not.stringContaining("private"),
    });
    expect(mockDocs.size).toBe(0);
    expect(
        fetcher.mock.calls.every(
            ([url]) => url === "https://api.gray.ai/v1/key"
        )
    ).toBe(true);
});

test("the rate cap and request hold use the same units, including for non-ASCII prompts", async () => {
    expect(requestHold(limits, "", "", 1800)).toBe(4112);
    expect(requestHold(limits, "", "🌙", 1800)).toBe(4114);
    const blocked = await reserveGray("owner", "test", params, {
        ...limits,
        request: price - 1,
    });
    expect(blocked.allowed).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockResolvedValueOnce(
        response({
            choices: [{ message: { content: "{}" } }],
            usage: { cost: "0.00041" },
        })
    );
    const result = await askForJson({
        ...params,
        gray: limits,
        title: "Test",
        timeoutMs: 2000,
    });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://api.gray.ai/v1/chat/completions");
    expect(init.redirect).toBe("error");
    expect(init.headers.Authorization).toBe("Bearer demo-gray-key");
    expect(JSON.parse(init.headers["x-gray-routing"])).toEqual({
        mode: "flex",
        price_overflow: "capped",
        trusted_hosts: true,
        max_price: {
            input_microusd_per_million: 500000,
            output_microusd_per_million: 2000000,
        },
    });
    expect(JSON.parse(init.body)).toMatchObject({
        model: "demo",
        max_tokens: 1800,
        response_format: { type: "json_object" },
    });
    expect(JSON.parse(init.body)).not.toHaveProperty("usage");
    expect(result.usage.costUsd).toBe(0.00041);
});

test.each(["personal", "shared", "balance", "requests"])(
    "concurrent workers share the %s limit",
    async (cap) => {
        const budget = { ...limits };
        if (cap === "personal" || cap === "shared") budget[cap] = price;
        if (cap === "requests") process.env.WORLD_SCRIPTS_AI_DAILY_LIMIT = "1";
        if (cap === "balance")
            fetcher.mockResolvedValue(response({ data: { balance: 1.006 } }));
        const other = cap === "shared" || cap === "balance" ? "other" : "owner";
        const calls = await Promise.all(
            ["owner", other].map((who) =>
                reserveGray(who, "test", params, budget)
            )
        );
        expect(calls.filter((c) => c.allowed)).toHaveLength(1);
        expect(entries()).toHaveLength(1);
        expect(entries()[0]).toMatchObject({
            holdMicros: price,
            status: "pending",
        });
    }
);

test.each([
    ["reported", 0.001, 1000, 1000],
    ["rate-cap", null, 1000, 700],
    ["full-hold", null, 0, price],
])(
    "settles once using %s on the original UTC day",
    async (basis, costUsd, promptTokens, micros) => {
        jest.useFakeTimers();
        jest.setSystemTime(Date.parse("2026-01-01T23:59:59Z"));
        const reserved = await reserveGray("owner", "test", params, limits);
        if (!reserved.allowed) throw new Error("expected hold");
        jest.setSystemTime(Date.parse("2026-01-02T00:00:01Z"));
        const row = {
            ...usage,
            costUsd: Number(costUsd) || null,
            promptTokens: Number(promptTokens),
        };
        await settleGray(reserved.hold, row);
        await settleGray(reserved.hold, row);
        expect(entries()[0]).toMatchObject({
            status: "settled",
            budgetMicros: micros,
            basis,
        });
        expect(
            (await dailyUsage("owner", "20260101").get()).data()
        ).toMatchObject({ requests: 1, grayMicros: micros });
        expect((await dailyUsage("owner").get()).exists).toBe(false);
    }
);

test.each([402, 429, 500])(
    "a Gray %s stops without fallback, private amounts or a free retry",
    async (status) => {
        process.env.OPENROUTER_API_KEY = "must-not-use";
        await saveProject("owner", {
            id: "test",
            base: 0,
            plan: starter(),
            note: "new",
        });
        mockDocs.set(balances("owner").path, {
            balanceMicros: 20000,
            heldMicros: 0,
        });
        const queued = await enqueue("owner", "test", 1, "Add something");
        fetcher
            .mockResolvedValueOnce(key())
            .mockResolvedValueOnce(
                response({ error: { message: "private amount" } }, status)
            );
        await runJob({ owner: "owner", id: "test", jobId: queued.job.id });
        const project = await getProject("owner", "test");
        expect(project.job.status).toBe("failed");
        expect(project.job.reason).not.toContain("private");
        expect(fetcher).toHaveBeenCalledTimes(2);
        expect(entries()[0]).toMatchObject({ ok: false, basis: "full-hold" });
        expect(JSON.stringify(entries())).not.toContain("demo-gray-key");
    }
);

test("an outstanding hold still protects the prepaid balance across a midnight reset", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(Date.parse("2026-01-01T23:59:59Z"));
    fetcher.mockResolvedValue(response({ data: { balance: "1.006" } }));
    expect((await reserveGray("owner", "test", params, limits)).allowed).toBe(
        true
    );
    jest.setSystemTime(Date.parse("2026-01-02T00:00:01Z"));
    expect((await reserveGray("other", "test", params, limits)).allowed).toBe(
        false
    );
    expect(entries()).toHaveLength(1);
});

test("a timeout after dispatch keeps a full hold and cannot retry on a second provider", async () => {
    await saveProject("owner", {
        id: "test",
        base: 0,
        plan: starter(),
        note: "new",
    });
    mockDocs.set(balances("owner").path, {
        balanceMicros: 20000,
        heldMicros: 0,
    });
    const queued = await enqueue("owner", "test", 1, "Add something");
    fetcher
        .mockResolvedValueOnce(key())
        .mockRejectedValueOnce(new Error("timeout"));
    await runJob({ owner: "owner", id: "test", jobId: queued.job.id });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [entry] = entries();
    expect(entry).toMatchObject({
        status: "settled",
        ok: false,
        basis: "full-hold",
        budgetMicros: entry.holdMicros,
    });
    expect((await dailyUsage("owner").get()).data().grayMicros).toBe(
        entry.holdMicros
    );
});

test("a Gray build requires funding and bills the catalog estimate without charging the operator's risk ceiling", async () => {
    await saveProject("owner", {
        id: "test",
        base: 0,
        plan: starter(),
        note: "new",
    });
    await expect(enqueue("owner", "test", 1, "Unfunded")).rejects.toThrow(
        /credits/
    );
    expect(fetcher).not.toHaveBeenCalled();
    const wallet = balances("owner");
    mockDocs.set(wallet.path, { balanceMicros: 20000, heldMicros: 0 });
    const queued = await enqueue("owner", "test", 1, "Add something");
    fetcher
        .mockResolvedValueOnce(key())
        .mockResolvedValueOnce(
            response({
                model: "demo",
                choices: [
                    {
                        message: {
                            content: '{"edits":[{"op":"set","time":"night"}]}',
                        },
                    },
                ],
                usage: { prompt_tokens: 2000, completion_tokens: 500 },
            })
        )
        .mockResolvedValueOnce(
            response({
                data: [
                    {
                        id: "demo",
                        pricing_per_million: { prompt: 0.1, completion: "0.4" },
                    },
                ],
            })
        );
    await runJob({ owner: "owner", id: "test", jobId: queued.job.id });
    expect(mockDocs.get(wallet.path)).toEqual({
        balanceMicros: 19600,
        heldMicros: 0,
    });
    expect(
        mockDocs.get("worldBuilderCreditUsage/" + queued.job.id)
    ).toMatchObject({ charged: 400, invoice: { basis: "catalog" } });
    expect(entries()[0].budgetMicros).toBe(2000);
});
