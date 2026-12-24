/** @jest-environment node */
import { randomUUID } from "crypto";
import { serveSocial, socialRequest, type HostContext } from "./service";
import { verifyRoomProof, type RoomProof } from "./roomProof";
import { verifyTestTip } from "./tempoPeer";
import { tipKey } from "./tipKey";
import { parkProducts } from "./catalog";

jest.mock("./roomProof", () => ({ verifyRoomProof: jest.fn() }));
jest.mock("./tempoPeer", () => ({ verifyTestTip: jest.fn() }));

const now = 1_800_000_000_000;
const alice = "alice-private",
    bob = "bob-private",
    artist = "creator-private";
const game = "luna-luna-1987",
    release = "a".repeat(16),
    roomGame = game + "--dev-commerce-" + release;
const frame = { game, release, branch: true };
const host: HostContext = {
    account: alice,
    creator: artist,
    now,
    game,
    roomGame,
    release,
    products: parkProducts,
};
const first = "first".repeat(8),
    second = "second".repeat(8);
const visit: RoomProof = {
    id: "1".repeat(32),
    kind: "pair",
    game: roomGame,
    account: alice,
    recipient: bob,
    room: "park-1",
    session: "visit-1",
    target: "visit-2",
    issuedAt: now,
    expiresAt: now + 10000,
};
const drink = { action: "buy", product: "lemonade", cents: 2 };
const send = { action: "send", cents: 5 };
const sender = "0x" + "a".repeat(40),
    recipient = "0x" + "b".repeat(40);
const transaction = "0x" + "c".repeat(64);
const tempo = { action: "tempo", cents: 5 };
const auto = () => ({
    stage: "automatic",
    product: "lemonade",
    cents: 2,
    id: randomUUID(),
});
const proof = verifyRoomProof as jest.MockedFunction<typeof verifyRoomProof>;

beforeEach(() => {
    jest.resetAllMocks();
    proof.mockImplementation((value) =>
        value === first
            ? { ...visit }
            : value === second
            ? { ...visit, id: "2".repeat(32) }
            : null
    );
});

function sandbox() {
    const db = new Map<string, Record<string, unknown>>();
    const name = jest.fn(async (_: string) => "guest_42");
    async function call(
        data: Record<string, unknown>,
        options: Partial<HostContext> = {}
    ) {
        const tx = new Map<string, Record<string, unknown>>();
        const response = await serveSocial(
            {
                async get(k) {
                    if (tx.size) throw Error("read after write");
                    return db.get(k);
                },
                set(k, v) {
                    tx.set(k, JSON.parse(JSON.stringify(v)));
                },
                name,
            },
            { ...host, ...options },
            socialRequest.parse({ ...frame, ...data })
        );
        for (const [key, value] of tx) db.set(key, value);
        return response;
    }
    async function quote(
        input: Record<string, unknown>,
        options: Partial<HostContext> = {},
        token?: string
    ) {
        const result = await call(
            { stage: "quote", input, ...(token && { proof: token }) },
            options
        );
        if (
            !(
                "ticket" in result &&
                typeof result.ticket === "string" &&
                "expires" in result &&
                typeof result.expires === "number"
            )
        )
            throw Error("missing or incomplete ticket");
        return { ticket: result.ticket, expires: result.expires };
    }
    async function settle(
        input: Record<string, unknown>,
        options: Partial<HostContext> = {}
    ) {
        const { ticket } = await quote(input, options);
        const result = await call({ stage: "confirm", ticket }, options);
        if (!("state" in result)) throw Error("missing state");
        return result.state;
    }
    async function read(options: Partial<HostContext> = {}) {
        const result = await call({ stage: "state" }, options);
        if (!("state" in result)) throw Error("missing state");
        return result.state;
    }
    const enroll = () =>
        settle({ action: "receiving", enabled: true }, { account: bob });
    const wallet = (account: string, address: string, at = now) =>
        db.set(tipKey(account), { address, at });
    return { call, name, quote, settle, read, enroll, wallet };
}

test("the wire protocol rejects payment authority, identity and automatic P2P fields supplied by an iframe", () => {
    for (const op of [
        { stage: "state", account: bob },
        { stage: "state", creator: bob },
        { stage: "state", branch: "true" },
        { stage: "quote", input: { ...drink, confirmed: true } },
        { stage: "quote", input: { ...drink, automatic: true } },
        { stage: "quote", input: { ...send, recipient: bob } },
        { stage: "quote", input: { ...send, limit: 20 } },
        { stage: "quote", input: { action: "claim", cents: 9 } },
        { stage: "quote", input: { action: "fund", cents: 9 } },
        { stage: "quote", input: { ...tempo, sender } },
        { stage: "quote", input: { ...send, cents: 0.5 } },
        { stage: "confirm", ticket: randomUUID(), cents: 5 },
        { stage: "confirm", ticket: "fake" },
        { ...auto(), peer: bob },
        { ...auto(), proof: first },
        { ...auto(), limit: 20 },
        { stage: "record", ticket: randomUUID(), hash: "bad" },
        { stage: "claim", proof: first, score: 5 },
    ])
        expect(socialRequest.safeParse({ ...frame, ...op }).success).toBe(
            false
        );
});

test("quotes are non-spending, latest-only, short-lived and bound to account, release and catalog", async () => {
    const { call, read, quote, settle } = sandbox();
    await settle({ action: "fund" });
    await expect(quote({ ...drink, cents: 1 })).rejects.toMatchObject({
        code: "changed",
    });
    await expect(quote({ ...drink, product: "missing" })).rejects.toMatchObject(
        { code: "unavailable" }
    );
    const old = await quote(drink);
    const { ticket, expires } = await quote(drink);
    const confirm = { stage: "confirm", ticket };
    expect(await read()).toMatchObject({
        balance: 100,
        remaining: 0,
        inventory: {},
    });
    await expect(
        call({ ...confirm, ticket: old.ticket })
    ).rejects.toMatchObject({ code: "expired" });
    await expect(call(confirm, { account: bob })).rejects.toMatchObject({
        code: "expired",
    });
    await expect(call(confirm, { now: expires })).rejects.toMatchObject({
        code: "expired",
    });
    await expect(call(confirm, { creator: bob })).rejects.toMatchObject({
        code: "expired",
    });
    await expect(call(confirm, { roomGame: game })).rejects.toMatchObject({
        code: "expired",
    });
    await expect(
        call(confirm, {
            products: {
                ...parkProducts,
                lemonade: { name: "Drink", cents: 3 },
            },
        })
    ).rejects.toMatchObject({ code: "expired" });
    await expect(
        call({ ...confirm, release: "b".repeat(16) })
    ).rejects.toMatchObject({ code: "unavailable" });
    expect(await call(confirm)).toMatchObject({
        state: {
            balance: 98,
            remaining: 0,
            inventory: { lemonade: 1 },
            replayed: false,
        },
    });
    expect(await call(confirm)).toMatchObject({
        state: { balance: 98, inventory: { lemonade: 1 }, replayed: true },
    });
    await expect(call(auto())).rejects.toMatchObject({ code: "limit" });
});

test("automatic checkout is available only for a matching approved cap and a single idempotent order", async () => {
    const { call, settle } = sandbox();
    await settle({ action: "fund" });
    await settle({ ...drink, limit: 10 });
    const order = auto();
    await expect(call({ ...order, cents: 1 })).rejects.toThrow();
    await expect(call(order, { creator: bob })).rejects.toMatchObject({
        code: "limit",
    });
    expect(await call(order)).toMatchObject({
        state: { remaining: 6, inventory: { lemonade: 2 }, replayed: false },
    });
    expect(await call(order)).toMatchObject({
        state: { remaining: 6, inventory: { lemonade: 2 }, replayed: true },
    });
    await settle({ action: "revoke" });
    await expect(call(auto())).rejects.toMatchObject({ code: "limit" });
});

test("both room visits, player, room and visible identity are rechecked after approval", async () => {
    const { call, name, quote, settle, read, enroll } = sandbox();
    await settle({ action: "fund" });
    await enroll();
    await expect(quote(send)).rejects.toMatchObject({ code: "peer" });
    await expect(quote(drink, {}, first)).rejects.toMatchObject({
        code: "peer",
    });
    const label = await call({ stage: "peer", proof: first });
    expect(label).toEqual({
        peerLabel: expect.stringMatching(/^@guest_42 · [a-f0-9]{8}$/),
    });
    expect(proof).toHaveBeenCalledWith(first, alice, roomGame, "pair", now);
    const { ticket } = await quote(send, {}, first);
    const request = { stage: "confirm", proof: second, ticket };
    await expect(call({ ...request, proof: first })).rejects.toMatchObject({
        code: "peer",
    });
    await expect(call({ ...request, proof: undefined })).rejects.toMatchObject({
        code: "peer",
    });
    for (const changed of [
        { room: "other" },
        { target: "new-visit" },
        { session: "new-session" },
        { recipient: artist },
        { issuedAt: now - 1001 },
    ]) {
        proof.mockReturnValueOnce({ ...visit, id: "3".repeat(32), ...changed });
        await expect(call(request)).rejects.toMatchObject({ code: "peer" });
    }
    name.mockResolvedValueOnce("somebody_else");
    await expect(call(request)).rejects.toMatchObject({ code: "peer" });
    expect((await read()).balance).toBe(100);
    const approved = await call(request);
    expect(approved).toMatchObject({ state: { balance: 95 } });
    expect(JSON.stringify(approved)).not.toContain(bob);
    const next = await quote(send, {}, first);
    await expect(
        call({ ...request, ticket: next.ticket })
    ).rejects.toMatchObject({ code: "peer" });
    expect((await read({ account: bob })).balance).toBe(5);
});

test("verified room awards consume an existing sponsored pool and have a daily claim limit", async () => {
    const { call, read, settle } = sandbox();
    const rewards = { id: "targets-v1", cap: 20 };
    const ctx = { account: artist, rewards };
    await settle({ action: "fund" }, ctx);
    await settle({ action: "sponsor", cents: 20 }, ctx);
    const claim = { stage: "claim", proof: first };
    await expect(call(claim, { rewards })).rejects.toMatchObject({
        code: "unavailable",
    });
    proof.mockImplementation(() => ({
        ...visit,
        kind: "reward",
        activity: "targets-v1",
        score: 5,
        recipient: alice,
        target: visit.session,
    }));
    await expect(call(claim)).rejects.toMatchObject({ code: "unavailable" });
    expect(await call(claim, { rewards })).toMatchObject({
        state: { pool: 10, balance: 10 },
    });
    expect(proof).toHaveBeenCalledWith(first, alice, roomGame, "reward", now);
    await expect(call(claim, { rewards })).rejects.toMatchObject({
        code: "claimed",
    });
    expect((await read({ rewards })).balance).toBe(10);
});

test("Tempo dispatch requires enabled testnet, matching verified wallets, opt-in and a unique proof", async () => {
    const { quote, call, wallet, enroll, read, settle } = sandbox();
    const ctx = { tempo: true };
    await expect(quote(tempo, {}, first)).rejects.toMatchObject({
        code: "unavailable",
    });
    await expect(quote(tempo, ctx, first)).rejects.toMatchObject({
        code: "peer",
    });
    await enroll();
    await expect(quote(tempo, ctx, first)).rejects.toMatchObject({
        code: "wallet",
    });
    wallet(alice, sender);
    for (const [address, at] of [
        [recipient, now - 86400000],
        [recipient, now + 1],
        ["0x" + "0".repeat(40), now],
    ] as const) {
        wallet(bob, address, at);
        await expect(quote(tempo, ctx, first)).rejects.toMatchObject({
            code: "wallet",
        });
    }
    wallet(bob, recipient);
    const { ticket } = await quote(tempo, ctx, first);
    const request = { stage: "confirm", ticket, proof: second };
    await settle({ action: "receiving", enabled: false }, { account: bob });
    await expect(quote(tempo, ctx, first)).rejects.toMatchObject({
        code: "peer",
    });
    await expect(call(request, ctx)).rejects.toMatchObject({ code: "peer" });
    await enroll();
    wallet(bob, "0x" + "d".repeat(40));
    await expect(call(request, ctx)).rejects.toMatchObject({ code: "wallet" });
    wallet(bob, recipient);
    expect(await call(request, ctx)).toEqual({
        transfer: { sender, recipient, id: ticket, cents: 5 },
    });
    await expect(call(request, ctx)).rejects.toMatchObject({
        code: "duplicate",
    });
    const record = { stage: "record", ticket, hash: transaction };
    const verify = verifyTestTip as jest.Mock;
    verify.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(call(record, ctx)).rejects.toMatchObject({
        code: "unavailable",
    });
    expect(await call(record, ctx)).toEqual({ recorded: true });
    expect(verify).toHaveBeenCalledWith(
        transaction,
        sender,
        recipient,
        5,
        ticket
    );
    await expect(call(record, ctx)).rejects.toMatchObject({
        code: "duplicate",
    });
    expect(verify).toHaveBeenCalledTimes(2);
    expect((await read({ account: bob })).balance).toBe(0);
});

test("rate limits are per account and a new window resets them", async () => {
    const { read } = sandbox();
    for (let i = 0; i < 60; i++) await read();
    await expect(read()).rejects.toMatchObject({ code: "limited" });
    expect((await read({ account: bob })).balance).toBe(0);
    expect((await read({ now: now + 60_000 })).balance).toBe(0);
});

test("Tempo reservations fail closed on wrong sender, same wallet, daily limit and account freeze", async () => {
    const { call, wallet, enroll, settle, quote } = sandbox();
    const ctx = { tempo: true };
    wallet(alice, sender);
    wallet(bob, sender);
    await enroll();
    await expect(quote(tempo, ctx, first)).rejects.toMatchObject({
        code: "peer",
    });
    wallet(bob, recipient);
    const { ticket } = await quote(tempo, ctx, first);
    wallet(alice, "0x" + "f".repeat(40));
    const confirm = { stage: "confirm", ticket, proof: second };
    await expect(call(confirm, ctx)).rejects.toMatchObject({ code: "wallet" });
    wallet(alice, sender);
    await settle({ action: "daily", cents: 4 });
    const next = await quote(tempo, ctx, first);
    await expect(
        call({ ...confirm, ticket: next.ticket }, ctx)
    ).rejects.toMatchObject({ code: "daily" });
    await settle({ action: "freeze", enabled: true }, { account: bob });
    await expect(
        call({ ...confirm, ticket: next.ticket }, ctx)
    ).rejects.toMatchObject({ code: "peer" });
    expect(verifyTestTip).not.toHaveBeenCalled();
});
