/** @jest-environment node */
import { randomUUID } from "crypto";
import { providers, utils } from "ethers";
import { CHAIN, TOKEN } from "../privyFunding";
import { readTestBalance, transferTestTip, verifyTestTip } from "./tempoPeer";

const sender = "0x" + "a".repeat(40),
    recipient = "0x" + "b".repeat(40);
const abi = new utils.Interface([
    "function transferWithMemo(address,uint256,bytes32)",
    "event Transfer(address indexed from,address indexed to,uint256 amount)",
]);
const hash = utils.id("test transfer"),
    blockHash = utils.id("verified block");
const rpc = providers.StaticJsonRpcProvider.prototype;
const cents = 2;

function setup() {
    const id = randomUUID();
    const data = abi.encodeFunctionData("transferWithMemo", [
        recipient,
        20_000,
        utils.id("oncyber:game-tip:v1:" + id),
    ]);
    const tx = {
        chainId: utils.hexValue(CHAIN),
        hash,
        blockHash,
        from: sender,
        to: TOKEN,
        input: data,
        value: "0x0",
    };
    const transfer = {
        address: TOKEN,
        ...abi.encodeEventLog(abi.getEvent("Transfer"), [
            sender,
            recipient,
            20_000,
        ]),
    };
    const receipt = {
        transactionHash: hash,
        blockHash,
        status: "0x1",
        from: sender,
        to: TOKEN,
        logs: [transfer],
    };
    const read = jest
        .spyOn(rpc, "send")
        .mockImplementation(async (method, params) => {
            if (method === "eth_chainId") return utils.hexValue(CHAIN);
            if (method === "eth_getTransactionByHash" && params[0] === hash)
                return tx;
            if (method === "eth_getTransactionReceipt" && params[0] === hash)
                return receipt;
            throw Error("unexpected RPC method");
        });
    const balance = jest
        .spyOn(rpc, "call")
        .mockResolvedValue(
            utils.defaultAbiCoder.encode(["uint256"], [1_005_000])
        );
    const wait = jest
        .spyOn(rpc, "waitForTransaction")
        .mockResolvedValue({ status: 1 } as providers.TransactionReceipt);
    const payer = {
        address: sender,
        send: jest.fn(async () => hash),
        dispose: jest.fn(),
    };
    const controller = new AbortController();
    const pay = () =>
        transferTestTip(payer, recipient, cents, id, controller.signal);
    const verify = () => verifyTestTip(hash, sender, recipient, cents, id);
    return {
        id,
        data,
        tx,
        receipt,
        transfer,
        read,
        balance,
        wait,
        payer,
        controller,
        pay,
        verify,
    };
}
afterEach(() => jest.restoreAllMocks());

test("one exact direct tip on Moderato, no approval, even with a second click", async () => {
    const { pay, data, read, wait, payer, controller } = setup();
    expect(await readTestBalance(sender)).toBe(100);
    const results = await Promise.allSettled([pay(), pay()]);
    expect(results.filter((item) => item.status === "fulfilled")).toEqual([
        { status: "fulfilled", value: hash },
    ]);
    expect(payer.send).toHaveBeenCalledTimes(1);
    expect(payer.send).toHaveBeenCalledWith(data, controller.signal);
    expect(wait).toHaveBeenCalledWith(hash, 1, 60000);
    expect(
        read.mock.calls.every(([method]) =>
            [
                "eth_chainId",
                "eth_getTransactionByHash",
                "eth_getTransactionReceipt",
            ].includes(method)
        )
    ).toBe(true);
});

test("an invalid destination, chain, amount, order, insufficient balance or cancellation cannot send", async () => {
    const { pay, read, payer, controller, id, balance } = setup();
    const send = (to: string, amount: number, order: string) =>
        transferTestTip(payer, to, amount, order, controller.signal);
    for (const amount of [0, -1, 0.5, 101, Infinity, NaN])
        await expect(send(recipient, amount, id)).rejects.toThrow();
    for (const to of [sender, TOKEN, "0x" + "0".repeat(40), "invalid"])
        await expect(send(to, cents, id)).rejects.toThrow();
    await expect(send(recipient, cents, "other")).rejects.toThrow();
    const external = { ...payer, external: true };
    await expect(
        transferTestTip(external, recipient, cents, id, controller.signal)
    ).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
    read.mockResolvedValueOnce("0x1");
    await expect(pay()).rejects.toThrow();
    balance.mockResolvedValueOnce(
        utils.defaultAbiCoder.encode(["uint256"], [19999])
    );
    await expect(pay()).rejects.toThrow();
    balance.mockImplementationOnce(async () => {
        controller.abort();
        return utils.defaultAbiCoder.encode(["uint256"], [1000000]);
    });
    await expect(pay()).rejects.toThrow();
    expect(payer.send).not.toHaveBeenCalled();
});

test("never retry when the submitted payment cannot be confirmed", async () => {
    const { pay, payer, wait } = setup();
    wait.mockRejectedValueOnce(Error("timeout"));
    await expect(pay()).rejects.toThrow(/unconfirmed/);
    await expect(pay()).rejects.toThrow();
    expect(payer.send).toHaveBeenCalledTimes(1);
});

test("server receipt verification independently checks call, memo, sender, destination, chain and transfer", async () => {
    const { verify, id, read, tx, receipt, transfer } = setup();
    expect(await verify()).toBe(true);
    expect(
        await verifyTestTip(hash, sender, recipient, cents, randomUUID())
    ).toBe(false);
    expect(await verifyTestTip(hash, recipient, sender, cents, id)).toBe(false);
    expect(await verifyTestTip(hash, sender, recipient, cents + 1, id)).toBe(
        false
    );
    for (const invalid of [
        { hash: blockHash },
        { blockHash: hash },
        { input: "0x" },
        { to: recipient },
        { from: recipient },
        { chainId: "0x1" },
        { value: "0x1" },
    ]) {
        const original = { ...tx };
        Object.assign(tx, invalid);
        expect(await verify()).toBe(false);
        Object.assign(tx, original);
    }
    for (const invalid of [
        { transactionHash: blockHash },
        { status: "0x0" },
        { to: recipient },
        { from: recipient },
        { logs: [] },
        { logs: [{ ...transfer, address: recipient }] },
        { logs: [{ ...transfer, removed: true }] },
        { logs: [{ ...transfer, data: utils.hexZeroPad("0x01", 32) }] },
    ]) {
        const original = { ...receipt };
        Object.assign(receipt, invalid);
        expect(await verify()).toBe(false);
        Object.assign(receipt, original);
    }
    const call = { to: TOKEN, data: tx.input, value: "0x0" };
    const envelope = Object.assign(tx, {
        calls: [call],
        authorizationList: [] as string[],
    });
    expect(await verify()).toBe(true);
    envelope.calls.push(call);
    expect(await verify()).toBe(false);
    envelope.calls.pop();
    envelope.authorizationList.push("delegation");
    expect(await verify()).toBe(false);
    envelope.authorizationList.pop();
    read.mockRejectedValueOnce(Error("offline"));
    expect(await verify()).toBe(false);
    expect(await verify()).toBe(true);
});
