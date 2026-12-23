/** @jest-environment node */
import { Interface } from "ethers/lib/utils";
import { CHAIN, OUSD } from "./terms";
import { DEPOSITORY } from "./relayOrder";

import { checkRelayReceipt, type RelayReceipt } from "./relaySettlement";

const abi = new Interface([
    "event Transfer(address indexed from,address indexed to,uint256 amount)",
    "event Approval(address indexed owner,address indexed spender,uint256 amount)",
    "event RelayErc20Deposit(address from,address token,uint256 amount,bytes32 id)",
]);
const owner = "0x" + "11".repeat(20);
const contract = "0x" + "22".repeat(20);
const solver = "0x" + "33".repeat(20);
const manager = "0xfeec000000000000000000000000000000000000";
const hash = (byte: string) => "0x" + byte.repeat(32);
const zero = "0x" + "00".repeat(20);
const router = "0x" + "44".repeat(20);
const original: RelayReceipt = {
    owner,
    recipient: owner,
    destination: 1,
    units: 2_021_440n,
    output: 710000000000000n,

    fee: 5000n,
    orderId: hash("a1"),
    requestId: hash("b2"),
    transaction: hash("c3"),
};
const out = hash("d4");
const other = hash("f6");
const gas = 482n;
const event = (address: string, name: string, ...args: unknown[]) => ({
    address,
    ...abi.encodeEventLog(abi.getEvent(name), args),
});
const transfer = (token: string, from: string, to: string, units: bigint) =>
    event(token, "Transfer", from, to, units);
const originalFetch = globalThis.fetch;

afterEach(() => {
    globalThis.fetch = originalFetch;
});

function sandbox(intent: RelayReceipt = original) {
    const { orderId, units, transaction } = intent;
    function mined(hashValue: string, logs: ReturnType<typeof event>[]) {
        const common = {
            blockHash: hash("ef"),
            blockNumber: "0x654",
            transactionHash: hashValue,
        };
        return {
            ...common,
            from: solver,
            status: "0x1",
            logs: logs.map((item, index) => ({
                ...common,
                ...item,
                removed: false,
                logIndex: "0x" + (index + 16).toString(16),
            })),
        };
    }
    const source = {
        ...mined(transaction, [
            event(OUSD, "Approval", owner, DEPOSITORY, units),
            transfer(OUSD, owner, DEPOSITORY, units),
            event(DEPOSITORY, "RelayErc20Deposit", owner, OUSD, units, orderId),
            transfer(OUSD, owner, manager, gas),
        ]),
        type: "0x76",
        from: owner,
        feePayer: owner,
        feeToken: OUSD,
    };
    const fill = mined(out, []);
    const status = {
        status: "success",
        originChainId: CHAIN,
        destinationChainId: intent.destination,
        inTxHashes: [transaction],
        txHashes: [out],
    };
    const replies = {
        source,
        fill,
        status,
        head: "0x655",
        delta: intent.output,
        inputChain: "0x1079",
        outputChain: "0x" + intent.destination.toString(16),
    };
    const controller = new AbortController();
    const fetch = jest.fn(
        async (
            url: string,
            options: RequestInit
        ): Promise<{ ok: boolean; json(): Promise<unknown> }> => {
            if (options.method === "GET")
                return { ok: true, json: async () => replies.status };
            const { method, id, params } = JSON.parse(options.body as string);
            const origin = url === "https://rpc.tempo.xyz";
            let result: unknown;
            if (method === "eth_chainId")
                result = origin ? replies.inputChain : replies.outputChain;
            else if (
                method === "eth_getTransactionReceipt" &&
                params[0] === (origin ? transaction : out)
            )
                result = origin ? replies.source : replies.fill;
            else if (!origin && method === "eth_blockNumber")
                result = replies.head;
            else if (!origin && method === "eth_getBalance") {
                const [who, block] = params;
                if (who !== intent.owner) throw Error("wrong recipient");
                if (block === "0x653") result = "0x20";
                else if (
                    block.blockHash === fill.blockHash &&
                    block.requireCanonical
                )
                    result = "0x" + (32n + replies.delta).toString(16);
                else throw Error("wrong block");
            } else throw Error("unexpected request");
            return {
                ok: true,
                json: async () => ({ jsonrpc: "2.0", id, result }),
            };
        }
    );
    globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
    const run = (input = intent) => checkRelayReceipt(input, controller.signal);
    return { run, controller, replies, source, fill, status, fetch };
}

test("requires matching deposit, actual fee and exact ETH received in the canonical fill block", async () => {
    const { run, replies } = sandbox();
    expect(await run()).toEqual({
        status: "delivered",
        destinationTx: out,
        fee: gas,
    });
    replies.delta += 1n;
    expect(await run()).toEqual({ status: "pending" });
    replies.delta = 0n;
    expect(await run()).toEqual({ status: "pending" });
    replies.delta = original.output;
    replies.head = "0x654";
    expect(await run()).toEqual({ status: "pending" });
});

test("neither mining delays nor in-progress states count as settlement", async () => {
    const { run, replies, status, fetch, source, fill } = sandbox();
    replies.source = null;
    expect(await run()).toEqual({ status: "pending" });
    expect(fetch).toHaveBeenCalledTimes(2);
    replies.source = source;
    for (const state of [
        "waiting",
        "depositing",
        "pending",
        "submitted",
        "failure",
    ]) {
        status.status = state;
        expect(await run()).toEqual({ status: "pending" });
    }
    Object.assign(status, { refundFailReason: "AMOUNT_TOO_LOW_TO_REFUND" });
    await expect(run()).rejects.toThrow("unconfirmed");
    status.status = "success";
    replies.fill = null;
    expect(await run()).toEqual({ status: "pending" });
    replies.fill = fill;
});

test("refund requires the same source and never releases a spending allowance", async () => {
    const { run, status, fetch } = sandbox();
    status.status = "refund";
    status.txHashes = [];
    expect(await run()).toEqual({ status: "refund" });
    expect(fetch).toHaveBeenCalledTimes(3);
    status.inTxHashes = [other];
    await expect(run()).rejects.toThrow("unconfirmed");
});

test("checks the actual source payer, amount, order event and exact net fee", async () => {
    const { source } = sandbox();
    const [, debit, deposit, fee] = source.logs;
    for (const override of [
        { type: "0x2" },
        { from: solver },
        { feePayer: solver },
        { feeToken: solver },
        { status: "0x0" },
        { transactionHash: other },
        { blockHash: hash("00") },
        { logs: [debit, deposit] },
        { logs: [debit, deposit, fee, { ...fee, logIndex: "0x14" }] },
        {
            logs: [
                debit,
                deposit,
                { ...fee, ...transfer(OUSD, manager, owner, gas) },
            ],
        },
        {
            logs: [
                debit,
                deposit,
                { ...fee, ...transfer(OUSD, owner, manager, 5001n) },
            ],
        },
        {
            logs: [
                debit,
                deposit,
                { ...fee, ...transfer(OUSD, owner, manager, 0n) },
            ],
        },
        { logs: [debit, deposit, { ...fee, logIndex: debit.logIndex }] },
        { logs: [debit, deposit, { ...fee, address: solver }] },
        { logs: [debit, { ...deposit, address: solver }, fee] },
        { logs: [debit, { ...deposit, data: deposit.data + "00" }, fee] },
        {
            logs: [
                debit,
                { ...deposit, topics: [...deposit.topics, other] },
                fee,
            ],
        },
        {
            logs: [
                {
                    ...debit,
                    ...transfer(OUSD, solver, DEPOSITORY, original.units),
                },
                deposit,
                fee,
            ],
        },
        {
            logs: [
                { ...debit, ...transfer(OUSD, owner, solver, original.units) },
                deposit,
                fee,
            ],
        },
        { logs: [{ ...debit, transactionHash: other }, deposit, fee] },
    ]) {
        const fixture = sandbox();
        fixture.replies.source = { ...source, ...override };
        await expect(fixture.run()).rejects.toThrow("unconfirmed");
        expect(fixture.fetch).toHaveBeenCalledTimes(2);
    }
    const { run } = sandbox();
    await expect(run({ ...original, orderId: other })).rejects.toThrow(
        "unconfirmed"
    );
    await expect(
        run({ ...original, units: original.units + 1n })
    ).rejects.toThrow("unconfirmed");
});

test("Relay cannot substitute a different route, hash, request or ambiguous result", async () => {
    for (const patch of [
        { status: "unknown" },
        { status: "refund", txHashes: null },
        { status: "pending", inTxHashes: [other] },
        { status: "waiting", originChainId: 1 },
        { status: "complete" },
        { requestId: other },
        { originChainId: 1 },
        { destinationChainId: 8453 },
        { inTxHashes: [] },
        { inTxHashes: [other] },
        { inTxHashes: [original.transaction, other] },
        { inTxHashes: original.transaction },
        { txHashes: [original.transaction] },
        { txHashes: [out, other] },
        { txHashes: [hash("00")] },
        { txHashes: [] },
    ]) {
        const { run, status, fetch } = sandbox();
        Object.assign(status, patch);
        await expect(run()).rejects.toThrow("unconfirmed");
        expect(fetch).toHaveBeenCalledTimes(3);
    }
});

test("rejects unsafe snapshots before any network access", async () => {
    const { fetch, run } = sandbox();
    for (const changed of [
        { destination: 792703809 },
        { destination: 4217 },
        { destination: 42 },
        { recipient: DEPOSITORY },
        { recipient: router },
        { destination: 8453 },
        { owner: zero, recipient: zero },
        { fee: 0n },
        { units: 0n },
        { output: 0n },
        { units: 15_000_000n },

        { output: 10_000_000_000_000_001n },
        { orderId: original.requestId },
        { requestId: original.requestId + "&other" },
        { transaction: "0x1234" },
    ])
        await expect(
            run({ ...original, ...changed } as RelayReceipt)
        ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
});

test("handles cancellation and RPC errors without automatically retrying or changing chain", async () => {
    const { run, controller, fetch, replies } = sandbox();
    replies.inputChain = "0x1";
    await expect(run()).rejects.toThrow("unconfirmed");
    replies.inputChain = "0x1079";
    replies.outputChain = "0xa";
    await expect(run()).rejects.toThrow("unconfirmed");
    fetch.mockClear().mockRejectedValueOnce(Error("offline"));
    await expect(run()).rejects.toThrow("network");
    expect(fetch).toHaveBeenCalledTimes(2);
    fetch.mockClear();
    controller.abort();
    await expect(run()).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).not.toHaveBeenCalled();
});

test("rejects malformed RPC envelopes, including successful HTTP responses containing an error", async () => {
    for (const bad of [
        { id: 2, jsonrpc: "2.0", result: "0x1079" },
        { id: 1, jsonrpc: "2.0" },
        { id: 1, jsonrpc: "1.0", result: "0x1079" },
        { id: 1, jsonrpc: "2.0", error: { code: -1 }, result: "0x1079" },
    ]) {
        const { run, fetch } = sandbox();
        fetch.mockResolvedValueOnce({ ok: true, json: async () => bad });
        await expect(run()).rejects.toThrow();
        expect(fetch).toHaveBeenCalledTimes(2);
    }
});

test("cancellation during deposit lookup prevents querying Relay even if the RPC ignores abort", async () => {
    const { run, fetch, controller } = sandbox();
    const waiting = run();
    expect(fetch).toHaveBeenCalledTimes(2);
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(fetch).toHaveBeenCalledTimes(2);
});
