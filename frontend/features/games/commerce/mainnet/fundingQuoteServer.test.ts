/** @jest-environment node */
import { setImmediate } from "timers/promises";
import { EventEmitter } from "events";
import { parse } from "cookie";
import { gameLoginCookie } from "@utils/auth/gameLogin";
import { signSession } from "@utils/auth/session";
import handler from "../../../../pages/api/commerce/funding-quotes";
import { fundingAsset, solanaId } from "./fundingAssets";
import { readFundingQuotes } from "./fundingQuoteServer";
import { CHAIN, ORIGIN, OUSD, RECIPIENT } from "./terms";

const env = process.env,
    originalFetch = globalThis.fetch;
const http = jest.fn();
const source = "0x" + "1".repeat(40),
    owner = "0x" + "2".repeat(40);
const solana = "8qbHbw2BbbTHBW1sbeqakYXVKRQM8Ne7pLK7m6CVfeR";
const base = { id: 8453, kind: "stable" as const, source };
const body = { owner, amount: "5", routes: [base] };
const headers = {
    origin: ORIGIN,
    host: new URL(ORIGIN).host,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "x-oc-funding": "1",
};
let minute = Date.UTC(2026, 11, 1);

beforeEach(() => {
    jest.useFakeTimers().setSystemTime((minute += 60000));
    process.env = {
        ...env,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_TARGET_ENV: "preview",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        VERCEL_GIT_PULL_REQUEST_ID: "",
        PRIVY_GAME_SIGNING_ORIGIN: ORIGIN,
        PRIVY_GAME_SESSION_KEY: "test-game-".repeat(4),
        PRIVY_GAME_WALLET: "tempo-mainnet",
        PRIVY_TEMPO_APP_SECRET: "test-only",
        PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
        SECRET_JWT_KEY: "test-account-".repeat(4),
        SESSION_JWT_KEY: "",
        SESSION_JWT_ROTATE_AT: "",
        GAMES_PREVIEW: "1",
        LUNA_SHARED_BUILD: "1",
        GAME_TEMPO_MAINNET: "",
        RELAY_API_KEY: " quote-key ",
    };
    globalThis.fetch = http.mockReset();
});
afterEach(() => {
    process.env = env;
    globalThis.fetch = originalFetch;
    jest.useRealTimers();
});

async function call(patch = {}) {
    const id = "test-player";
    const token = signSession(id);
    const proof = gameLoginCookie(headers, id, token, {
        type: "web2",
        owner: id,
    });
    const cookies = {
        _CCA: id,
        [id]: token,
        ...parse(proof?.split(";")[0] || ""),
    };
    const res = Object.assign(new EventEmitter(), {
        status: jest.fn().mockReturnThis(),
        setHeader: jest.fn(),
        end: jest.fn(),
        json: jest.fn(),
    });
    await handler(
        { method: "POST", query: {}, cookies, headers, body, ...patch } as any,
        res as any
    );
    expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    return {
        code: res.status.mock.calls[0][0],
        data: res.json.mock.calls[0]?.[0],
    };
}
const json = (value: unknown) => ({ ok: true, json: async () => value });
const currency = (id: number, kind: "native" | "stable") => {
    const asset = fundingAsset(id, kind);
    return { chainId: id, address: asset.token, decimals: asset.decimals };
};
const details = () => ({
    sender: source,
    recipient: owner,
    currencyIn: {
        currency: currency(base.id, "stable"),
        amount: "5000000",
        amountUsd: "4.998775",
    },
    currencyOut: {
        currency: { chainId: CHAIN, address: OUSD.toLowerCase(), decimals: 6 },
        amount: "4975833",
    },
});
const gas = {
    currency: currency(base.id, "native"),
    amount: "389360084668",
    amountUsd: "0.000609",
};
const expected = () => ({
    ...base,
    input: "5000000",
    output: "4975833",
    inputUsd: "4998775",
    gas: gas.amount,
    gasUsd: "609",
    expires: Math.floor(Date.now() / 1000) + 25,
});
const api = "https://api.relay.link";
const quoteRequest = {
    user: source,
    recipient: owner,
    originChainId: base.id,
    originCurrency: fundingAsset(base.id, "stable").token,
    destinationChainId: CHAIN,
    destinationCurrency: OUSD.toLowerCase(),
    amount: "5000000",
    tradeType: "EXACT_INPUT",
};
test("requires a signed-in checkout host and both cookies", async () => {
    for (const change of [
        { origin: "null" },
        { host: "unrelated" },
        { "sec-fetch-site": "cross-site" },
        { "x-oc-funding": "0" },
        { "content-type": "text/plain" },
        { authorization: "Bearer test" },
    ])
        expect((await call({ headers: { ...headers, ...change } })).code).toBe(
            404
        );
    expect((await call({ method: "GET" })).code).toBe(404);
    expect((await call({ query: { token: "invalid" } })).code).toBe(404);
    expect((await call({ cookies: {} })).code).toBe(403);
    expect(
        (
            await call({
                cookies: { _CCA: "player", player: signSession("player") },
            })
        ).code
    ).toBe(403);
    process.env.VERCEL_GIT_COMMIT_REF = "another-branch";
    expect((await call()).code).toBe(404);
    expect(http).not.toHaveBeenCalled();
});

test("only fixed routes, a legal dollar amount and valid accounts reach the provider", async () => {
    for (const patch of [
        { amount: "15.01" },
        { amount: "0.0001" },
        { amount: 5 },
        { amount: "1e2" },
        { owner: RECIPIENT },
        { owner: source },
        { owner: OUSD },
        { token: "override" },
        { routes: [] },
        { routes: [base, base] },
        { routes: [{ ...base, source: owner }] },
        { routes: [{ ...base, id: CHAIN }] },
        { routes: [{ ...base, kind: "unknown" }] },
        { routes: [{ ...base, id: solanaId }] },
        { routes: [{ ...base, source: solana }] },
        { routes: [{ ...base, token: "untrusted" }] },
        { routes: [{ ...base, txs: [] }] },
    ])
        expect((await call({ body: { ...body, ...patch } })).code).toBe(400);
    expect(http).not.toHaveBeenCalled();
});

test("keyed calls request only indicative exact input and strip opaque provider fields", async () => {
    http.mockResolvedValue(
        json({
            steps: [],
            details: details(),
            originGas: gas,
            requestId: "private",
            fees: { execution: { usd: "0.024" } },
        })
    );
    expect(await call()).toEqual({ code: 200, data: { quotes: [expected()] } });
    const [url, options] = http.mock.calls[0];
    expect(url).toBe(api + "/quote/v3");
    expect(options).toMatchObject({
        method: "POST",
        redirect: "error",
        cache: "no-store",
        headers: { "x-api-key": "quote-key" },
    });
    expect(JSON.parse(options.body)).toEqual({
        ...quoteRequest,
        indicativeQuote: true,
    });
    http.mockResolvedValueOnce(json({ details: details(), steps: [] }));
    expect((await call()).data.quotes).toEqual([
        { ...expected(), gas: "0", gasUsd: "0" },
    ]);
});

test("provider refusal never retries without credentials or leaks the error", async () => {
    http.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: "credential" }),
    });
    expect(await call()).toEqual({ code: 200, data: { quotes: [] } });
    expect(http).toHaveBeenCalledTimes(1);
});

test("only keyless deployments before sunset use the read-only legacy price response", async () => {
    delete process.env.RELAY_API_KEY;
    http.mockResolvedValue(json({ details: details(), fees: { gas } }));
    expect((await call()).data.quotes).toEqual([expected()]);
    const [url, options] = http.mock.calls[0];
    expect(url).toBe(api + "/price");
    expect(options.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(options.body)).toEqual(quoteRequest);
    http.mockResolvedValueOnce(json({ details: details() }));
    expect((await call()).data.quotes).toEqual([]);
    jest.setSystemTime(Date.UTC(2027, 1, 23));
    expect((await call()).data.quotes).toEqual([]);
    expect(http).toHaveBeenCalledTimes(2);
});

test("prices SOL in lamports and ETH in wei, flooring inputs and rounding gas up", async () => {
    const assets = [
        { ...base, kind: "native" as const },
        { ...base, id: 1, kind: "native" as const },
        { id: solanaId, kind: "native" as const, source: solana },
    ];
    http.mockImplementation(async (url, options) => {
        if (options.method === "GET") {
            const request = new URL(url);
            const id = Number(request.searchParams.get("chainId"));
            expect(request.origin + request.pathname).toBe(
                api + "/currencies/token/price/v2"
            );
            expect(request.searchParams.get("address")).toBe(
                fundingAsset(id, "native").token
            );
            return json({ price: id === solanaId ? "60" : "2000.00" });
        }
        const { user, amount, originChainId: id } = JSON.parse(options.body);
        return json({
            details: {
                ...details(),
                sender: user,
                currencyIn: {
                    currency: currency(id, "native"),
                    amount,
                    amountUsd: "4.999999",
                },
            },
            originGas: {
                currency: currency(id, "native"),
                amount: "1",
                amountUsd: "0.000000001",
            },
        });
    });
    const result = await call({ body: { ...body, routes: assets } });
    expect(result.data.quotes).toHaveLength(3);
    expect(result.data.quotes).toEqual(
        expect.arrayContaining(
            assets.map((a) => ({
                ...expected(),
                ...a,
                input: a.id === solanaId ? "83333333" : "2500000000000000",
                inputUsd: "4999999",
                gas: "1",
                gasUsd: "1",
            }))
        )
    );
    expect(http.mock.calls.filter(([, o]) => o.method === "GET")).toHaveLength(
        2
    );
    await call({ body: { ...body, routes: assets } });
    expect(http).toHaveBeenCalledTimes(8);
    jest.advanceTimersByTime(16000);
    await call({ body: { ...body, routes: assets } });
    expect(http).toHaveBeenCalledTimes(13);
});

test("refuses malformed, executable, substituted or mispriced responses", async () => {
    const { currencyIn, currencyOut } = details();
    for (const data of [
        { sender: owner },
        { recipient: source },
        { currencyIn: { ...currencyIn, amount: "4999999" } },
        { currencyIn: { ...currencyIn, amountUsd: "5.051" } },
        { currencyIn: { ...currencyIn, amountUsd: null } },
        {
            currencyIn: {
                ...currencyIn,
                currency: currency(base.id, "native"),
            },
        },
        { currencyOut: { ...currencyOut, amount: "0" } },
        { currencyOut: { ...currencyOut, amount: "123456789" } },
        { currencyOut: { ...currencyOut, amount: "1e6" } },
        ...[{ decimals: 18 }, { chainId: 1 }, { address: source }].map(
            (patch) => ({
                currencyOut: {
                    ...currencyOut,
                    currency: { ...currencyOut.currency, ...patch },
                },
            })
        ),
    ]) {
        http.mockResolvedValueOnce(
            json({ details: { ...details(), ...data } })
        );
        expect((await call()).data.quotes).toEqual([]);
    }
    for (const extra of [
        { steps: [{ data: "sign" }] },
        { originGas: { ...gas, amountUsd: null } },
        { originGas: { ...gas, currency: currency(1, "native") } },
        { originGas: { ...gas, amount: "-1" } },
    ]) {
        http.mockResolvedValueOnce(json({ details: details(), ...extra }));
        expect((await call()).data.quotes).toEqual([]);
    }
});

test("a slow provider cannot discard successful siblings or publish a late price", async () => {
    const controller = new AbortController();
    let finish;
    http.mockResolvedValueOnce(
        json({ details: details() })
    ).mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const pending = readFundingQuotes(
        { ...body, routes: [base, { ...base, id: 1 }] },
        controller.signal
    );
    await setImmediate();
    jest.advanceTimersByTime(5000);
    const quotes = await pending;
    expect(quotes).toHaveLength(1);
    expect(http.mock.calls[1][1].signal.aborted).toBe(true);
    finish(
        json({
            details: {
                ...details(),
                currencyIn: {
                    ...details().currencyIn,
                    currency: currency(1, "stable"),
                },
            },
        })
    );
    await setImmediate();
    expect(quotes).toHaveLength(1);
    controller.abort();
    expect(await readFundingQuotes(body, controller.signal)).toEqual([]);
    expect(http).toHaveBeenCalledTimes(2);
});

test("failed requests count against the signed-in user's rate limit", async () => {
    http.mockRejectedValue(Error("offline"));
    for (let i = 0; i < 20; i++) expect((await call()).code).toBe(200);
    expect((await call()).code).toBe(429);
    expect(http).toHaveBeenCalledTimes(20);
    jest.advanceTimersByTime(60000);
    expect((await call()).code).toBe(200);
});
