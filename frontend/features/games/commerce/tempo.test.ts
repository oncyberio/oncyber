/** @jest-environment node */
import { BigNumber, constants, providers, utils } from "ethers";
import { confirmsPayment, openWorldWallet } from "./tempo";

const token = "0x20c0000000000000000000000000000000000001";
const owner = utils.getAddress("0x" + "a".repeat(40));
const recipient = utils.getAddress("0x" + "b".repeat(40));
const events = new utils.Interface([
    "event Transfer(address indexed from,address indexed to,uint256 amount)",
    "event Approval(address indexed from,address indexed to,uint256 amount)",
]);

function log(event = "Transfer", amount = 20000) {
    return {
        address: token,
        ...events.encodeEventLog(events.getEvent(event), [
            owner,
            recipient,
            amount,
        ]),
    };
}

test("only the exact AlphaUSD transfer confirms a two-cent drink", () => {
    const paid = log();
    const unrelated = [
        log("Approval"),
        log("Transfer", 19999),
        log("Transfer", 20001),
        { ...paid, address: recipient },
    ];
    expect(confirmsPayment([], owner, recipient, 2)).toBe(false);
    expect(confirmsPayment(unrelated, owner, recipient, 2)).toBe(false);
    expect(confirmsPayment([paid], recipient, recipient, 2)).toBe(false);
    expect(confirmsPayment([paid], owner, owner, 2)).toBe(false);
    expect(confirmsPayment([...unrelated, paid], owner, recipient, 2)).toBe(
        true
    );
});

afterEach(() => jest.restoreAllMocks());

test("an external allowance cannot raise a visit's limit, even by one base unit", async () => {
    // Exercise real wallet signing with an in-process RPC stand-in. No network.
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const calls = new utils.Interface([
        "function balanceOf(address) view returns (uint256)",
        "function allowance(address,address) view returns (uint256)",
        "function approve(address,uint256) returns (bool)",
    ]);
    let allowance = constants.Zero;
    jest.spyOn(rpc, "send").mockResolvedValue(utils.hexValue(42431));
    jest.spyOn(rpc, "call").mockImplementation(async (tx) => {
        const input = calls.parseTransaction({ data: String(tx.data) });
        return calls.encodeFunctionResult(input.name, [
            input.name === "balanceOf" ? 1000000 : allowance,
        ]);
    });
    jest.spyOn(rpc, "getGasPrice").mockResolvedValue(BigNumber.from(1));
    jest.spyOn(rpc, "estimateGas").mockResolvedValue(BigNumber.from(80000));
    jest.spyOn(rpc, "getTransactionCount").mockResolvedValue(0);
    const visit = new AbortController();
    const wallet = await openWorldWallet(
        { recipient, products: { lemonade: { name: "Lemonade", cents: 2 } } },
        false,
        visit.signal,
        jest.fn()
    );
    const broadcast = jest
        .spyOn(rpc, "sendTransaction")
        .mockImplementation(async (raw) => {
            const tx = utils.parseTransaction(await raw);
            const approval = calls.parseTransaction(tx);
            expect(tx.from).toBe(wallet.address);
            expect(tx.to.toLowerCase()).toBe(token);
            expect(tx.value.isZero()).toBe(true);
            expect(tx.chainId).toBe(42431);
            expect(approval.name).toBe("approve");
            expect(approval.args[0]).toBe(wallet.spender);
            expect(approval.args[0]).not.toBe(recipient);
            allowance = approval.args[1];
            return { hash: tx.hash } as providers.TransactionResponse;
        });
    jest.spyOn(rpc, "waitForTransaction").mockResolvedValue({
        status: 1,
        to: token,
        from: wallet.address,
    } as providers.TransactionReceipt);

    await expect(wallet.charge("lemonade", "unapproved")).rejects.toThrow();
    await expect(wallet.allow(101)).rejects.toThrow();
    expect(broadcast).not.toHaveBeenCalled();
    await wallet.allow(10);
    expect(allowance.toNumber()).toBe(100000);
    allowance = allowance.add(1);
    expect(await wallet.read()).toMatchObject({
        remaining: 0,
        unexpectedApproval: true,
    });
    allowance = constants.MaxUint256;
    expect(await wallet.read()).toMatchObject({
        remaining: 0,
        unexpectedApproval: true,
    });
    await expect(wallet.charge("lemonade", "blocked")).rejects.toThrow();
    await expect(wallet.allow(10)).rejects.toThrow();
    expect(broadcast).toHaveBeenCalledTimes(1);
    await wallet.allow(0);
    expect(allowance.isZero()).toBe(true);
    visit.abort();
});
