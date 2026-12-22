/** @jest-environment node */
// Jest 27 resolves this unused Relay import to source TS in ox.
jest.mock("ox/tempo/VirtualAddress", () => ({}), { virtual: true });
import { Transaction } from "viem/tempo";
import { createPublicClient } from "viem";
jest.mock("viem", () => ({
    ...jest.requireActual("viem"),
    createPublicClient: jest.fn(),
}));
import {
    checkedEnvelope,
    embeddedTerms,
    sendEmbedded,
} from "./embeddedPayment";
import { OUSD, PRICE, RECIPIENT } from "../../mainnet/terms";

const owner = "0x" + "33".repeat(20);
const memo = "0x" + "44".repeat(32);
const to = "0x" + "55".repeat(20);
const now = () => Math.floor(Date.now() / 1000);

test("no caller-specified fields on lemonade, no mutable or invalid cashout", () => {
    expect(embeddedTerms(owner, memo)).toMatchObject({
        owner,
        to: RECIPIENT,
        units: PRICE,
        fee: 5000n,
        memo,
    });
    const quote = {
        owner,
        to,
        memo,
        units: 214n,
        fee: 400n,
        expires: now() + 30,
    };
    expect(() => embeddedTerms(owner, quote)).toThrow();
    expect(embeddedTerms(owner, Object.freeze(quote))).toEqual(quote);
    for (const changes of [
        { owner: to },
        { to: owner },
        { to: OUSD },
        { units: 0n },
        { fee: -1n },
        { memo: owner },
        { expires: now() },
        { expires: now() + 120 },
    ]) {
        expect(() =>
            embeddedTerms(owner, Object.freeze({ ...quote, ...changes }))
        ).toThrow();
    }
});

test("only the exact type 118 envelope can be submitted", async () => {
    // A fixed, expired test vector with no private key or wallet.
    const call = { to: OUSD, data: "0x1234" } as const;
    const input = {
        chainId: 4217,
        calls: [call] as const,
        nonce: 3,
        feeToken: OUSD,
        maxFeePerGas: 1200000000n,
        maxPriorityFeePerGas: 0n,
        validBefore: 1234567890,
    } as const;
    const raw = await Transaction.serialize(
        { ...input, type: "tempo", gas: 41000n },
        { type: "secp256k1", signature: { r: 1n, s: 2n, yParity: 0 } }
    );
    const expected = {
        ...input,
        type: 118,
        from: "0xb231c34462e59c77ddf39d59fe2664cb2a49526b",
        gasLimit: 41000n,
    } as const;
    await expect(checkedEnvelope(expected, raw)).resolves.toBe(raw);
    for (const change of [
        { chainId: 1 },
        { gasLimit: 41001n },
        { maxFeePerGas: 1199999999n },
        { validBefore: 1234567891 },
        { nonce: 4 },
    ])
        await expect(
            checkedEnvelope({ ...expected, ...change }, raw)
        ).rejects.toThrow();
    await expect(
        checkedEnvelope(
            { ...expected, calls: [{ ...call, data: "0x3456" }] },
            raw
        )
    ).rejects.toThrow();
    await expect(
        checkedEnvelope({ ...expected, from: OUSD }, raw)
    ).rejects.toThrow();
    await expect(checkedEnvelope(expected, "0x02")).rejects.toThrow();
});

test("cancellation before preparation cannot start a signing operation", async () => {
    const sign = jest.fn();
    await expect(
        sendEmbedded(
            embeddedTerms(owner, memo),
            () => {
                throw Error("cancelled");
            },
            sign
        )
    ).rejects.toThrow("cancelled");
    expect(sign).not.toHaveBeenCalled();
});

test("wrong chain, contract recipient, failed simulation, high fees or low funds stop before Privy", async () => {
    const rpc = {
        getChainId: jest.fn().mockResolvedValue(4217),
        getCode: jest.fn().mockResolvedValue("0x"),
        readContract: jest.fn().mockResolvedValue(1_000_000n),
        getGasPrice: jest.fn().mockResolvedValue(1_000_000_000n),
        getTransactionCount: jest.fn().mockResolvedValue(2),
        estimateContractGas: jest.fn().mockResolvedValue(40_000n),
        simulateContract: jest.fn().mockResolvedValue({}),
        sendRawTransaction: jest.fn(),
    };
    (createPublicClient as jest.Mock).mockReturnValue(rpc);
    const sign = jest.fn().mockResolvedValue("0xff");
    const attempt = () =>
        sendEmbedded(embeddedTerms(owner, memo), () => {}, sign);
    rpc.getChainId.mockResolvedValueOnce(42431);
    await expect(attempt()).rejects.toThrow("network");
    rpc.getCode.mockResolvedValueOnce("0x1234");
    await expect(attempt()).rejects.toThrow("account");
    rpc.simulateContract.mockRejectedValueOnce(Error("reverted"));
    await expect(attempt()).rejects.toThrow("reverted");
    // A high fee cannot be solved by funding, even with a full wallet.
    rpc.getGasPrice.mockResolvedValueOnce(100_000_000_000n);
    await expect(attempt()).rejects.toMatchObject({
        message: "fee",
        notSubmitted: true,
    });
    rpc.readContract.mockResolvedValueOnce(PRICE);
    await expect(attempt()).rejects.toMatchObject({
        message: "funds",
        notSubmitted: true,
    });
    expect(sign).not.toHaveBeenCalled();
    // Exactly the fee cap and a balance equal to the total are sufficient.
    rpc.estimateContractGas.mockResolvedValueOnce(248_976n);
    rpc.getGasPrice.mockResolvedValueOnce(10_000_000_000n);
    rpc.readContract.mockResolvedValueOnce(PRICE + 5000n);
    await expect(attempt()).rejects.toThrow("invalid");
    expect(sign).toHaveBeenCalledTimes(1);
    expect(sign).toHaveBeenCalledWith(
        expect.objectContaining({
            type: 118,
            chainId: 4217,
            from: owner,
            feeToken: OUSD,
            gasLimit: 250_000n,
            maxFeePerGas: 20_000_000_000n,
            calls: [{ to: OUSD, data: expect.stringMatching(/^0x95777d59/) }],
        })
    );
    expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
});
