/** @jest-environment node */
import api from "@api/worldBuilder/index";
import { checkAiAccess } from "@utils/worldScripts/server";
import { memoryDocs } from "@features/games/publish/memoryFirestore.jest";
import { CHAIN, OUSD, splitCredits } from "@features/world-builder/credits";
import { abandonOrder, confirmOrder, createOrder } from "./checkout";
import { checkoutTerms } from "./checkoutConfig";
import { balances, readBalance } from "./creditLedger";
import { tempoBlock, verifyTempo } from "./tempo";

jest.mock("@utils/worldScripts/server", () => ({ checkAiAccess: jest.fn() }));
jest.mock("./tempo", () => ({ tempoBlock: jest.fn(), verifyTempo: jest.fn() }));
jest.mock("@utils/firebaseAdmin", () => {
    // Conflicting writes in Firestore are retried from a fresh snapshot.
    // Serialize our transactions and retain the fixture's atomic commits.
    const { db } =
        require("@features/games/publish/memoryFirestore.jest").memoryFirebaseAdmin();
    const run = db.runTransaction;
    let queue: Promise<unknown> = Promise.resolve();
    db.runTransaction = (callback: unknown) => {
        const next = queue.then(() => run(callback));
        queue = next.catch(() => null);
        return next;
    };
    return { db };
});

const env = process.env;
const origin = "https://builder.example";
const owner = "creator";
const payer = "0x" + "12".repeat(20);
const merchant = "0x" + "34".repeat(20);
const hash = "0x" + "af".repeat(32);
const paid = { status: "paid" as const, hash, block: 501 };
const balance = async (user = owner) =>
    readBalance((await balances(user).get()).data());
const buy = (user = owner) => createOrder(user, payer, 500, origin);
const payments = () =>
    Array.from(memoryDocs.entries()).filter(([path]) =>
        path.startsWith("worldBuilderCreditPayments/")
    );

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-03-01T14:00:00Z"));
    process.env = {
        ...env,
        WORLD_BUILDER_PROVIDER: "openrouter",
        WORLD_BUILDER_TEMPO_ENABLED: "1",
        WORLD_BUILDER_TEMPO_ORIGIN: origin,
        WORLD_BUILDER_TEMPO_RECIPIENT: merchant,
    };
    memoryDocs.clear();
    jest.resetAllMocks();
    jest.mocked(checkAiAccess).mockResolvedValue({
        allowed: true,
        earlyAccess: true,
    });
    jest.mocked(tempoBlock).mockResolvedValue(500);
    jest.mocked(verifyTempo).mockResolvedValue(paid);
});
afterEach(() => {
    jest.useRealTimers();
    process.env = env;
});

test("no implicit game merchant, wrong origins or token recipients can receive purchases", async () => {
    delete process.env.WORLD_BUILDER_TEMPO_RECIPIENT;
    expect(checkoutTerms()).toBeUndefined();
    await expect(buy()).rejects.toThrow(/unavailable/);
    for (const bad of [OUSD, "0x" + "00".repeat(20), "0x1234"]) {
        process.env.WORLD_BUILDER_TEMPO_RECIPIENT = bad;
        expect(checkoutTerms()).toBeUndefined();
    }
    process.env.WORLD_BUILDER_TEMPO_RECIPIENT = merchant;
    await expect(
        createOrder(owner, payer, 500, "https://other.example")
    ).rejects.toThrow(/unavailable/);
    for (const bad of [
        "http://builder.example",
        origin + "/",
        origin + "/path",
        "https://name@builder.example",
    ]) {
        process.env.WORLD_BUILDER_TEMPO_ORIGIN = bad;
        expect(checkoutTerms()).toBeUndefined();
    }
    expect(tempoBlock).not.toHaveBeenCalled();
});

test("only listed integer packs and distinct valid payer wallets can open orders", async () => {
    for (const cents of [
        0,
        -100,
        1,
        99,
        100.5,
        NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER,
    ])
        await expect(createOrder(owner, payer, cents, origin)).rejects.toThrow(
            /pack/
        );
    for (const sender of [merchant, OUSD, "0x", "0x" + "00".repeat(20)])
        await expect(createOrder(owner, sender, 500, origin)).rejects.toThrow(
            /wallet/
        );
    expect(tempoBlock).not.toHaveBeenCalled();
    expect(memoryDocs.size).toBe(0);
});

test.each([
    [100, 50000, 950000],
    [500, 250000, 4750000],
    [1000, 500000, 9500000],
    [2500, 1250000, 23750000],
])(
    "pins the wallet, amount, memo and included 5%% fee on a %i cent order",
    async (cents, feeMicros, creditMicros) => {
        expect(splitCredits(cents)).toEqual({ feeMicros, creditMicros });
        const order = await createOrder(owner, payer, cents, origin);
        expect(order).toMatchObject({
            cents,
            feeMicros,
            creditMicros,
            origin,
            payer,
            recipient: merchant,
            startBlock: 500,
            memo: expect.stringMatching(/^0x[0-9a-f]{64}$/),
        });
        expect(await balance()).toMatchObject({
            pending: order,
            balanceMicros: 0,
            heldMicros: 0,
        });
        expect(payments()).toHaveLength(0);
        expect(await confirmOrder(owner, order.id, hash)).toEqual({
            status: "paid",
            balanceMicros: creditMicros,
        });
        expect(verifyTempo).toHaveBeenCalledWith(order, hash);
        expect(payments()).toEqual([
            [
                "worldBuilderCreditPayments/" + hash,
                expect.objectContaining({
                    owner,
                    orderId: order.id,
                    chain: CHAIN,
                    token: OUSD,
                    payer,
                    recipient: merchant,
                    hash,
                    block: 501,
                    grossMicros: cents * 10000,
                    feeMicros,
                    creditMicros,
                }),
            ],
        ]);
    }
);

test("a verified older purchase keeps its original fee after a price change", async () => {
    const order = await buy();
    const row = memoryDocs.get("worldBuilderCreditOrders/" + order.id);
    row.order = { ...order, creditMicros: 4_900_000, feeMicros: 100_000 };
    expect(await confirmOrder(owner, order.id, hash)).toMatchObject({
        status: "paid",
        balanceMicros: 4_900_000,
    });
    expect(payments()[0][1].feeMicros).toBe(100_000);
});

test("an unavailable network cannot issue an order or mint credits", async () => {
    jest.mocked(tempoBlock).mockResolvedValueOnce(0);
    await expect(buy()).rejects.toThrow(/network/);
    expect(memoryDocs.size).toBe(0);
});

test("the payer and account come from the original order, with no trust in the submitted hash", async () => {
    const order = await buy();
    await expect(confirmOrder("other", order.id, hash)).rejects.toThrow(
        /unavailable/
    );
    await expect(abandonOrder("other", order.id)).rejects.toThrow(
        /unavailable/
    );
    expect(verifyTempo).not.toHaveBeenCalled();
    jest.mocked(verifyTempo).mockResolvedValueOnce({ status: "failed" });
    expect(await confirmOrder(owner, order.id, hash)).toEqual({
        status: "failed",
        balanceMicros: 0,
    });
    expect(verifyTempo).toHaveBeenCalledWith(order, hash);
    expect((await balance()).pending).toEqual(order);
    expect(payments()).toHaveLength(0);
});

test("a pending transaction survives reload, and the same purchased order settles once under contention", async () => {
    const order = await buy();
    jest.mocked(verifyTempo).mockResolvedValueOnce({ status: "pending" });
    const upper = "0x" + hash.slice(2).toUpperCase();
    expect(await confirmOrder(owner, order.id, upper)).toEqual({
        status: "pending",
        balanceMicros: 0,
    });
    expect((await balance()).pending).toMatchObject({ ...order, hash });
    const responses = await Promise.all(
        [upper, hash, hash].map((tx) => confirmOrder(owner, order.id, tx))
    );
    for (const result of responses)
        expect(result).toEqual({ status: "paid", balanceMicros: 4750000 });
    jest.mocked(verifyTempo).mockClear();
    expect(await confirmOrder(owner, order.id, hash)).toEqual(responses[0]);
    expect(verifyTempo).not.toHaveBeenCalled();
    expect(payments()).toHaveLength(1);
    expect((await balance()).pending).toBeUndefined();
    expect((await balance()).balanceMicros).toBe(4750000);
});

test("the same receipt can never fund a second order or a different creator", async () => {
    const [first, second] = await Promise.all([buy(), buy("other")]);
    expect(first.memo).not.toEqual(second.memo);
    await confirmOrder(owner, first.id, hash);
    // Even if verification returned success for another memo, the hash
    // has already been consumed by the first creator.
    await expect(confirmOrder("other", second.id, hash)).rejects.toThrow(
        /already/
    );
    expect((await balance("other")).balanceMicros).toBe(0);
    expect((await balance("other")).pending).toEqual(second);
    expect(payments()).toHaveLength(1);
});

test("abandoning a popup allows recovery without replacing the next order, even after sales stop", async () => {
    const first = await buy();
    await expect(buy()).rejects.toThrow(/existing/);
    await abandonOrder(owner, first.id);
    expect((await balance()).recoverable).toEqual([first]);
    await expect(buy()).rejects.toThrow(/Wait/);
    jest.advanceTimersByTime(5001);
    const second = await buy();
    expect(second.memo).not.toBe(first.memo);
    process.env.WORLD_BUILDER_TEMPO_ENABLED = "0";
    process.env.WORLD_BUILDER_TEMPO_RECIPIENT = "0x" + "67".repeat(20);
    await expect(buy("other")).rejects.toThrow(/unavailable/);
    expect(await confirmOrder(owner, first.id)).toEqual({
        status: "paid",
        balanceMicros: 4750000,
    });
    expect(verifyTempo).toHaveBeenCalledWith(first, undefined);
    expect(await balance()).toMatchObject({
        balanceMicros: 4750000,
        pending: second,
        recoverable: [],
    });
    const nextHash = "0x" + "fe".repeat(32);
    jest.mocked(verifyTempo).mockResolvedValueOnce({ ...paid, hash: nextHash });
    expect(await confirmOrder(owner, second.id, nextHash)).toEqual({
        status: "paid",
        balanceMicros: 9500000,
    });
    expect(verifyTempo).toHaveBeenCalledWith(second, nextHash);
    expect(payments()).toHaveLength(2);
});

const ctx = (userId: string, host = new URL(origin).host) => ({
    userId,
    req: { headers: { origin, host } },
});

test("all credit methods require a signed-in account, including recovery", async () => {
    expect(api.auth).toBe(true);
    expect(api.cors).toBe(false);
    const { id } = await buy();
    jest.mocked(checkAiAccess).mockClear();
    for (const guest of ["anon", ""]) {
        const actor = ctx(guest);
        await expect(
            api.access.call(actor, { expectedAccount: owner })
        ).rejects.toThrow(/Sign in/);
        await expect(
            api.order.call(actor, { expectedAccount: owner, payer, cents: 500 })
        ).rejects.toThrow(/Sign in/);
        await expect(api.confirm.call(actor, { id, hash })).rejects.toThrow(
            /Sign in/
        );
        await expect(api.abandon.call(actor, { id })).rejects.toThrow(
            /Sign in/
        );
    }
    expect(verifyTempo).not.toHaveBeenCalled();
    expect(checkAiAccess).not.toHaveBeenCalled();
});

test("a session switch cannot show, fund or spend the other account's balance", async () => {
    const actor = ctx("other");
    const expectedAccount = owner;
    await expect(api.access.call(actor, { expectedAccount })).rejects.toThrow(
        /account changed/
    );
    await expect(
        api.order.call(actor, { expectedAccount, payer, cents: 100 })
    ).rejects.toThrow(/account changed/);
    await expect(
        api.enqueue.call(actor, {
            expectedAccount,
            id: "world",
            base: 1,
            request: "Add a park",
        })
    ).rejects.toThrow(/account changed/);
    expect(tempoBlock).not.toHaveBeenCalled();
    expect(memoryDocs.size).toBe(0);
});

test("only an eligible creator on the configured host can open a purchase", async () => {
    const actor = ctx(owner);
    const access = await api.access.call(actor, { expectedAccount: owner });
    expect(access.allowed).toBe(false);
    expect(access.credits).toMatchObject({
        balanceMicros: 0,
        checkout: { origin, recipient: merchant },
    });
    await expect(
        api.order.call(ctx(owner, "other.example"), {
            expectedAccount: owner,
            payer,
            cents: 100,
        })
    ).rejects.toThrow(/site/);
    jest.mocked(checkAiAccess).mockResolvedValue({
        allowed: false,
        earlyAccess: false,
        reason: "Closed",
    });
    await expect(
        api.order.call(actor, { expectedAccount: owner, payer, cents: 100 })
    ).rejects.toThrow(/Closed/);
    expect(tempoBlock).not.toHaveBeenCalled();
    expect(
        (await api.access.call(actor, { expectedAccount: owner })).credits
    ).not.toHaveProperty("checkout");
});

test("only the purchaser can see the pending order and claim it after access is revoked", async () => {
    const { id } = await api.order.call(ctx(owner), {
        expectedAccount: owner,
        payer,
        cents: 100,
    });
    jest.mocked(checkAiAccess).mockResolvedValue({
        allowed: false,
        earlyAccess: false,
        reason: "Closed",
    });
    expect(
        (await api.access.call(ctx("other"), { expectedAccount: "other" }))
            .credits
    ).not.toHaveProperty("pending");
    expect(
        (await api.access.call(ctx(owner), { expectedAccount: owner })).credits
            .pending.id
    ).toBe(id);
    await expect(api.confirm.call(ctx("other"), { id, hash })).rejects.toThrow(
        /unavailable/
    );
    expect(await api.confirm.call(ctx(owner), { id, hash })).toEqual({
        status: "paid",
        balanceMicros: 950000,
    });
    expect((await balance("other")).balanceMicros).toBe(0);
});

test("strict RPC inputs reject attempts to set merchant, credit, fee or account data", async () => {
    const { id } = await buy();
    const methods = [
        [
            "order",
            { expectedAccount: owner, payer, cents: 500, recipient: payer },
        ],
        [
            "order",
            { expectedAccount: owner, payer, cents: 500, creditMicros: 1e12 },
        ],
        ["order", { expectedAccount: owner, payer, cents: 500, feeMicros: 0 }],
        ["confirm", { id, hash, owner: "other" }],
        ["confirm", { id, hash: "bad" }],
        ["abandon", { id, owner: "other" }],
    ];
    for (const [method, input] of methods) {
        const response = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn(),
        };
        await (api as any)(
            { method: "POST", body: { method, params: [input] } },
            response
        );
        expect(response.status).toHaveBeenCalledWith(400);
    }
    expect(verifyTempo).not.toHaveBeenCalled();
    expect(payments()).toHaveLength(0);
});
