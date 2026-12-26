/** @jest-environment node */
import { defaultAbiCoder } from "ethers/lib/utils";
import type { BirdQuote } from "../commerce/mainnet/embedded";
import type { PrivyFunding } from "./privySwap";
import { MAX_CAP, MAX_DRINK_FEE } from "../commerce/mainnet/terms";
import { UNTIL_REMOVED, visitFunds } from "../commerce/mainnet/visitFunds";
import { birdBudget, dollars, readRate } from "./budget";

const now = 1_800_000_000;
const owner = "0x" + "11".repeat(20);
const other = "0x" + "22".repeat(20);
const reference = "4eee2f02-3ae8-4a13-b87e-e4241cd221a9";
const freshId = "6eee2f02-3ae8-4a13-b87e-e4241cd221a8";
const rate = 2000n * 10n ** 8n;
const fee = 1_000_000_000_000_000n;
const gas = fee / 10n;
const total = fee + gas;
const sighting = Object.freeze({
    sanctuary: 1,
    bird: 2,
    block: 123,
    name: "Heron",
    place: "Lake",
    fee,
});
const bird = (changes: Partial<BirdQuote> = {}): BirdQuote =>
    Object.freeze({
        owner,
        sighting,
        gas,
        balance: total,
        expires: now + 45,
        ...changes,
    });
const topUp = (changes: Partial<PrivyFunding> = {}): PrivyFunding =>
    Object.freeze({
        provider: "privy" as const,
        owner,
        recipient: owner,
        destination: 1 as const,
        output: fee,
        estimated: changes.output ?? fee,
        reference,
        expires: now + 60,
        units: 2_100_000n,
        fee: MAX_DRINK_FEE,
        ...changes,
    });
const visit = (cap = MAX_CAP) => birdBudget(owner, cap, now + 900);

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(now * 1000);
});
afterEach(() => jest.useRealTimers());

test("integer microdollars always cover the entire wei amount", () => {
    expect(dollars(0n, rate)).toBe(0n);
    expect(dollars(1n, rate)).toBe(1n);
    expect(dollars(fee, rate)).toBe(2_000_000n);
    expect(dollars(fee + 1n, rate)).toBe(2_000_001n);
    expect(dollars(10n ** 18n, 123_456_789_012n)).toBe(1_234_567_891n);
    expect(() => dollars(-1n, rate)).toThrow();
    expect(() => dollars(fee, 0n)).toThrow();
    expect(() => dollars(fee, -rate)).toThrow();
});

test("a standalone visit requires a wallet, a valid cap at most $15 and at most fifteen minutes", () => {
    expect(visit().remaining()).toBe(15_000_000n);
    expect(() =>
        birdBudget("0x" + "00".repeat(20), MAX_CAP, now + 1)
    ).toThrow();
    for (const invalid of [0n, MAX_CAP + 5_000n, MAX_CAP - 1n])
        expect(() => visit(invalid)).toThrow();
    for (const invalid of [now, now - 1, now + 901, now + 1.5, NaN])
        expect(() => birdBudget(owner, MAX_CAP, invalid)).toThrow();
    expect(() => birdBudget(owner, MAX_CAP, UNTIL_REMOVED)).toThrow();
});

test("only a persistent shared budget can outlive a visit, and quotes still expire", () => {
    const shared = (expiry: number) =>
        visitFunds(owner, MAX_CAP, expiry, undefined, {
            checkpoint: { current: () => true, replace: jest.fn() },
            remaining: MAX_CAP,
            credit: 0n,
            paused: false,
            failed: jest.fn(),
        });
    const funds = shared(UNTIL_REMOVED);
    const budget = birdBudget(owner, MAX_CAP, UNTIL_REMOVED, funds);
    expect(() =>
        birdBudget(owner, MAX_CAP, now + 901, shared(now + 901))
    ).toThrow();
    expect(() => birdBudget(other, MAX_CAP, UNTIL_REMOVED, funds)).toThrow();
    const later = now + 3600;
    expect(budget.reserveObservation(bird(), rate, later)).toBeUndefined();
    expect(
        budget.reserveObservation(bird({ expires: later + 45 }), rate, later)
    ).toBeDefined();
});

test("holds are exclusive across chains and only a verified top-up produces prepaid wei", () => {
    const budget = visit(2_305_000n);
    const hold = budget.reserveTopUp(topUp(), now);
    expect(budget.remaining()).toBe(200_000n);
    expect(budget.credit()).toBe(0n);
    expect(budget.reserveObservation(bird(), rate, now)).toBeUndefined();
    expect(hold.settle(fee, 1_500n)).toBe(true);
    expect(budget.remaining()).toBe(203_500n);
    expect(budget.credit()).toBe(fee);
    expect(budget.cost(fee, rate)).toBe(0n);
    expect(budget.cost(total, rate)).toBe(200_000n);
    expect(budget.cost(total, 2n * rate)).toBe(400_000n);
    expect(budget.reserveObservation(bird(), 2n * rate, now)).toBeUndefined();
    expect(budget.credit()).toBe(fee);
    const mint = budget.reserveObservation(bird(), rate, now);
    expect(hold.settle(fee, 0n)).toBe(false);
    expect(budget.remaining()).toBe(3500n);
    expect(budget.credit()).toBe(0n);
    expect(mint.settle()).toBe(true);
    expect(mint.settle()).toBe(false);
    expect(budget.remaining()).toBe(3500n);
});

test("credit can fund multiple observations even when no further OUSD is authorized", () => {
    const budget = visit(4_505_000n);
    const quote = topUp({ output: 2n * total, units: 4_500_000n });
    expect(
        budget.reserveTopUp(quote, now).settle(quote.output, MAX_DRINK_FEE)
    ).toBe(true);
    expect(budget.remaining()).toBe(0n);
    for (const block of [124, 125]) {
        const q = bird({ sighting: Object.freeze({ ...sighting, block }) });
        expect(budget.reserveObservation(q, rate, now).settle()).toBe(true);
    }
    expect(budget.credit()).toBe(0n);
    expect(budget.reserveObservation(bird(), rate, now)).toBeUndefined();
});

test("a pending observation blocks new holds and a copied quote cannot replay after settlement", () => {
    const budget = visit();
    const first = budget.reserveObservation(bird(), rate, now);
    expect(budget.remaining()).toBe(MAX_CAP - 2_200_000n);
    expect(budget.reserveTopUp(topUp(), now)).toBeUndefined();
    expect(budget.reserveObservation(bird(), rate, now)).toBeUndefined();
    expect(first.settle()).toBe(true);
    expect(budget.reserveObservation(bird(), rate, now)).toBeUndefined();
    const second = budget.reserveTopUp(topUp(), now);
    const next = topUp({ reference: freshId });
    expect(first.settle()).toBe(false);
    expect(budget.reserveTopUp(next, now)).toBeUndefined();
    expect(second.settle(fee, 0n)).toBe(true);
    for (const quote of [
        topUp(),
        topUp({ units: 2_000_000n }),
        topUp({ reference: reference.toUpperCase() }),
    ])
        expect(budget.reserveTopUp(quote, now)).toBeUndefined();
    expect(budget.reserveTopUp(next, now).settle(fee, 0n)).toBe(true);
    expect(budget.reserveTopUp(topUp(), now)).toBeUndefined();
    expect(budget.credit()).toBe(2n * fee);
    expect(budget.remaining()).toBe(MAX_CAP - 2_200_000n - 2n * next.units);
});

test("a payment that never left gives back the dollars and the prepaid ETH, once", () => {
    const budget = visit(4_505_000n);
    const swap = budget.reserveTopUp(topUp(), now);
    expect(swap.cancel()).toBe(true);
    expect(swap.cancel()).toBe(false);
    expect(swap.settle(fee, 0n)).toBe(false);
    expect(budget.remaining()).toBe(4_505_000n);
    expect(budget.credit()).toBe(0n);
    // A quote is still used up: Privy may have seen its reference.
    expect(budget.reserveTopUp(topUp(), now)).toBeUndefined();
    const next = topUp({ reference: freshId });
    expect(budget.reserveTopUp(next, now).settle(fee, 0n)).toBe(true);
    const mint = budget.reserveObservation(bird(), rate, now);
    expect(budget.credit()).toBe(0n);
    expect(mint.cancel()).toBe(true);
    expect(mint.settle()).toBe(false);
    expect(budget.credit()).toBe(fee);
    expect(budget.remaining()).toBe(4_505_000n - next.units);
    // Nothing was observed, so the same sighting can be asked for again.
    const again = budget.reserveObservation(bird(), rate, now);
    expect(again.settle()).toBe(true);
    expect(again.cancel()).toBe(false);
    expect(budget.reserveObservation(bird(), rate, now)).toBeUndefined();
});

test("rejects quoted costs over the cap, including one extra wei or fee unit", () => {
    const budget = visit(2_200_000n);
    expect(
        budget.reserveTopUp(topUp({ units: 2_195_001n }), now)
    ).toBeUndefined();
    expect(
        budget.reserveObservation(
            bird({ gas: gas + 1n, balance: total + 1n }),
            rate,
            now
        )
    ).toBeUndefined();
    expect(budget.reserveObservation(bird(), rate, now).settle()).toBe(true);
    expect(budget.remaining()).toBe(0n);
});

test.each([
    { reserve: 0n, actual: 0n, charged: 0n },
    { reserve: 50_000n, actual: undefined, charged: 50_000n },
    { reserve: 20_000n, actual: 0n, charged: 0n },
    { reserve: 5_000n, actual: 12_345n, charged: 12_345n },
])(
    "reconciles reported gas and otherwise keeps the estimate %p",
    ({ reserve, actual, charged }) => {
        const budget = visit();
        const q = topUp({ fee: reserve });
        const hold = budget.reserveTopUp(q, now);
        expect(budget.remaining()).toBe(MAX_CAP - q.units - reserve);
        expect(hold.settle(q.output, actual)).toBe(true);
        expect(hold.settle(q.output, 0n)).toBe(false);
        expect(budget.remaining()).toBe(MAX_CAP - q.units - charged);
        expect(budget.credit()).toBe(q.output);
    }
);

test("an actual charge above remaining headroom leaves zero spendable dollars", () => {
    const budget = visit(2_110_000n);
    const hold = budget.reserveTopUp(topUp(), now);
    expect(budget.remaining()).toBe(5_000n);
    expect(hold.settle(total - 1n, 10_001n)).toBe(true);
    expect(budget.remaining()).toBe(0n);
    expect(budget.credit()).toBe(total - 1n);
    expect(budget.cost(total, rate)).toBe(1n);
    expect(budget.reserveObservation(bird(), rate, now)).toBeUndefined();
    expect(
        budget.reserveTopUp(topUp({ reference: freshId }), now)
    ).toBeUndefined();
});

test.each([fee - 1n, fee + 1n, total + 1n])(
    "credits only the actual ETH delivered (%s wei), including a short fill",
    (delivered) => {
        const budget = visit();
        const q = topUp({ estimated: fee + 2000n });
        expect(budget.reserveTopUp(q, now).settle(delivered)).toBe(true);
        expect(budget.credit()).toBe(delivered);
        const uncovered = delivered < total ? total - delivered : 0n;
        expect(budget.cost(total, rate)).toBe(dollars(uncovered, rate));
        expect(budget.reserveObservation(bird(), rate, now).settle()).toBe(
            true
        );
        expect(budget.remaining()).toBe(
            MAX_CAP - q.units - q.fee - dollars(uncovered, rate)
        );
        expect(budget.credit()).toBe(
            delivered > total ? delivered - total : 0n
        );
    }
);

test.each([
    { delivered: 0n },
    { delivered: -1n },
    { delivered: 10n ** 16n + 1n },
    { delivered: undefined },
    { delivered: fee, actual: -1n },
    { delivered: fee, actual: "1" as unknown as bigint },
])(
    "invalid delivery or gas %p locks the visit without creating credit",
    ({ delivered, actual }) => {
        const budget = visit();
        const held = budget.reserveTopUp(topUp(), now);
        expect(held.settle(delivered, actual)).toBe(false);
        expect(held.settle(fee, 0n)).toBe(false);
        expect(budget.credit()).toBe(0n);
        expect(budget.remaining()).toBe(MAX_CAP - 2_105_000n);
        expect(budget.reserveObservation(bird(), rate, now)).toBeUndefined();
    }
);

test("refuses the wrong owner, route, fee, IDs, mutable quotes and missing ETH", () => {
    const budget = visit();
    for (const q of [
        { ...topUp() },
        topUp({ owner: other, recipient: other }),
        topUp({ recipient: other }),
        topUp({ destination: 10 as 1 }),
        topUp({ provider: "other" as "privy" }),
        topUp({ units: 0n }),
        topUp({ units: -1n }),
        topUp({ fee: -1n }),
        topUp({ fee: 50_001n }),
        topUp({ output: 0n }),
        topUp({ output: 10n ** 16n + 1n }),
        topUp({ reference: "not-a-uuid" }),
        topUp({ reference: reference.replace("-4a13-", "-1a13-") }),
    ])
        expect(budget.reserveTopUp(q, now)).toBeUndefined();
    for (const q of [
        { ...bird() },
        bird({ owner: other }),
        bird({ gas: 0n }),
        bird({ balance: total - 1n }),
        bird({ sighting: { ...sighting } }),
        bird({ sighting: Object.freeze({ ...sighting, fee: 0n }) }),
    ])
        expect(budget.reserveObservation(q, rate, now)).toBeUndefined();
    expect(budget.reserveObservation(bird(), 0n, now)).toBeUndefined();
    expect(budget.remaining()).toBe(MAX_CAP);
});

test("visit and quote expiries each prevent use, including prepaid ETH", () => {
    const budget = birdBudget(owner, MAX_CAP, now + 90);
    for (const t of [now - 1, now + 60, NaN, now + 0.5]) {
        expect(budget.reserveTopUp(topUp(), t)).toBeUndefined();
        expect(budget.reserveObservation(bird(), rate, t)).toBeUndefined();
    }
    expect(
        budget.reserveTopUp(topUp({ output: total }), now).settle(total, 0n)
    ).toBe(true);
    expect(
        budget.reserveObservation(bird({ expires: now + 91 }), rate, now + 90)
    ).toBeUndefined();
    expect(budget.credit()).toBe(total);
});

describe("ETH/USD rate", () => {
    const original = global.fetch;
    const request = jest.fn();
    const read = () => readRate(new AbortController().signal);
    beforeEach(() => {
        global.fetch = request;
    });
    afterEach(() => {
        global.fetch = original;
        request.mockReset();
    });
    function respond({
        chain = "0x1",
        precision = 8,
        id = 2,
        answer = rate,
        stamp = now,
        answered = 2,
        data = "",
    } = {}) {
        const results = [
            chain,
            defaultAbiCoder.encode(["uint8"], [precision]),
            data ||
                defaultAbiCoder.encode(
                    ["uint80", "int256", "uint256", "uint256", "uint80"],
                    [id, answer, stamp, stamp, answered]
                ),
        ];
        request.mockResolvedValueOnce({
            ok: true,
            json: async () =>
                results
                    .map((result, id) => ({ jsonrpc: "2.0", id, result }))
                    .reverse(),
        });
    }
    test("only public chain and feed reads, verified by ID with no wallet or cookies", async () => {
        respond({ stamp: now - 3900 });
        await expect(read()).resolves.toBe(rate);
        expect(request).toHaveBeenCalledTimes(1);
        const [url, options] = request.mock.calls[0];
        expect(url).toBe("https://ethereum-rpc.publicnode.com");
        expect(options).toMatchObject({
            method: "POST",
            credentials: "omit",
            redirect: "error",
            referrerPolicy: "no-referrer",
            cache: "no-store",
        });
        const to = "0x5f4ec3df9cbd43714fe2740f5e3616155c5b8419";
        expect(JSON.parse(options.body)).toEqual([
            { jsonrpc: "2.0", id: 0, method: "eth_chainId", params: [] },
            {
                jsonrpc: "2.0",
                id: 1,
                method: "eth_call",
                params: [{ to, data: "0x313ce567" }, "latest"],
            },
            {
                jsonrpc: "2.0",
                id: 2,
                method: "eth_call",
                params: [{ to, data: "0xfeaf968c" }, "latest"],
            },
        ]);
    });
    test.each([
        { chain: "0xaa36a7" },
        { precision: 18 },
        { stamp: now - 3901 },
        { stamp: now + 1 },
        { stamp: 0 },
        { id: 0 },
        { answered: 1 },
        { answer: 0n },
        { answer: -rate },
        { data: "0x01" },
    ])("refuses an invalid or stale round %p", async (change) => {
        respond(change);
        await expect(read()).rejects.toThrow();
    });
    test("cancellation interrupts pending reads and a stalled RPC has a deadline", async () => {
        request.mockImplementation(() => new Promise(() => {}));
        const controller = new AbortController();
        const first = readRate(controller.signal);
        controller.abort();
        await expect(first).rejects.toMatchObject({ name: "AbortError" });
        await expect(readRate(controller.signal)).rejects.toThrow();
        expect(request).toHaveBeenCalledTimes(1);
        const second = read();
        jest.advanceTimersByTime(7500);
        await expect(second).rejects.toMatchObject({ name: "AbortError" });
        expect(request.mock.calls[1][1].signal.aborted).toBe(true);
    });
});
