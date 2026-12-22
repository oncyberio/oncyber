/** @jest-environment node */
// Exercise the actual profile/checkout controller through the service and
// transaction engine. Substitute only the room, persistence and wallet I/O.
import { randomUUID } from "crypto";
import { setImmediate as tick } from "timers/promises";
import { socialVisit, type View } from "./visit";
import { foreground, type Suggestion, type SocialRoom } from "./bridge";
import { callHost, type ResponseData } from "./client";
import { parkProducts } from "./catalog";
import { verifyRoomProof } from "./roomProof";
import { serveSocial, socialRequest } from "./service";
import { transact } from "./ledger";
import { tipKey } from "./tipKey";
import { openGameWallet } from "../moments/live";
import { readTestBalance, transferTestTip } from "./tempoPeer";

jest.mock("./client", () => ({
    ...jest.requireActual("./client"),
    callHost: jest.fn(),
}));
jest.mock("./bridge", () => ({ foreground: jest.fn() }));
jest.mock("./roomProof", () => ({ verifyRoomProof: jest.fn() }));
jest.mock("../moments/live", () => ({ openGameWallet: jest.fn() }));
jest.mock("./tempoPeer", () => ({
    readTestBalance: jest.fn(),
    transferTestTip: jest.fn(),
}));

const site = { game: "park", release: "1".repeat(16), branch: false };
const account = "Alice",
    friend = "Bob";
const host = {
    ...site,
    creator: "Publisher",
    products: parkProducts,
    account,
    roomGame: site.game,
    tempo: true,
};
const sender = "0x" + "a".repeat(40),
    recipient = "0x" + "b".repeat(40);
const prior = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const userActivation = { isActive: true };
let dispose: () => void;
beforeEach(() => {
    jest.resetAllMocks();
    (foreground as jest.Mock).mockReturnValue(true);
    userActivation.isActive = true;
    Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { userActivation },
    });
});
afterEach(() => {
    dispose?.();
    if (prior) Object.defineProperty(globalThis, "navigator", prior);
    else Reflect.deleteProperty(globalThis, "navigator");
});

async function fixture(funded = true) {
    let view: View;
    let target = "friend-visit";
    const db = new Map<string, Record<string, unknown>>();
    const io = {
        get: async (key: string) => db.get(key),
        set: (key: string, value: Record<string, unknown>) =>
            db.set(key, JSON.parse(JSON.stringify(value))),
        name: async () => "friend",
    };
    const send = async (input: Parameters<typeof transact>[2], who = account) =>
        transact(
            io,
            { ...host, account: who, now: Date.now(), confirmed: true },
            input
        );
    if (funded) await send({ action: "fund", id: "starter" });
    await send({ action: "receiving", id: "enabled", enabled: true }, friend);
    db.set(tipKey(account), { address: sender, at: Date.now() });
    db.set(tipKey(friend), { address: recipient, at: Date.now() });
    const pair = jest.fn(async () => randomUUID());
    (verifyRoomProof as jest.Mock).mockImplementation((id) => ({
        kind: "pair",
        account,
        recipient: friend,
        game: site.game,
        id,
        room: "room",
        session: "mine",
        target,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 10_000,
    }));
    let intercept: (
        response: ResponseData
    ) => ResponseData | Promise<ResponseData>;
    const stages: string[] = [];
    (callHost as jest.Mock).mockImplementation(async (current, body) => {
        const data = socialRequest.parse({ ...current, ...body });
        stages.push(data.stage);
        const result = await serveSocial(
            io,
            { ...host, now: Date.now() },
            data
        );
        return intercept && data.stage === "confirm"
            ? intercept(result as ResponseData)
            : result;
    });
    const visit = socialVisit(
        site,
        parkProducts,
        account,
        { pair } as unknown as SocialRoom,
        (v) => {
            view = v;
        }
    );
    dispose = visit.dispose;
    const suggest = (
        offer: Suggestion = { action: "buy", product: "lemonade" }
    ) => {
        const order = { ...offer, request: randomUUID(), finish: jest.fn() };
        visit.suggest(order);
        return order;
    };
    return {
        visit,
        suggest,
        stages,
        pair,
        view: () => view,
        state: async (who = account) => {
            const result = await serveSocial(
                io,
                { ...host, account: who, now: Date.now() },
                { ...site, stage: "state" }
            );
            if (!("state" in result)) throw Error("missing state");
            return result.state;
        },
        move: () => {
            target = "another-visit";
        },
        alter: (fn: typeof intercept) => {
            intercept = fn;
        },
    };
}

test("one-off checkout confirms once, blocks duplicate clicks and asks again for the next item", async () => {
    const { visit, suggest, state, view, stages } = await fixture();
    const order = suggest();
    await tick();
    expect(view()).toMatchObject({
        open: true,
        op: { action: "buy", product: "lemonade", cents: 2 },
    });
    expect(view().op).not.toHaveProperty("limit");
    expect(stages).toEqual(["state", "quote"]);
    expect(suggest().finish).toHaveBeenCalledWith({
        ok: false,
        reason: "busy",
    });
    visit.confirm();
    visit.confirm();
    await tick();
    expect(order.finish).toHaveBeenCalledTimes(1);
    expect(order.finish).toHaveBeenCalledWith(
        expect.objectContaining({ ok: true })
    );
    expect(stages).toEqual(["state", "quote", "confirm"]);
    expect(await state()).toMatchObject({
        remaining: 0,
        balance: 98,
        inventory: { lemonade: 1 },
    });
    const next = suggest();
    await tick();
    expect(view().open).toBe(true);
    visit.close();
    expect(next.finish).toHaveBeenCalledWith({
        ok: false,
        reason: "cancelled",
    });
    expect(openGameWallet).not.toHaveBeenCalled();
});

test("closing the limit picker cancels without buying or granting an allowance", async () => {
    const { visit, suggest, state, view, stages } = await fixture();
    const order = suggest();
    await tick();
    await visit.review({
        action: "buy",
        product: "lemonade",
        cents: 2,
        limit: 10,
    });
    expect(view().quote?.ticket).toBeDefined();
    visit.cancel(order.request);
    visit.confirm();
    await tick();
    expect(stages).not.toContain("confirm");
    expect(order.finish.mock.calls).toEqual([
        [{ ok: false, reason: "cancelled" }],
    ]);
    expect(await state()).toMatchObject({
        balance: 100,
        remaining: 0,
        inventory: {},
    });
});

test("an explicit cap covers a later gesture, never a burst or a peer gift", async () => {
    const { visit, suggest, stages, state } = await fixture();
    suggest();
    await tick();
    await visit.review({
        action: "buy",
        product: "lemonade",
        cents: 2,
        limit: 10,
    });
    visit.confirm();
    await tick();
    expect((await state()).remaining).toBe(8);
    const next = suggest();
    await tick();
    expect(next.finish).toHaveBeenCalledWith(
        expect.objectContaining({ ok: true })
    );
    expect((await state()).remaining).toBe(6);
    const burst = suggest();
    await tick();
    expect(burst.finish).not.toHaveBeenCalled();
    visit.close();
    const gift = suggest({
        action: "gift",
        product: "lemonade",
        playerId: "visitor",
    });
    await tick();
    expect(gift.finish).not.toHaveBeenCalled();
    expect(stages.filter((stage) => stage === "automatic")).toHaveLength(1);
    visit.confirm();
    await tick();
    expect(gift.finish).toHaveBeenCalledWith(
        expect.objectContaining({ ok: true })
    );
    expect((await state()).remaining).toBe(6);
    expect((await state(friend)).inventory).toEqual({ lemonade: 1 });
});

test("a player leaving between review and confirmation cannot redirect a gift", async () => {
    const { visit, suggest, state, pair, move } = await fixture();
    const order = suggest({
        action: "gift",
        product: "lemonade",
        playerId: "visitor",
    });
    await tick();
    move();
    visit.confirm();
    await tick();
    expect(pair.mock.calls).toEqual([["visitor"], ["visitor"]]);
    expect(order.finish).toHaveBeenCalledWith({ ok: false, reason: "failed" });
    expect((await state()).balance).toBe(100);
    expect((await state(friend)).inventory).toEqual({});
});

test("opening a player card never initiates a payment and the frame receives no account information", async () => {
    const { suggest, stages, state } = await fixture();
    const order = suggest({ action: "openProfile", playerId: "visitor" });
    await tick();
    expect(stages).toEqual(["state", "peer"]);
    expect(order.finish.mock.calls).toEqual([[{ ok: true }]]);
    expect((await state()).balance).toBe(100);
    expect(openGameWallet).not.toHaveBeenCalled();
});

test("a replayed receipt cannot trigger another game delivery", async () => {
    const { visit, suggest, alter } = await fixture();
    alter((result) => ({
        ...result,
        state: { ...result.state, replayed: true },
    }));
    const order = suggest();
    await tick();
    visit.confirm();
    await tick();
    expect(order.finish.mock.calls).toEqual([
        [{ ok: false, reason: "failed" }],
    ]);
});

test("after a navigation, a late confirmed transaction remains recoverable without delivering into the new frame", async () => {
    const { visit, suggest, state, alter } = await fixture();
    let release: () => void;
    alter(
        (result) =>
            new Promise((resolve) => {
                release = () => resolve(result);
            })
    );
    const order = suggest();
    await tick();
    visit.confirm();
    await tick();
    visit.reset();
    release();
    await tick();
    expect(order.finish.mock.calls).toEqual([
        [{ ok: false, reason: "cancelled" }],
    ]);
    expect((await state()).inventory).toEqual({ lemonade: 1 });
    const inventory = suggest({ action: "inventory" });
    await tick();
    expect(inventory.finish.mock.calls).toEqual([
        [{ ok: true, items: { lemonade: 1 } }],
    ]);
});

test("the wallet cannot be asked to sign a transfer with a changed destination", async () => {
    const { visit, suggest, alter } = await fixture();
    const wallet = {
        address: sender,
        registerTips: jest.fn(),
        dispose: jest.fn(),
        send: jest.fn(),
    };
    (openGameWallet as jest.Mock).mockResolvedValue(wallet);
    (readTestBalance as jest.Mock).mockResolvedValue(100);
    suggest({ action: "openProfile", playerId: "visitor" });
    await tick();
    expect(openGameWallet).not.toHaveBeenCalled();
    await visit.link();
    expect(wallet.registerTips).toHaveBeenCalledTimes(1);
    await visit.review({ action: "tempo", cents: 5 });
    alter((result) => ({
        ...result,
        transfer: { ...result.transfer, recipient: "0x" + "c".repeat(40) },
    }));
    visit.confirm();
    await tick();
    expect(transferTestTip).not.toHaveBeenCalled();
    expect(wallet.send).not.toHaveBeenCalled();
});

test("the faucet is independent from the item order and restores a fresh checkout", async () => {
    const { visit, view, state, stages, suggest } = await fixture(false);
    const order = suggest();
    await tick();
    const original = view().quote.ticket;
    await visit.review({ action: "fund" });
    expect(view().quote.ticket).toBe(original);
    await visit.fund();
    expect(stages).toEqual(["state", "quote", "quote", "confirm", "quote"]);
    expect((await state()).balance).toBe(100);
    expect((await state()).inventory).toEqual({});
    expect(view().op).toMatchObject({
        action: "buy",
        product: "lemonade",
        cents: 2,
    });
    expect(view().quote.ticket).not.toBe(original);
    expect(order.finish).not.toHaveBeenCalled();
    visit.confirm();
    await tick();
    expect(order.finish).toHaveBeenCalledWith(
        expect.objectContaining({ ok: true })
    );
    expect(await state()).toMatchObject({
        balance: 98,
        remaining: 0,
        inventory: { lemonade: 1 },
    });
});

test.each([
    ["funding", { action: "fund" as const }],
    ["another product", { product: "ticket" }],
    ["another game", { game: "cross-game" }],
    ["wrong amount", { cents: 1 }],
])("a receipt for %s cannot fulfill a bottle", async (_, change) => {
    const { suggest, visit, alter } = await fixture();
    alter((response) => ({
        ...response,
        state: {
            ...response.state,
            receipt: { ...response.state.receipt, ...change },
        },
    }));
    const order = suggest();
    await tick();
    visit.confirm();
    await tick();
    expect(order.finish.mock.calls).toEqual([
        [{ ok: false, reason: "failed" }],
    ]);
});

test("buying a collectible uses a separate explicit collection confirmation", async () => {
    const { suggest, visit, view, state } = await fixture();
    const order = suggest({ action: "collect", product: "souvenir" });
    await tick();
    expect(view().op).toMatchObject({
        action: "collect",
        product: "souvenir",
        cents: 5,
    });
    expect(order.finish).not.toHaveBeenCalled();
    visit.confirm();
    await tick();
    expect(order.finish).toHaveBeenCalledWith(
        expect.objectContaining({ ok: true })
    );
    expect(await state()).toMatchObject({
        balance: 95,
        inventory: { souvenir: 1 },
    });
});

test("an inventory use consumes one bottle without charging its purchase price again", async () => {
    const { suggest, visit, state } = await fixture();
    suggest();
    await tick();
    visit.confirm();
    await tick();
    const use = suggest({ action: "consume", product: "lemonade" });
    await tick();
    visit.confirm();
    await tick();
    expect(use.finish).toHaveBeenCalledWith(
        expect.objectContaining({ ok: true })
    );
    expect((await state()).balance).toBe(98);
    expect((await state()).inventory).toEqual({});
});
