/** @jest-environment node */
import { utils } from "ethers";
import {
    OUSD,
    BASE_USDC,
    BASE_ID,
    splitCredits,
    type CreditOrder,
} from "@features/world-builder/credits";
import { tempoBlock, verifyTempo, paymentBlock, verifyCredit } from "./tempo";

const word = (byte: string) => "0x" + byte.repeat(32);
const hash = word("ab");
const blockHash = word("cd");
const order: CreditOrder = {
    id: "order",
    origin: "https://builder.example",
    createdAt: Date.now(),
    startBlock: 100,
    cents: 500,
    payer: "0x" + "12".repeat(20),
    recipient: "0x" + "34".repeat(20),
    memo: word("56"),
    creditMicros: 4750000,
    feeMicros: 250000,
};
const topics = [
    utils.id("TransferWithMemo(address,address,uint256,bytes32)"),
    utils.hexZeroPad(order.payer, 32),
    utils.hexZeroPad(order.recipient, 32),
    order.memo,
];
const transfer = {
    address: OUSD.toLowerCase(),
    transactionHash: hash,
    blockNumber: "0x65",
    blockHash,
    topics,
    data: utils.hexZeroPad(utils.hexValue(5000000), 32),
    removed: false,
};
const receipt = {
    transactionHash: hash,
    blockNumber: "0x65",
    blockHash,
    status: "0x1",
    logs: [transfer],
};
const canonical = { number: "0x65", hash: blockHash, transactions: [hash] };
const finalized = { number: "0x68", hash: word("de"), transactions: [] };
const pending = { status: "pending" };
const paid = { status: "paid", hash, block: 101 };
const failed = { status: "failed" };
const original = global.fetch;
let replies: Record<string, unknown>;
let calls: { method: string; params: any[] }[];
const reply = (result: unknown) => ({
    ok: true,
    json: async () => ({ jsonrpc: "2.0", id: 1, result }),
});
beforeEach(() => {
    replies = {
        eth_chainId: utils.hexValue(4217),
        eth_blockNumber: "0x64",
        eth_getTransactionReceipt: receipt,
        eth_getLogs: [transfer],
        finalized,
        "0x65": canonical,
    };
    calls = [];
    global.fetch = jest.fn(async (_url, { body }) => {
        const request = JSON.parse(body);
        calls.push(request);
        const { method, params } = request;
        return reply(
            replies[method === "eth_getBlockByNumber" ? params[0] : method]
        );
    }) as any;
});
afterEach(() => {
    global.fetch = original;
});

test("pins order creation and settlement to a read-only mainnet RPC", async () => {
    expect(await tempoBlock()).toBe(100);
    expect(await verifyTempo(order, word("AB"))).toEqual(paid);
    expect(calls.map((c) => c.method)).toEqual([
        "eth_chainId",
        "eth_blockNumber",
        "eth_getBlockByNumber",
        "eth_chainId",
        "eth_getBlockByNumber",
        "eth_getTransactionReceipt",
        "eth_getBlockByNumber",
    ]);
    expect(calls[2].params).toEqual(["finalized", false]);
    expect(calls[4].params).toEqual(["finalized", false]);
    for (const [url, init] of jest.mocked(fetch).mock.calls) {
        expect(url).toBe("https://rpc.tempo.xyz");
        expect(init).toMatchObject({
            redirect: "error",
            cache: "no-store",
            method: "POST",
            headers: { "Content-Type": "application/json" },
        });
    }
});
test("a node without a valid finalized block cannot start a checkout", async () => {
    for (const head of [
        null,
        { ...finalized, hash: null },
        { ...finalized, transactions: null },
    ]) {
        replies.finalized = head;
        await expect(tempoBlock()).rejects.toThrow(/network/);
        expect(await verifyTempo(order, hash)).toEqual(pending);
    }
});
test("recovers a lost hash by the exact order event then checks its receipt independently", async () => {
    replies.eth_getLogs = [
        { ...transfer, data: word("00"), transactionHash: word("ff") },
        transfer,
    ];
    expect(await verifyTempo(order)).toEqual(paid);
    expect(calls.find((c) => c.method === "eth_getLogs").params).toEqual([
        {
            address: OUSD,
            topics,
            fromBlock: "0x65",
            toBlock: "0x68",
        },
    ]);
    replies.eth_getTransactionReceipt = null;
    expect(await verifyTempo(order)).toEqual(pending);
});
test("bounds the search for an older order, retaining direct hash recovery", async () => {
    replies.finalized = { ...finalized, number: utils.hexValue(12000) };
    replies.eth_getLogs = [];
    expect(await verifyTempo(order)).toEqual(pending);
    const windows = calls
        .filter((c) => c.method === "eth_getLogs")
        .map((c) => c.params[0]);
    expect(
        windows.map((w) => [Number(w.fromBlock), Number(w.toBlock)])
    ).toEqual([
        [101, 5100],
        [7001, 12000],
    ]);
    expect(await verifyTempo(order, hash)).toEqual(paid);
});
test.each([
    ["different token", { address: order.payer }],
    ["different transaction", { transactionHash: word("ef") }],
    ["different block", { blockHash: word("9f") }],
    ["removed", { removed: true }],
    ["wrong amount", { data: utils.hexZeroPad(utils.hexValue(4750000), 32) }],
    ["wrong event", { topics: [word("ff"), ...topics.slice(1)] }],
    [
        "different payer",
        { topics: [topics[0], word("09"), topics[2], order.memo] },
    ],
    [
        "wrong merchant",
        { topics: [topics[0], topics[1], word("09"), order.memo] },
    ],
    ["wrong order", { topics: [...topics.slice(0, 3), word("09")] }],
])("refuses a %s transfer", async (_name, change: object) => {
    replies.eth_getTransactionReceipt = {
        ...receipt,
        logs: [{ ...transfer, ...change }],
    };
    expect(await verifyTempo(order, hash)).toEqual(failed);
});
test("refuses a wrong, duplicated, pre-order or reverted receipt", async () => {
    for (const change of [
        { transactionHash: word("ee") },
        { logs: [transfer, transfer] },
        { logs: [transfer, { ...transfer, data: word("00") }] },
        { blockNumber: "0x64" },
        { status: "0x0" },
    ]) {
        replies.eth_getTransactionReceipt = { ...receipt, ...change };
        expect(await verifyTempo(order, hash)).toEqual(failed);
    }
});
test("unconfirmed, missing or noncanonical evidence never authorizes delivery", async () => {
    replies.eth_getTransactionReceipt = null;
    expect(await verifyTempo(order, hash)).toEqual(pending);
    replies.eth_getTransactionReceipt = { ...receipt, blockNumber: "0x69" };
    expect(await verifyTempo(order, hash)).toEqual(pending);
    replies.eth_getTransactionReceipt = receipt;
    for (const block of [
        null,
        { ...canonical, hash: word("af") },
        { ...canonical, transactions: [] },
    ]) {
        replies["0x65"] = block;
        expect(await verifyTempo(order, hash)).toEqual(pending);
    }
    replies.finalized = canonical;
    expect(await verifyTempo(order, hash)).toEqual(paid);
});
test("rejects bad terms and malformed transaction hashes before lookup", async () => {
    for (const bad of [
        { payer: order.recipient },
        { cents: 1 },
        { feeMicros: -1 },
        { creditMicros: 5_000_000 },
        { startBlock: 0 },
        { memo: word("00") },
    ]) {
        expect(await verifyTempo({ ...order, ...bad }, hash)).toEqual(failed);
    }
    expect(await verifyTempo(order, "invalid")).toEqual(failed);
    expect(fetch).not.toHaveBeenCalled();
});
test("a network mismatch or failed RPC blocks ordering and preserves recovery", async () => {
    replies.eth_chainId = "0x1";
    await expect(tempoBlock()).rejects.toThrow(/network/);
    expect(await verifyTempo(order, hash)).toEqual(pending);
    expect(calls.every((c) => c.method === "eth_chainId")).toBe(true);
    jest.mocked(fetch).mockRejectedValue(new Error("private upstream message"));
    await expect(tempoBlock()).rejects.toThrow(/Could not check/);
    expect(await verifyTempo(order, hash)).toEqual(pending);
});

test("a direct Base purchase needs the exact native USDC transfer from the account wallet in a finalized block", async () => {
    const quote: CreditOrder = {
        ...order,
        ...splitCredits(500),
        rail: "base-usdc",
    };
    replies.eth_chainId = utils.hexValue(BASE_ID);
    const log = {
        ...transfer,
        address: BASE_USDC,
        topics: [
            utils.id("Transfer(address,address,uint256)"),
            ...topics.slice(1, 3),
        ],
    };
    const base = { ...receipt, from: order.payer, to: BASE_USDC, logs: [log] };
    replies.eth_getTransactionReceipt = base;
    replies.eth_getLogs = [log];
    expect(await paymentBlock("base-usdc")).toBe(100);
    expect(await verifyCredit(quote, hash)).toEqual(paid);
    expect(await verifyCredit(quote)).toEqual(paid);
    expect(await verifyCredit({ ...quote, feeMicros: 1 }, hash)).toEqual(
        failed
    );
    expect(
        await verifyCredit({ ...quote, recipient: order.payer }, hash)
    ).toEqual(failed);
    for (const changes of [
        { from: order.recipient },
        { to: OUSD },
        { logs: [log, log] },
        { logs: [{ ...log, address: OUSD }] },
        { logs: [{ ...log, data: word("00") }] },
        { logs: [{ ...log, removed: true }] },
        { status: "0x0" },
    ]) {
        replies.eth_getTransactionReceipt = { ...base, ...changes };
        expect(await verifyCredit(quote, hash)).toEqual(failed);
    }
    replies.eth_getTransactionReceipt = base;
    replies.finalized = { ...finalized, number: "0x63" };
    expect(await verifyCredit(quote, hash)).toEqual(pending);
    replies.eth_chainId = utils.hexValue(4217);
    await expect(paymentBlock("base-usdc")).rejects.toThrow(/network/);
});
