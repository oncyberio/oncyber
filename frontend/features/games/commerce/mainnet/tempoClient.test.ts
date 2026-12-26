/** @jest-environment node */
import { CHAIN, ORIGIN, OUSD, PHOTO_PRICE, PRICE, RECIPIENT } from "./terms";

const client = require("../../../../public/tempo-client.json");

// These dependencies live in the isolated SDK, which is installed only
// for commerce builds. Run this check in ordinary frontend CI as well.
function plugin(name: string, exports: object) {
    let path: string;
    try {
        path = require.resolve(name, { paths: [__dirname + "/sdk"] });
    } catch {
        return jest.doMock(name, () => exports, { virtual: true });
    }
    jest.doMock(path, () => exports);
}

const create = jest.fn((config) => config);
const waitForTransactionReceipt = jest.fn();
const getTransactionReceipt = jest.fn();
const getBlock = jest.fn();
const getChainId = jest.fn(async () => CHAIN);
const feeManager = "0xfeec000000000000000000000000000000000000";
const viem = jest.requireActual(
    require.resolve("viem", { paths: [__dirname + "/sdk"] })
);
plugin("accounts", {
    Accounts: { create },
    Store: { memory: () => ({}) },
    Permissions: {},
});
plugin("accounts/plugins/dialog", { dialog: () => ({}) });
plugin("accounts/plugins/viem", { viem: () => ({}) });
plugin("viem", {
    createPublicClient: () => ({
        getChainId,
        getBlock,
        getTransactionReceipt,
        waitForTransactionReceipt,
    }),
    http: () => ({}),
    parseAbi: viem.parseAbi,
    // The legacy frontend viem only decodes one event at a time.
    parseEventLogs:
        viem.parseEventLogs ??
        (({ abi, logs, strict }) =>
            logs.flatMap((log) => {
                try {
                    return [
                        {
                            ...log,
                            ...viem.decodeEventLog({ abi, strict, ...log }),
                        },
                    ];
                } catch {
                    return [];
                }
            })),
});
plugin("viem/chains", { tempo: {} });
plugin("viem/tempo", { Addresses: { feeManager } });
jest.doMock("./sdk/allowance.js", () => ({
    allowance: ({ keyedAccount }) => ({ authorize: keyedAccount }),
}));
jest.doMock("./sdk/sweep.js", () => ({
    sweep: ({ keyedAccount }) => ({ start: keyedAccount }),
}));
const { openTempo } = require("./sdk/index.js");

test("the public client lists only its own callback and code flow", () => {
    expect(client).toEqual({
        client_id: ORIGIN + "/tempo-client.json",
        client_name: "Oncyber",
        redirect_uris: [ORIGIN + "/"],
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
    });
});

test("direct, cash-out and both grant clients match the published registration", () => {
    const page = { location: { origin: ORIGIN } };
    Object.assign(page, { top: page });
    Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: page,
    });
    try {
        page.location.origin = "https://another-deployment.vercel.app";
        expect(() => openTempo()).toThrow("unavailable");
        expect(create).not.toHaveBeenCalled();
        page.location.origin = ORIGIN;
        const api = openTempo();
        api.authorize();
        api.sweep.start();
        expect(create).toHaveBeenCalledTimes(4);
        for (const [config] of create.mock.calls) {
            expect(config.clientId).toBe(client.client_id);
            expect(config.redirectUri).toBe(client.redirect_uris[0]);
            expect(config.clientSecret).toBeUndefined();
            expect(config.clientAssertion).toBeUndefined();
            expect(config.scope).toBe("");
        }
    } finally {
        Reflect.deleteProperty(globalThis, "window");
    }
});

describe("verified OUSD fees", () => {
    const owner = "0x" + "12".repeat(20);
    const other = "0x" + "34".repeat(20);
    const memo = "0x" + "56".repeat(32);
    const transaction = "0x" + "78".repeat(32);
    const payment = { address: owner, transaction };
    const signal = new AbortController().signal;
    const onFee = jest.fn();
    const transfer = (
        from: string,
        to: string,
        amount: bigint,
        note?: string
    ) => ({
        address: OUSD,
        transactionHash: transaction,
        removed: false,
        topics: [
            viem.keccak256(
                viem.toHex(
                    note
                        ? "TransferWithMemo(address,address,uint256,bytes32)"
                        : "Transfer(address,address,uint256)"
                )
            ),
            viem.pad(from),
            viem.pad(to),
            ...(note ? [note] : []),
        ],
        data: viem.toHex(amount, { size: 32 }),
    });
    const drink = { ...transfer(owner, RECIPIENT, PRICE, memo), logIndex: 2 };
    const fee = { ...transfer(owner, feeManager, 1147n), logIndex: 3 };
    const receipt = {
        status: "success",
        blockHash: "0x" + "ab".repeat(32),
        transactionHash: transaction,
        feePayer: owner,
        feeToken: OUSD,
        logs: [transfer(owner, RECIPIENT, PRICE), drink, fee],
    };
    beforeEach(() => {
        const page = { location: { origin: ORIGIN } };
        Object.defineProperty(globalThis, "window", {
            configurable: true,
            value: Object.assign(page, { top: page }),
        });
        onFee.mockReset();
        waitForTransactionReceipt.mockReset().mockResolvedValue(receipt);
    });
    afterEach(() => {
        Reflect.deleteProperty(globalThis, "window");
    });
    test("reports only the net post-refund charge from the purchase receipt", async () => {
        expect(await openTempo().verify(payment, memo, signal, onFee)).toBe(
            true
        );
        expect(waitForTransactionReceipt).toHaveBeenCalledTimes(1);
        expect(onFee.mock.calls).toEqual([[1147n]]);
    });
    test("starts the cancellable receipt check immediately and still rejects a different chain", async () => {
        let finish: (id: number) => void;
        getChainId.mockImplementationOnce(
            () =>
                new Promise<number>((resolve) => {
                    finish = resolve;
                })
        );
        const result = openTempo().verify(payment, memo, signal, onFee);
        expect(waitForTransactionReceipt).toHaveBeenCalledWith({
            hash: transaction,
            timeout: 14000,
            pollingInterval: 250,
            confirmations: 1,
            checkReplacement: false,
            signal,
        });
        finish(1);
        expect(await result).toBe(false);
        expect(onFee).not.toHaveBeenCalled();
    });
    test.each([
        ["sponsored", { feePayer: other }],
        ["unknown payer", { feePayer: undefined }],
        ["different fee token", { feeToken: other }],
        ["unknown token", { feeToken: undefined }],
        ["missing", { logs: [drink] }],
        ["removed", { logs: [drink, { ...fee, removed: true }] }],
        ["out of order", { logs: [{ ...fee, logIndex: 1 }, drink] }],
        ["wrong contract", { logs: [drink, { ...fee, address: other }] }],
        [
            "wrong transaction",
            { logs: [drink, { ...fee, transactionHash: memo }] },
        ],
        [
            "wrong payer",
            { logs: [drink, { ...fee, ...transfer(other, feeManager, 1n) }] },
        ],
        ["malformed", { logs: [drink, { ...fee, data: "0x01" }] }],
        ["duplicate", { logs: [drink, fee, fee] }],
        ["reversal", { logs: [drink, fee, transfer(feeManager, owner, 30n)] }],
    ])(
        "omits %s fee evidence without rejecting payment",
        async (_, overrides) => {
            waitForTransactionReceipt.mockResolvedValue({
                ...receipt,
                ...overrides,
            });
            expect(await openTempo().verify(payment, memo, signal, onFee)).toBe(
                true
            );
            expect(onFee).not.toHaveBeenCalled();
        }
    );
    test("never emits a fee for an unconfirmed or mismatched purchase", async () => {
        const api = openTempo();
        expect(await api.verify(payment, transaction, signal, onFee)).toBe(
            false
        );
        waitForTransactionReceipt.mockResolvedValue({
            ...receipt,
            status: "reverted",
        });
        expect(await api.verify(payment, memo, signal, onFee)).toBe(false);
        expect(onFee).not.toHaveBeenCalled();
    });
    test("verification works with no observer or a failing observer", async () => {
        const api = openTempo();
        expect(await api.verify(payment, memo, signal)).toBe(true);
        onFee.mockImplementation(() => {
            throw Error("unavailable");
        });
        expect(await api.verify(payment, memo, signal, onFee)).toBe(true);
    });
    test("a photo's payment counts at the photo's price only", async () => {
        const api = openTempo();
        const verify = (units?: bigint) =>
            api.verify(payment, memo, signal, onFee, undefined, units);
        expect(await verify(PHOTO_PRICE)).toBe(false);
        waitForTransactionReceipt.mockResolvedValue({
            ...receipt,
            logs: [
                {
                    ...transfer(owner, RECIPIENT, PHOTO_PRICE, memo),
                    logIndex: 2,
                },
                fee,
            ],
        });
        expect(await verify()).toBe(false);
        expect(onFee).not.toHaveBeenCalled();
        expect(await verify(PHOTO_PRICE)).toBe(true);
        expect(onFee.mock.calls).toEqual([[1147n]]);
    });
    describe("a receipt that came back with the payment", () => {
        beforeEach(() => getChainId.mockClear());
        const verify = (known: unknown, note = memo) =>
            openTempo().verify(payment, note, signal, onFee, known);

        test("passes the same checks without another look at the network", async () => {
            expect(await verify(receipt)).toBe(true);
            expect(onFee.mock.calls).toEqual([[1147n]]);
            expect(await verify(receipt, transaction)).toBe(false);
            expect(
                await verify({
                    ...receipt,
                    logs: [{ ...drink, removed: true }],
                })
            ).toBe(false);
            expect(waitForTransactionReceipt).not.toHaveBeenCalled();
            expect(getChainId).not.toHaveBeenCalled();
        });
        test.each([
            ["reverted", { status: "reverted" }],
            ["from another payment", { transactionHash: memo }],
            ["without a block", { blockHash: null }],
            ["without logs", { logs: undefined }],
        ])("is looked up instead when it is %s", async (_, change) => {
            expect(await verify({ ...receipt, ...change })).toBe(true);
            expect(waitForTransactionReceipt).toHaveBeenCalledTimes(1);
            expect(getChainId).toHaveBeenCalledTimes(1);
        });
    });
    describe("a payment that was sent and has no receipt", () => {
        const expires = 1_800_000_000;
        const missing = Error("timeout");
        const unknown = Object.assign(Error("not found"), {
            name: "TransactionReceiptNotFoundError",
        });
        const verify = (due: number | undefined = expires) =>
            openTempo().verify({ ...payment, expires: due }, memo, signal);
        let clock: jest.SpyInstance;
        beforeEach(() => {
            clock = jest
                .spyOn(Date, "now")
                .mockReturnValue((expires - 20) * 1000);
            waitForTransactionReceipt.mockRejectedValue(missing);
            getBlock
                .mockReset()
                .mockResolvedValue({ timestamp: BigInt(expires + 10) });
            getTransactionReceipt.mockReset().mockRejectedValue(unknown);
        });
        afterEach(() => clock.mockRestore());

        test("never happened, once the chain is well past the time it had", async () => {
            await expect(verify()).rejects.toThrow("lapsed");
            expect(getBlock.mock.invocationCallOrder[0]).toBeLessThan(
                getTransactionReceipt.mock.invocationCallOrder[0]
            );
            expect(getTransactionReceipt).toHaveBeenCalledWith({
                hash: transaction,
            });
        });

        test("can still happen before that, whatever this computer's clock says", async () => {
            getBlock.mockResolvedValue({ timestamp: BigInt(expires + 9) });
            await expect(verify()).rejects.toBe(missing);
            expect(getTransactionReceipt).not.toHaveBeenCalled();
            clock.mockReturnValue((expires + 3600) * 1000);
            await expect(verify()).rejects.toBe(missing);
        });

        test("made it after all when the last look finds it", async () => {
            getTransactionReceipt.mockResolvedValue(receipt);
            await expect(verify()).rejects.toBe(missing);
            waitForTransactionReceipt.mockResolvedValue(receipt);
            expect(await verify()).toBe(true);
        });

        test.each([
            ["the block", () => getBlock.mockRejectedValue(Error("rpc"))],
            [
                "the receipt",
                () => getTransactionReceipt.mockRejectedValue(Error("rpc")),
            ],
            ["the network", () => getChainId.mockResolvedValueOnce(1)],
        ])("says nothing while %s can't be read", async (_name, fail) => {
            fail();
            const answer = await verify().catch((error) => error.message);
            expect(["rpc", "timeout", false]).toContain(answer);
        });

        test("is only given up on when it had a time to be made in", async () => {
            await expect(
                openTempo().verify(payment, memo, signal)
            ).rejects.toBe(missing);
            const quote = { owner, to: RECIPIENT, units: PRICE, memo };
            await expect(
                openTempo().cashout.verify(quote, payment, signal)
            ).rejects.toBe(missing);
            expect(getBlock).not.toHaveBeenCalled();
        });

        test("isn't waited for as long once its time is up", async () => {
            const waited = () =>
                waitForTransactionReceipt.mock.calls.map(
                    ([{ timeout }]) => timeout
                );
            await verify().catch(() => {});
            clock.mockReturnValue((expires + 11) * 1000);
            await verify().catch(() => {});
            expect(waited()).toEqual([14000, 2000]);
        });

        test("was turned down when the chain says so", async () => {
            const reverted = { ...receipt, status: "reverted" };
            waitForTransactionReceipt.mockResolvedValue(reverted);
            await expect(verify()).rejects.toThrow("reverted");
            // Not when the answer is about another payment.
            waitForTransactionReceipt.mockResolvedValue({
                ...reverted,
                transactionHash: memo,
            });
            expect(await verify()).toBe(false);
        });
    });
    test("cash-out still matches only the memo transfer", async () => {
        const api = openTempo();
        const quote = { owner, to: RECIPIENT, units: PRICE, memo };
        expect(await api.cashout.verify(quote, payment, signal)).toBe(true);
        expect(
            await api.cashout.verify(
                { ...quote, to: feeManager },
                payment,
                signal
            )
        ).toBe(false);
    });
});
