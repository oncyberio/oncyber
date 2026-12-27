/** @jest-environment node */
// Jest 27 resolves this unused viem import to source TS in ox.
jest.mock("ox/tempo/VirtualAddress", () => ({}), { virtual: true });
import { Transaction } from "viem/tempo";
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, keccak256, parseSignature } from "viem";
jest.mock("viem", () => ({
    ...jest.requireActual("viem"),
    createPublicClient: jest.fn(),
}));
import {
    checkedEnvelope,
    embeddedTerms,
    sendEmbedded,
} from "./embeddedPayment";
import { OUSD, PHOTO_PRICE, PRICE, RECIPIENT } from "../../mainnet/terms";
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

test("a photo is paid for by its order, at its own fixed price", () => {
    const photo = { photo: memo, units: 1n, to: owner, fee: 1_000_000n };
    const terms = embeddedTerms(owner, photo);
    expect(terms).toEqual({
        owner,
        to: RECIPIENT,
        memo,
        units: PHOTO_PRICE,
        fee: 5000n,
        expires: terms.expires,
    });
    expect(terms.expires - now()).toBeLessThanOrEqual(30);
    for (const order of [undefined, "", owner, memo.slice(0, -1), [memo]])
        expect(() => embeddedTerms(owner, { photo: order as string })).toThrow(
            "invalid"
        );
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
        getBlock: jest.fn().mockResolvedValue({ timestamp: BigInt(now()) }),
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

describe("one round of checks, one signature, one call that brings the receipt", () => {
    // Public, offline test vector only. No account provider or live wallet.
    const key = privateKeyToAccount(`0x${"01".padStart(64, "0")}`);
    type Reviewed = Parameters<Parameters<typeof sendEmbedded>[2]>[0];
    async function signed(reviewed: Reviewed) {
        const { type: _, from: _from, gasLimit, ...fields } = reviewed;
        const request = { ...fields, type: "tempo", gas: gasLimit } as const;
        const bytes = await Transaction.serialize(request);
        const { r, s, yParity } = parseSignature(
            await key.sign({ hash: keccak256(bytes) })
        );
        return Transaction.serialize(request, {
            type: "secp256k1",
            signature: { r: BigInt(r), s: BigInt(s), yParity },
        });
    }

    /** Time that passes only once everything is waiting for it. */
    function clock() {
        let time = 0;
        const due: { at: number; go: () => void }[] = [];
        return {
            after: <T>(ms: number, value?: T) =>
                new Promise<T>((resolve) =>
                    due.push({ at: time + ms, go: () => resolve(value) })
                ),
            async until(work: Promise<unknown>) {
                let done = false;
                const end = () => (done = true);
                work.then(end, end);
                while (!done) {
                    await new Promise(setImmediate);
                    due.sort((a, b) => a.at - b.at);
                    if (done || !due.length) continue;
                    const next = due.shift();
                    time = next.at;
                    next.go();
                }
                return time;
            },
        };
    }

    /** `ahead` is how many seconds the chain's clock is ahead of this one. */
    function network(ahead = 0) {
        const time = clock();
        const read = (value: unknown) => jest.fn(() => time.after(100, value));
        const rpc = {
            getChainId: read(4217),
            getCode: read("0x"),
            readContract: read(1_000_000n),
            getGasPrice: read(1_000_000_000n),
            getTransactionCount: read(2),
            estimateContractGas: read(40_000n),
            simulateContract: read({}),
            getBlock: read({ timestamp: BigInt(now() + ahead) }),
            sendRawTransaction: jest.fn(async ({ serializedTransaction }) =>
                keccak256(serializedTransaction)
            ),
            sendRawTransactionSync: jest.fn(({ serializedTransaction }) =>
                time.after(600, {
                    status: "success",
                    transactionHash: keccak256(serializedTransaction),
                })
            ),
        };
        (createPublicClient as jest.Mock).mockReturnValue(rpc);
        const sign = jest.fn(async (request) => {
            await time.after(200);
            return signed(request);
        });
        const before = jest.fn();
        const pay = (cleared?: Promise<unknown>) =>
            sendEmbedded(
                embeddedTerms(key.address, memo),
                () => {},
                sign,
                before,
                cleared
            );
        return { time, rpc, sign, before, pay };
    }
    const refused = (code: number) => Object.assign(Error("rpc"), { code });

    test("a visitor waits for the slowest check, not for all of them in turn", async () => {
        const { time, rpc, before, pay } = network();
        const paying = pay(time.after(300));
        // 300 for the slowest check, 200 to sign, 600 to send and settle.
        expect(await time.until(paying)).toBe(1100);
        const { transaction, address, expires, receipt } = await paying;
        expect(address).toBe(key.address);
        expect(receipt).toEqual({
            status: "success",
            transactionHash: transaction,
        });
        // The hash is on record before the network can take the payment.
        expect(before.mock.calls).toEqual([
            [{ address, transaction, expires }],
        ]);
        expect(before.mock.invocationCallOrder[0]).toBeLessThan(
            rpc.sendRawTransactionSync.mock.invocationCallOrder[0]
        );
        expect(rpc.sendRawTransactionSync).toHaveBeenCalledTimes(1);
        expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
    });

    test.each([-90, 0, 90])(
        "the chain takes it for 30 seconds of its own time (its clock is %s seconds ahead)",
        async (ahead) => {
            const { time, sign, pay } = network(ahead);
            const paying = pay();
            await time.until(paying);
            const { expires } = await paying;
            expect(Math.abs(expires - (now() + ahead + 30))).toBeLessThan(3);
            expect(sign.mock.calls[0][0].validBefore).toBe(expires);
        }
    );

    test("reads are asked again when a connection drops, a payment is never sent twice", async () => {
        const { time, pay } = network();
        (createPublicClient as jest.Mock).mockClear();
        const paying = pay();
        await time.until(paying);
        const clients = (createPublicClient as jest.Mock).mock.calls.map(
            ([{ transport }]) => transport({}).config.retryCount
        );
        expect(clients).toEqual([1, 0]);
    });

    test("nothing is signed while who is paying or the limit is still open", async () => {
        const { time, rpc, sign, pay } = network();
        const refusal = time.after(400).then(() => {
            throw Error("limit");
        });
        const paying = pay(refusal);
        paying.catch(() => {});
        expect(await time.until(paying)).toBe(400);
        await expect(paying).rejects.toThrow("limit");
        expect(rpc.simulateContract).toHaveBeenCalledTimes(1);
        expect(sign).not.toHaveBeenCalled();
    });

    test("a failed read is reported once nothing is being set aside any more", async () => {
        const { time, rpc, sign, pay } = network();
        rpc.simulateContract.mockRejectedValueOnce(Error("reverted"));
        const held = jest.fn();
        const paying = pay(time.after(400).then(held));
        paying.catch(() => {});
        await time.until(paying);
        await expect(paying).rejects.toThrow("reverted");
        expect(held).toHaveBeenCalledTimes(1);
        expect(sign).not.toHaveBeenCalled();
    });

    test.each([-32601, -32004])(
        "a node without the one-call method (%s) gets an ordinary send",
        async (code) => {
            const { time, rpc, pay } = network();
            rpc.sendRawTransactionSync.mockRejectedValueOnce(refused(code));
            const paying = pay();
            await time.until(paying);
            const sent = await paying;
            expect(sent).not.toHaveProperty("receipt");
            expect(rpc.sendRawTransaction.mock.calls).toEqual(
                rpc.sendRawTransactionSync.mock.calls.map(
                    ([{ serializedTransaction }]) => [{ serializedTransaction }]
                )
            );
        }
    );

    test.each([4, 5, 6, -32000, undefined])(
        "after any other failure (%s) the payment may be on its way and is never sent again",
        async (code) => {
            const { time, rpc, before, pay } = network();
            rpc.sendRawTransactionSync.mockRejectedValueOnce(refused(code));
            const paying = pay();
            paying.catch(() => {});
            await time.until(paying);
            await expect(paying).rejects.toThrow("rpc");
            expect(before).toHaveBeenCalledTimes(1);
            expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
        }
    );

    test("a receipt for another payment is refused", async () => {
        const { time, rpc, pay } = network();
        rpc.sendRawTransactionSync.mockResolvedValueOnce({
            status: "success",
            transactionHash: `0x${"66".repeat(32)}`,
        });
        const paying = pay();
        paying.catch(() => {});
        await time.until(paying);
        await expect(paying).rejects.toThrow("unconfirmed");
        expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
    });

    test("a reply that stays away leaves the receipt to be looked up", async () => {
        const { time, rpc, pay } = network();
        const late = jest.spyOn(globalThis, "setTimeout");
        rpc.sendRawTransactionSync.mockReturnValueOnce(new Promise(() => {}));
        const paying = pay();
        for (let i = 0; i < 40; i++) {
            const step = time.after(20);
            await time.until(step);
        }
        const [[giveUp, ms]] = late.mock.calls;
        late.mockRestore();
        expect(ms).toBe(2500);
        (giveUp as () => void)();
        const sent = await paying;
        expect(sent).toEqual({
            address: key.address,
            transaction: expect.stringMatching(/^0x[0-9a-f]{64}$/),
            expires: expect.any(Number),
        });
        expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
    });
});

import { ORIGIN } from "../../mainnet/terms";
import { splitCredits } from "@features/world-builder/credits";

test("a one-time Studio purchase pins the pack, merchant, account and memo with no game allowance", () => {
    const env = process.env;
    const credits = {
        id: "id",
        payer: owner,
        recipient: RECIPIENT,
        origin: ORIGIN,
        memo,
        cents: 1000,
        startBlock: 12,
        createdAt: Date.now(),
        ...splitCredits(1000),
    };
    try {
        process.env = {
            ...env,
            NEXT_PUBLIC_STUDIO_CREDIT_CHECKOUT: "1",
            NEXT_PUBLIC_GAME_TEMPO_EMBEDDED: "1",
            NEXT_PUBLIC_GAME_TEMPO_ORIGIN: ORIGIN,
        };
        expect(embeddedTerms(owner, { credits })).toMatchObject({
            owner,
            to: RECIPIENT,
            memo,
            units: 10000000n,
            fee: 5000n,
        });
        for (const changed of [
            { payer: OUSD },
            { recipient: OUSD },
            { memo: "0x" },
            { hash: memo },
            { feeMicros: 0 },
            { creditMicros: 10000000 },
            { cents: 900 },
            { createdAt: 0 },
            { origin: "https://wrong.example" },
        ])
            expect(() =>
                embeddedTerms(owner, { credits: { ...credits, ...changed } })
            ).toThrow();
        process.env.NEXT_PUBLIC_STUDIO_CREDIT_CHECKOUT = "";
        expect(() => embeddedTerms(owner, { credits })).toThrow();
    } finally {
        process.env = env;
    }
});
