/** @jest-environment node */
import {
    transact,
    GRANT_MS,
    MAX_DAILY,
    TEST_CREDITS,
    type LedgerContext,
    type LedgerInput,
} from "./ledger";

const alice = "Alice",
    bob = "Bob",
    artist = "TheCreator";
const now = 86_400_000;
const products = {
    lemonade: { cents: 2, giftable: true },
    pin: { cents: 10, persistent: true, giftable: true },
    print: { cents: 3, collectible: true },
    parade: { cents: 5, goalCents: 10 },
};
const setup: LedgerContext = {
    account: alice,
    game: "park",
    release: "one",
    creator: artist,
    products,
    now,
};
const fund = { action: "fund" } as const;
const enable = { action: "receiving", enabled: true } as const;
const drink = { action: "buy", product: "lemonade" } as const;
const allowed = { ...drink, limit: 10 };
const automatic = { ...drink, automatic: true };
const consume = { action: "consume", product: "lemonade" } as const;

// Preserve old object references to catch mutations of reads. Model the
// Firestore constraint that no reads may follow even the first staged write.
function book() {
    const db = new Map<string, Record<string, unknown>>();
    let id = 0;
    async function run(
        input: LedgerInput,
        overrides: Partial<LedgerContext> = {}
    ) {
        const tx = new Map<string, Record<string, unknown>>();
        const receipt = await transact(
            {
                get: async (key) => {
                    if (tx.size || !/^[a-z]+_[a-f0-9]{64}$/.test(key))
                        throw Error("bad read");
                    return db.get(key);
                },
                set(key, value) {
                    if (tx.has(key) || !/^[a-z]+_[a-f0-9]{64}$/.test(key))
                        throw Error("bad write");
                    const stored = JSON.parse(JSON.stringify(value));
                    expect(stored).toStrictEqual(value);
                    tx.set(key, stored);
                },
            },
            { ...setup, confirmed: true, ...overrides },
            { id: String(++id), ...input }
        );
        if (input.action === "state" || receipt.replayed)
            expect(tx.size).toBe(0);
        for (const [key, value] of tx) db.set(key, value);
        return receipt;
    }
    const state = (account = alice, options: Partial<LedgerContext> = {}) =>
        run({ action: "state" }, { account, confirmed: false, ...options });
    return { run, state, db };
}

test("one faucet allocation per account and one delivery per order, even after consumption", async () => {
    const { db, state, run } = book();
    expect(await state()).toMatchObject({
        balance: 0,
        inventory: {},
        remaining: 0,
        funded: false,
        receiving: false,
        spent: 0,
    });
    expect(db.size).toBe(0);
    await expect(run(fund, { confirmed: false })).rejects.toMatchObject({
        code: "unconfirmed",
    });
    expect((await run(fund)).balance).toBe(TEST_CREDITS);
    await expect(run(fund, { game: "elsewhere" })).rejects.toMatchObject({
        code: "funded",
    });
    await expect(run(drink, { confirmed: false })).rejects.toMatchObject({
        code: "unconfirmed",
    });
    const input = { ...drink, id: "order-one" };
    const first = await run(input);
    expect(first).toMatchObject({
        balance: 98,
        spent: 2,
        remaining: 0,
        replayed: false,
        inventory: { lemonade: 1 },
    });
    expect(await state(artist)).toMatchObject({
        balance: 2,
        history: [{ direction: "in", cents: 2 }],
    });
    expect((await state(alice, { game: "other" })).inventory).toEqual({});
    expect((await state(alice, { release: "two" })).inventory).toEqual({
        lemonade: 1,
    });
    expect((await run(consume)).inventory).toEqual({});
    const previous = await state();
    const replay = await run(input, { now: now + 100 });
    expect(replay).toMatchObject({
        ...previous,
        receipt: first.receipt,
        replayed: true,
    });
    await expect(run({ ...input, product: "pin" })).rejects.toMatchObject({
        code: "duplicate",
    });
    await expect(run(consume)).rejects.toMatchObject({ code: "unavailable" });
    expect(await state()).toEqual(previous);
    expect((await state(artist)).balance).toBe(2);
});

test("automatic purchases require a finite, explicit, current release and catalog bound grant", async () => {
    const { run, state } = book();
    await run(fund);
    await expect(run(allowed, { confirmed: false })).rejects.toMatchObject({
        code: "unconfirmed",
    });
    await expect(run(automatic)).rejects.toMatchObject({ code: "limit" });
    for (const limit of [2, 0, -1, 101, 1.5, NaN, Infinity])
        await expect(run({ ...drink, limit })).rejects.toThrow();
    const first = await run(allowed);
    expect(first).toMatchObject({
        expiresAt: now + GRANT_MS,
        remaining: 8,
        balance: 98,
    });
    await expect(run(allowed)).rejects.toMatchObject({ code: "limit" });
    for (const diff of [
        { account: bob },
        { game: "other" },
        { release: "two" },
        { creator: bob },
        { splits: [{ account: bob, bps: 200 }] },
        {
            products: {
                ...products,
                pin: { ...products.pin, giftable: false },
            },
        },
        { now: now + GRANT_MS },
    ]) {
        await expect(
            run(automatic, { ...diff, confirmed: false })
        ).rejects.toMatchObject({ code: "limit" });
    }
    await expect(run({ ...automatic, product: "print" })).rejects.toMatchObject(
        { code: "limit" }
    );
    await expect(run({ ...automatic, limit: 100 })).rejects.toMatchObject({
        code: "invalid",
    });
    expect((await state()).remaining).toBe(8);
    const reordered = Object.fromEntries(Object.entries(products).reverse());
    for (const remaining of [6, 4, 2, 0]) {
        const paid = await run(automatic, {
            products: reordered,
            confirmed: false,
        });
        expect(paid.remaining).toBe(remaining);
    }
    await expect(run(automatic)).rejects.toMatchObject({ code: "limit" });
    expect(await state()).toMatchObject({
        balance: 90,
        inventory: { lemonade: 5 },
        remaining: 0,
        expiresAt: 0,
    });
});

test("per-game and global revocations survive a freeze and unfreeze", async () => {
    const { run, state } = book();
    await run(fund);
    await run(allowed);
    await run(allowed, { game: "arena" });
    await run({ action: "revoke" });
    expect((await state()).remaining).toBe(0);
    expect((await state(alice, { game: "arena" })).remaining).toBe(8);
    await run({ action: "revokeAll" });
    await expect(run(automatic, { game: "arena" })).rejects.toMatchObject({
        code: "limit",
    });
    await run(allowed);
    await run({ action: "freeze", enabled: true });
    await expect(run(automatic)).rejects.toMatchObject({ code: "frozen" });
    await expect(run(drink)).rejects.toMatchObject({ code: "frozen" });
    await run({ action: "freeze", enabled: false });
    await expect(run(automatic)).rejects.toMatchObject({ code: "limit" });
    await expect(run(drink, { frozen: true })).rejects.toMatchObject({
        code: "frozen",
    });
    await run({ action: "revokeAll" }, { frozen: true });
});

test("daily cap is global, can be lowered immediately and rolls over only at UTC midnight", async () => {
    const { run, state } = book();
    await run(fund);
    await run({ action: "daily", cents: 4 });
    await expect(run(allowed)).rejects.toMatchObject({ code: "limit" });
    await run(drink);
    await run(drink, { game: "arena" });
    await expect(run(drink, { now: 2 * now - 1 })).rejects.toMatchObject({
        code: "daily",
    });
    expect((await state()).balance).toBe(96);
    expect(await run(drink, { now: 2 * now })).toMatchObject({
        spent: 2,
        daily: 4,
    });
    await expect(run(drink, { now: now })).rejects.toMatchObject({
        code: "stale",
    });
    await run({ action: "daily", cents: 0 }, { now: 2 * now });
    await expect(run(drink, { now: 2 * now })).rejects.toMatchObject({
        code: "daily",
    });
    await expect(
        run({ action: "daily", cents: MAX_DAILY + 1 })
    ).rejects.toMatchObject({ code: "invalid" });
});

test("EVM account casing cannot issue another faucet, change receipt keys or evade self-transfer rules", async () => {
    const { run, state } = book();
    const lower = "0x" + "a1".repeat(20),
        mixed = "0x" + "A1".repeat(20);
    const one = { account: lower, creator: "0x" + "b".repeat(40) },
        two = { account: mixed, creator: "0x" + "B".repeat(40) };
    await run(fund, one);
    await expect(run(fund, two)).rejects.toMatchObject({ code: "funded" });
    const order = { ...allowed, id: "order1" };
    const first = await run(order, one);
    expect(await run(order, two)).toMatchObject({
        receipt: first.receipt,
        replayed: true,
    });
    expect((await run(automatic, two)).remaining).toBe(6);
    await expect(
        run({ action: "send", cents: 1 }, { ...two, peer: lower })
    ).rejects.toMatchObject({ code: "peer" });
    await run(fund);
    expect((await state("alice")).funded).toBe(false);
});

test.each(["send", "tip"] as const)(
    "%s must be explicitly confirmed for a verified opted-in peer with a fresh proof",
    async (action) => {
        const { run, state } = book();
        const transfer = { action, cents: 5, id: "transfer" };
        const peer = { peer: bob, peerProof: "pair" };
        await run(fund);
        await run(allowed);
        await expect(run(transfer)).rejects.toMatchObject({ code: "peer" });
        await expect(run(transfer, peer)).rejects.toMatchObject({
            code: "peer",
        });
        await run(enable, { account: bob });
        await expect(
            run(transfer, { ...peer, confirmed: false })
        ).rejects.toMatchObject({ code: "unconfirmed" });
        await expect(
            run({ ...transfer, automatic: true }, peer)
        ).rejects.toMatchObject({ code: "invalid" });
        expect(await run(transfer, peer)).toMatchObject({
            remaining: 8,
            balance: 93,
            spent: 7,
        });
        expect((await run(transfer, peer)).replayed).toBe(true);
        await expect(
            run({ ...transfer, id: "new" }, peer)
        ).rejects.toMatchObject({ code: "peer" });
        await expect(run(transfer, { peer: "stranger" })).rejects.toMatchObject(
            { code: "duplicate" }
        );
        const recipient = await state(bob);
        expect(recipient).toMatchObject({ balance: 5 });
        expect(recipient.history[0]).toMatchObject({
            direction: "in",
            cents: 5,
            action,
        });
        expect(JSON.stringify(recipient)).not.toContain(alice);
        expect(JSON.stringify((await state()).history)).not.toContain(bob);
        await run({ action: "receiving", enabled: false }, { account: bob });
        await expect(
            run({ ...transfer, id: "last" }, { peer: bob })
        ).rejects.toMatchObject({ code: "peer" });
        await run(enable, { account: bob });
        await run({ action: "freeze", enabled: true }, { account: bob });
        await expect(
            run({ ...transfer, id: "later" }, { peer: bob })
        ).rejects.toMatchObject({ code: "peer" });
    }
);

test("gifting a new item and transferring an owned item are distinct one-off operations", async () => {
    const { run, state } = book();
    await run(fund);
    await run(allowed);
    const peer = { peer: bob };
    const gift = { action: "gift", product: "lemonade" } as const;
    const give = { action: "give", product: "lemonade" } as const;
    await expect(run(gift, peer)).rejects.toMatchObject({ code: "peer" });
    await run(enable, { account: bob });
    for (const op of [give, gift]) {
        await expect(
            run(op, { ...peer, confirmed: false })
        ).rejects.toMatchObject({ code: "unconfirmed" });
        await expect(
            run({ ...op, automatic: true }, peer)
        ).rejects.toMatchObject({ code: "invalid" });
    }
    await run(gift, peer);
    expect(await state()).toMatchObject({
        inventory: { lemonade: 1 },
        balance: 96,
        remaining: 8,
    });
    await run(give, peer);
    await expect(run(give, peer)).rejects.toMatchObject({
        code: "unavailable",
    });
    expect(await state(bob)).toMatchObject({
        inventory: { lemonade: 2 },
        balance: 0,
    });
    expect((await state()).inventory).toEqual({});
    expect((await state(artist)).balance).toBe(4);
    await run({ ...drink, product: "pin" });
    await run({ ...give, product: "pin" }, peer);
    await expect(run({ ...gift, product: "pin" }, peer)).rejects.toMatchObject({
        code: "owned",
    });
    await expect(
        run({ ...consume, product: "pin" }, { account: bob })
    ).rejects.toMatchObject({ code: "unavailable" });
    expect((await state(bob)).inventory).toEqual({ lemonade: 2, pin: 1 });
    expect(await state()).toMatchObject({ balance: 86, remaining: 8 });
    expect((await state(artist)).balance).toBe(14);
});

test("collectibles are one-per-account, one-off purchases, never consumed or silently bought", async () => {
    const { run, state } = book();
    await run(fund);
    const ticket = { action: "collect", product: "print", cents: 3 } as const;
    await expect(
        run({ ...ticket, product: "lemonade", cents: 2 })
    ).rejects.toMatchObject({ code: "unavailable" });
    await expect(run(ticket, { confirmed: false })).rejects.toMatchObject({
        code: "unconfirmed",
    });
    await expect(run({ ...allowed, product: "print" })).rejects.toMatchObject({
        code: "limit",
    });
    await run(ticket);
    await expect(run(ticket)).rejects.toMatchObject({ code: "owned" });
    await expect(run({ ...drink, product: "print" })).rejects.toMatchObject({
        code: "owned",
    });
    await expect(run({ ...consume, product: "print" })).rejects.toMatchObject({
        code: "unavailable",
    });
    expect(await state()).toMatchObject({
        balance: 97,
        inventory: { print: 1 },
    });
});

test("creator payouts conserve credits across fractional splits and bound receipt history", async () => {
    const { run, state } = book();
    const splits = [{ account: bob, bps: 200 }];
    await run(fund);
    for (let i = 0; i < 50; i++) await run(drink, { splits });
    const player = await state();
    expect(player.balance).toBe(0);
    expect(player.inventory).toEqual({ lemonade: 50 });
    expect(player.history).toHaveLength(20);
    expect((await state(bob)).balance).toBe(2);
    expect((await state(artist)).balance).toBe(98);
    await expect(run(drink, { splits })).rejects.toMatchObject({
        code: "funds",
    });
    expect(await state()).toEqual(player);
});

test("overlapping accounts never clobber either side of a debit or credit", async () => {
    const { run, state } = book();
    await run(fund);
    await run(enable, { account: bob });
    await run(
        { action: "gift", product: "pin" },
        { creator: alice, peer: bob, splits: [{ account: bob, bps: 3000 }] }
    );
    expect(await state()).toMatchObject({ balance: 97, spent: 10 });
    expect(await state(bob)).toMatchObject({
        balance: 3,
        inventory: { pin: 1 },
    });
    await expect(
        run(drink, {
            splits: [
                { account: artist, bps: 8000 },
                { account: bob, bps: 3000 },
            ],
        })
    ).rejects.toMatchObject({ code: "invalid" });
});

test("shared goals stop at the exact target and never create inventory", async () => {
    const { run, state } = book();
    const contribution = { action: "contribute", product: "parade" } as const;
    await run(fund);
    await run(fund, { account: bob });
    await expect(run({ ...drink, product: "parade" })).rejects.toMatchObject({
        code: "unavailable",
    });
    await expect(run({ ...contribution, cents: 1 })).rejects.toMatchObject({
        code: "price",
    });
    await run(contribution);
    expect((await state(bob)).goal).toBe(5);
    expect(await run(contribution, { account: bob })).toMatchObject({
        goal: 10,
        balance: 95,
        inventory: {},
    });
    await expect(run(contribution)).rejects.toMatchObject({ code: "goal" });
    expect(await state()).toMatchObject({ goal: 10, balance: 95 });
    expect((await state(artist)).balance).toBe(10);
    expect((await state(alice, { game: "elsewhere" })).goal).toBe(0);
});

test("only a funded, capped creator prize pool can pay a verified award once", async () => {
    const { run, state } = book();
    const rewards = { id: "season", cap: 15 };
    const sponsor = { action: "sponsor", cents: 15 } as const;
    const creator = { account: artist, rewards };
    const claim = { action: "claim", id: "claim1" } as const;
    const winner = {
        rewards,
        award: { id: "winner1", cents: 10 },
        confirmed: false,
    };
    await run(fund, creator);
    await expect(run(sponsor, { rewards })).rejects.toMatchObject({
        code: "pool",
    });
    await expect(run(claim, winner)).rejects.toMatchObject({ code: "pool" });
    expect(await run(sponsor, creator)).toMatchObject({
        balance: 85,
        pool: 15,
    });
    await expect(run(claim, { rewards })).rejects.toMatchObject({
        code: "claimed",
    });
    await expect(run({ ...claim, cents: 10 }, winner)).rejects.toMatchObject({
        code: "invalid",
    });
    expect(await run(claim, winner)).toMatchObject({ balance: 10, pool: 5 });
    expect((await run(claim, winner)).replayed).toBe(true);
    await expect(
        run({ ...claim, id: "claim2" }, { ...winner, account: bob })
    ).rejects.toMatchObject({ code: "claimed" });
    await expect(run({ ...sponsor, cents: 1 }, creator)).rejects.toMatchObject({
        code: "pool",
    });
    await expect(
        run(
            { ...claim, id: "claim3" },
            { rewards, award: { id: "winner2", cents: 10 } }
        )
    ).rejects.toMatchObject({ code: "pool" });
    expect(await state(artist, { rewards })).toMatchObject({
        balance: 85,
        pool: 5,
    });
    expect((await state(bob)).balance).toBe(0);
});

test("malformed transactions and unsafe arithmetic leave all documents unchanged", async () => {
    const { run, state, db } = book();
    await run(fund);
    await run(enable, { account: bob });
    for (const cents of [null, NaN, Infinity, -1, 0, 0.5, 101, 1e17, "1"]) {
        await expect(
            run({ action: "send", cents: cents as number }, { peer: bob })
        ).rejects.toThrow();
    }
    for (const invalid of [
        { ...drink, recipient: "bad" },
        { ...drink, confirmed: true },
        { ...drink, cents: 1 },
        { ...drink, id: "" },
        { ...drink, product: "constructor" },
        { action: "constructor" },
        { action: "fund", cents: 100 },
        { action: "send", peer: bob, cents: 5 },
        { action: "revokeAll", automatic: true },
        { action: "buy", product: "__proto__" },
    ])
        await expect(run(invalid as LedgerInput)).rejects.toThrow();
    const result = await state();
    expect(result.balance).toBe(100);
    const receiver = [...db.entries()].find(
        ([key, row]) => key.startsWith("account_") && row.receiving
    );
    db.set(receiver[0], { ...receiver[1], balance: Number.MAX_SAFE_INTEGER });
    await expect(
        run({ action: "send", cents: 1 }, { peer: bob })
    ).rejects.toMatchObject({ code: "corrupt" });
    expect(await state()).toEqual(result);
});
