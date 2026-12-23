/** @jest-environment node */
// Jest 27 resolves this unused Relay import to source TS in ox.
jest.mock("ox/tempo/VirtualAddress", () => ({}), { virtual: true });
import { Transaction } from "viem/tempo";
import { createPublicClient, keccak256, type Hex } from "viem";
import { privateKeyToAccount, sign } from "viem/accounts";
import { randomBytes } from "crypto";
jest.mock("viem", () => ({
    ...jest.requireActual("viem"),
    createPublicClient: jest.fn(),
}));
import {
    checkedEnvelope,
    embeddedTerms,
    sendEmbedded,
    sendEmbeddedRelay,
} from "./embeddedPayment";
import { OUSD, PRICE, RECIPIENT } from "../../mainnet/terms";
import { DEPOSITORY, type RelayQuote } from "../../mainnet/relayOrder";

const mockIssued = new WeakSet();
jest.mock("../../mainnet/relayOrder", () => ({
    DEPOSITORY: "0x4cd00e387622c35bddb9b4c962c136462338bc31",
    isRelayQuote: (quote: unknown) => mockIssued.has(quote as object),
}));

const owner = "0x" + "33".repeat(20);
const memo = "0x" + "44".repeat(32);
const to = "0x" + "55".repeat(20);
const now = () => Math.floor(Date.now() / 1000);

function relayFixture(changes: Partial<RelayQuote> = {}) {
    const payer = changes.owner ?? "0x" + "11".repeat(20);
    const quote: RelayQuote = Object.freeze({
        owner: payer,
        recipient: payer,
        destination: 1,
        output: 800_000_000_000_000n,
        units: 2_021_440n,
        fee: 5_000n,
        expires: now() + 30,
        orderId:
            "0x57a33bea6d2f940c1e1107e89ae543c0828c0bb73191b30840e87c372bf76156",
        requestId:
            "0x17980563829816541259565370f332490410dddcb7d22ae3aeb81e193191f58e",
        ...changes,
    });
    mockIssued.add(quote);
    const rpc = {
        getChainId: jest.fn().mockResolvedValue(4217),
        getCode: jest.fn().mockResolvedValue("0x60016002"),
        readContract: jest.fn(async ({ functionName }) =>
            functionName === "allowance" ? 0n : quote.units + 5000n
        ),
        getGasPrice: jest.fn().mockResolvedValue(10_000_000_000n),
        getTransactionCount: jest.fn().mockResolvedValue(2),
        estimateGas: jest.fn().mockResolvedValue(248_976n),
        call: jest.fn().mockResolvedValue({ data: undefined }),
        sendRawTransaction: jest.fn(async ({ serializedTransaction }) =>
            keccak256(serializedTransaction)
        ),
    };
    (createPublicClient as jest.Mock).mockReturnValue(rpc);
    const check = jest.fn(),
        before = jest.fn(),
        signer = jest.fn().mockResolvedValue("0x00");
    const submit = () =>
        sendEmbeddedRelay(quote.owner, quote, check, signer, before);
    return { rpc, quote, signer, before, check, submit };
}

test("estimates, simulates and signs one exact approval and deposit in a single Tempo transaction", async () => {
    const { rpc, quote, signer, before, submit } = relayFixture();
    await expect(submit()).rejects.toThrow("invalid"); // fake signature
    expect(rpc.getCode).toHaveBeenCalledWith({
        address: DEPOSITORY,
        blockTag: "pending",
    });
    expect(rpc.readContract).toHaveBeenCalledWith(
        expect.objectContaining({
            address: OUSD,
            functionName: "allowance",
            args: [quote.owner, DEPOSITORY],
            blockTag: "pending",
        })
    );
    // Only the exact OUSD debit and order ID go into the source transaction.
    const calls = [
        {
            to: OUSD,
            data:
                "0x095ea7b3" +
                "0".repeat(24) +
                DEPOSITORY.slice(2) +
                "1ed840".padStart(64, "0"),
        },
        {
            to: DEPOSITORY,
            data:
                "0xe8017952" +
                "0".repeat(24) +
                quote.owner.slice(2) +
                "0".repeat(24) +
                OUSD.slice(2).toLowerCase() +
                "1ed840".padStart(64, "0") +
                quote.orderId.slice(2),
        },
    ];
    const fields = {
        calls,
        nonce: 2,
        feeToken: OUSD,
        validBefore: quote.expires,
    };
    const fees = { maxFeePerGas: 20_000_000_000n, maxPriorityFeePerGas: 0n };
    const batch = {
        ...fields,
        account: quote.owner,
        type: "tempo",
        blockTag: "pending",
    };
    expect(rpc.estimateGas).toHaveBeenCalledWith(
        expect.objectContaining(batch)
    );
    expect(rpc.call).toHaveBeenCalledWith(
        expect.objectContaining({ ...batch, ...fees, gas: 250_000n })
    );
    expect(signer).toHaveBeenCalledWith({
        ...fields,
        ...fees,
        from: quote.owner,
        type: 118,
        chainId: 4217,
        gasLimit: 250_000n,
    });
    expect(before).not.toHaveBeenCalled();
    expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
});

test("Relay refuses forged terms, an invalid allowance, missing code, insufficient funds or reverting batches before signing", async () => {
    const { rpc, quote, check, signer, before, submit } = relayFixture();
    await expect(
        sendEmbeddedRelay(
            quote.owner,
            Object.freeze({ ...quote }),
            check,
            signer,
            before
        )
    ).rejects.toThrow("invalid");
    await expect(
        sendEmbeddedRelay(owner, quote, check, signer, before)
    ).rejects.toThrow("invalid");
    rpc.getChainId.mockResolvedValueOnce(42431);
    await expect(submit()).rejects.toThrow("network");
    for (const code of [undefined, "0x", "0x00"]) {
        rpc.getCode.mockResolvedValueOnce(code);
        await expect(submit()).rejects.toThrow("account");
    }
    rpc.readContract.mockResolvedValueOnce(1n);
    await expect(submit()).rejects.toThrow("account");
    rpc.readContract
        .mockResolvedValueOnce(0n)
        .mockResolvedValueOnce(quote.units + 4999n);
    await expect(submit()).rejects.toMatchObject({
        message: "funds",
        notSubmitted: true,
    });
    rpc.estimateGas.mockResolvedValueOnce(248_977n);
    await expect(submit()).rejects.toMatchObject({
        message: "fee",
        notSubmitted: true,
    });
    rpc.call.mockRejectedValueOnce(Error("reverted"));
    await expect(submit()).rejects.toThrow("reverted");
    expect(signer).not.toHaveBeenCalled();
    expect(before).not.toHaveBeenCalled();
    expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
});

test.each([
    { units: 0n },
    { units: 15_000_000n },
    { fee: 5001n },
    { orderId: "0x01" },
    { requestId: "bad" },
    { expires: 1 },
])("rejects malformed Relay quote %p", async (change) => {
    const { rpc, signer, submit } = relayFixture(change);
    await expect(submit()).rejects.toThrow();
    expect(rpc.getChainId).not.toHaveBeenCalled();
    expect(signer).not.toHaveBeenCalled();
});

test.each(["ok", "tamper", "expired", "cancelled", "lost response"])(
    "a Relay payment checks signed bytes and records the local hash before broadcast (%s)",
    async (scenario) => {
        // An ephemeral test signature. Every RPC and the wallet hook are mocked.
        const privateKey = ("0x" + randomBytes(32).toString("hex")) as Hex;
        const { address } = privateKeyToAccount(privateKey);
        const { rpc, signer, check, submit, before } = relayFixture({
            owner: address,
        });
        let raw: Hex;
        signer.mockImplementation(async ({ gasLimit, type: _, ...request }) => {
            if (scenario === "tamper") request.calls[0].data = "0x1234";
            const tx = { ...request, type: "tempo", gas: gasLimit };
            const signature = await sign({
                hash: keccak256(await Transaction.serialize(tx)),
                privateKey,
            });
            raw = await Transaction.serialize(tx, signature);
            if (scenario === "expired")
                check.mockImplementation(() => {
                    throw Error("expired");
                });
            return raw;
        });
        if (scenario === "cancelled")
            before.mockImplementation(() => {
                throw Error("cancelled");
            });
        if (scenario === "lost response")
            rpc.sendRawTransaction.mockRejectedValueOnce(Error("offline"));
        if (scenario === "ok")
            expect(await submit()).toEqual({
                address,
                transaction: keccak256(raw),
            });
        else await expect(submit()).rejects.toThrow();
        if (scenario === "tamper" || scenario === "expired")
            expect(before).not.toHaveBeenCalled();
        else
            expect(before).toHaveBeenCalledWith({
                address,
                transaction: keccak256(raw),
            });
        if (scenario === "ok" || scenario === "lost response") {
            expect(before.mock.invocationCallOrder[0]).toBeLessThan(
                rpc.sendRawTransaction.mock.invocationCallOrder[0]
            );
            expect(rpc.sendRawTransaction).toHaveBeenCalledTimes(1);
            expect(rpc.sendRawTransaction).toHaveBeenCalledWith({
                serializedTransaction: raw,
            });
        } else expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
    }
);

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
