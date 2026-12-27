/** @jest-environment node */
import { Wallet, utils } from "ethers";
import {
    BASE_USDC,
    splitCredits,
    type CreditOrder,
} from "@features/world-builder/credits";
import { ORIGIN } from "../../mainnet/terms";
import { payBase, baseCall, type BaseTx } from "./baseCredits";

jest.mock("@features/world-builder/credits", () => {
    const { createHash } = require("crypto");
    return {
        ...jest.requireActual("@features/world-builder/credits"),
        depositDigest: createHash("sha256")
            .update("0x" + "34".repeat(20))
            .digest("hex"),
    };
});
const wallet = Wallet.createRandom(),
    owner = wallet.address,
    recipient = "0x" + "34".repeat(20);
const original = global.fetch;
let order: CreditOrder;
let values: Record<string, string>;
let sent: string[], check: jest.Mock, record: jest.Mock;
const doSign = async (tx: BaseTx) => {
    const { from, ...signable } = tx;
    return wallet.signTransaction(signable);
};
const sign = jest.fn(doSign);
const run = () =>
    payBase(order, owner, new AbortController().signal, check, sign, record);
beforeEach(() => {
    sent = [];
    check = jest.fn();
    record = jest.fn();
    sign.mockReset().mockImplementation(doSign);
    values = {
        eth_chainId: "0x2105",
        eth_getBalance: "0x10000000000000",
        eth_estimateGas: "0x10a00",
        eth_gasPrice: "0x100000",
        eth_getTransactionCount: "0x12",
    };
    order = {
        id: "demo",
        rail: "base-usdc",
        payer: owner,
        recipient,
        cents: 500,
        ...splitCredits(500),
        memo: "0x" + "ab".repeat(32),
        createdAt: Date.now(),
        startBlock: 12,
        origin: ORIGIN,
    };
    global.fetch = jest.fn(async (_url, { body }) => {
        const { method, params } = JSON.parse(body);
        let result = values[method];
        if (method === "eth_call")
            result = utils.hexZeroPad(
                utils.hexValue(
                    params[0].data.startsWith("0x70a08231") ? 5000000 : 1
                ),
                32
            );
        if (method === "eth_sendRawTransaction") {
            sent.push(params[0]);
            result = utils.keccak256(params[0]);
        }
        return {
            ok: true,
            json: async () => ({ result, jsonrpc: "2.0", id: 1 }),
        };
    }) as any;
});
afterEach(() => {
    global.fetch = original;
});
test("verified Base payment signs a single native USDC transfer for the full pack", async () => {
    const payment = await run();
    expect(sent).toHaveLength(1);
    expect(sign).toHaveBeenCalledTimes(1);
    const parsed = utils.parseTransaction(sent[0]);
    expect(parsed.to.toLowerCase()).toBe(BASE_USDC);
    expect(parsed.chainId).toBe(8453);
    expect(parsed.value.isZero()).toBe(true);
    expect(parsed.data).toBe(
        "0xa9059cbb" +
            utils.defaultAbiCoder
                .encode(["address", "uint256"], [recipient, 5000000])
                .slice(2)
    );
    expect(record).toHaveBeenCalledWith(payment);
});
test("wrong provider, wrong payee, account, amounts and expired terms fail closed", async () => {
    for (const change of [
        { payer: recipient },
        { rail: undefined },
        { recipient: owner },
        { recipient: "0x" + "56".repeat(20) },
        { creditMicros: 4750000 },
        { feeMicros: 1 },
        { cents: 50 },
        { hash: "submitted" },
        { createdAt: Date.now() - 301000 },
    ])
        expect(() => baseCall({ ...order, ...change }, owner)).toThrow();
    for (const [key, value] of Object.entries({
        eth_chainId: "0x1",
        eth_getBalance: "0x0",
        eth_estimateGas: "0xf0000",
        eth_gasPrice: "0x10000000",
    })) {
        const prior = values[key];
        values[key] = value;
        await expect(run()).rejects.toThrow();
        values[key] = prior;
    }
    expect(sign).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
});
test("never broadcasts a changed transaction or a late signature after disconnect", async () => {
    for (const change of [
        { to: recipient },
        { nonce: 7 },
        { chainId: 1 },
        { value: 4n },
        { data: "0x" },
        { gasLimit: 101000n },
    ]) {
        sign.mockImplementationOnce((tx) =>
            doSign({ ...tx, ...change } as BaseTx)
        );
        await expect(run()).rejects.toThrow();
    }
    sign.mockImplementationOnce((tx) => {
        check.mockImplementation(() => {
            throw Error("account");
        });
        return doSign(tx);
    });
    await expect(run()).rejects.toThrow("account");
    expect(record).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
});
