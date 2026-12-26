/** @jest-environment node */
import { visitAllowance } from "./visitAllowance";
import { MAX_CAP, PRICE, MAX_DRINK_FEE } from "./terms";

const item = {
    chain: 2,
    asset: "credit",
    payer: "visitor",
    merchant: "stand",
    product: "lemonade",
    units: 20n,
};

test.each([
    { chain: 1 },
    { asset: "different" },
    { payer: "someone else" },
    { merchant: "other shop" },
    { product: "snack" },
    { units: 19n },
    { units: 21n },
])("checks the approved scope on reservation and before use (%p)", (change) => {
    const terms = { ...item };
    const limit = visitAllowance(terms, 100n, 5n, 30);
    Object.assign(terms, change);
    expect(limit.reserve(terms, 10)).toBeUndefined();
    expect(limit.reserve(item, 30)).toBeUndefined();
    const hold = limit.reserve(item, 10);
    expect(hold.allows(item, 11)).toBe(true);
    expect(hold.allows(terms, 11)).toBe(false);
    expect(hold.allows(item, 30)).toBe(false);
});

test("a different network needs separate consent even for matching addresses", () => {
    const token = { ...item, chain: "eip155:4217" };
    const limit = visitAllowance(token, 100n, 0n, 30);
    const other = { ...token, chain: "eip155:8453" };
    const solana = { ...token, chain: "solana:mainnet", asset: "mint" };
    expect(limit.reserve(other, 1)).toBeUndefined();
    expect(limit.reserve(solana, 1)).toBeUndefined();
    const second = visitAllowance(solana, 50n, 0n, 30);
    expect(second.reserve(solana, 1).settle()).toBe(30n);
    expect(limit.reserve(token, 1).settle()).toBe(80n);
});

test("one reservation at a time, with a single refund of verified fee headroom", () => {
    const limit = visitAllowance(item, 100n, 5n, 30);
    const first = limit.reserve(item, 1);
    expect(limit.reserve(item, 2)).toBeUndefined();
    expect(first.settle(2n)).toBe(78n);
    expect(first.allows(item, 2)).toBe(false);
    const second = limit.reserve(item, 3);
    expect(first.settle(0n)).toBeUndefined();
    expect(limit.reserve(item, 4)).toBeUndefined();
    expect(second.settle()).toBe(53n);
    expect(limit.reserve(item, 5).settle(5n)).toBe(28n);
    expect(limit.reserve(item, 6).settle(1n)).toBe(7n);
    expect(limit.reserve(item, 7)).toBeUndefined();
});

test("a payment that never left gives everything back, once", () => {
    const limit = visitAllowance(item, 100n, 5n, 30);
    const first = limit.reserve(item, 1);
    expect(first.cancel()).toBe(true);
    expect(first.cancel()).toBe(false);
    expect(first.settle(0n)).toBeUndefined();
    expect(first.allows(item, 1)).toBe(false);
    const second = limit.reserve(item, 2);
    expect(second.settle(1n)).toBe(79n);
    expect(second.cancel()).toBe(false);
    expect(limit.reserve(item, 3).settle(0n)).toBe(59n);
});

test("reserves the maximum fee even when all earlier fees were zero", () => {
    const limit = visitAllowance(item, 100n, 5n, 30);
    for (let i = 0; i < 4; ++i) limit.reserve(item, i).settle(0n);
    expect(limit.reserve(item, 5)).toBeUndefined();
});

test("a lower cap cannot fund a third order without room for its full fee", () => {
    const limit = visitAllowance(item, 60n, 5n, 30);
    expect(limit.reserve(item, 1).settle(0n)).toBe(40n);
    expect(limit.reserve(item, 2).settle(0n)).toBe(20n);
    expect(limit.reserve(item, 3)).toBeUndefined();
});

test("the 15 OUSD budget never overcommits at the maximum fee", () => {
    const drink = { ...item, units: PRICE };
    const limit = visitAllowance(drink, MAX_CAP, MAX_DRINK_FEE, 30);
    // Exercise the integer accounting independently of visit timing.
    for (let left = MAX_CAP; left > 0n; left -= PRICE + MAX_DRINK_FEE) {
        const payment = limit.reserve(drink, 1);
        expect(payment.settle(MAX_DRINK_FEE)).toBe(
            left - PRICE - MAX_DRINK_FEE
        );
    }
    expect(limit.reserve(drink, 1)).toBeUndefined();
});

test("chain namespaces stay distinct even for identical asset and payer strings", () => {
    const scoped = { ...item, chain: "example:2" };
    const limit = visitAllowance(scoped, 100n, 5n, 30);
    expect(limit.reserve(item, 1)).toBeUndefined();
    expect(limit.reserve({ ...item, chain: "2" }, 1)).toBeUndefined();
    expect(limit.reserve(scoped, 1).allows(scoped, 2)).toBe(true);
});

test.each([-1n, 6n])(
    "an invalid fee (%s) cannot increase or reuse a budget",
    (fee) => {
        const limit = visitAllowance(item, 100n, 5n, 30);
        const hold = limit.reserve(item, 1);
        expect(hold.settle(fee)).toBeUndefined();
        expect(hold.settle(0n)).toBeUndefined();
        expect(limit.reserve(item, 2)).toBeUndefined();
    }
);
