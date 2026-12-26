/** @jest-environment node */
import { utils } from "ethers";
import { createPublicClient } from "viem";
import { OBSERVATIONS, observeData, readBirds } from "../../../birdwatch/birds";
import { birdPayments } from "./birdPayment";

jest.mock("viem", () => ({ createPublicClient: jest.fn(), http: jest.fn() }));
jest.mock("viem/chains", () => ({ mainnet: { id: 1 } }));
jest.mock("../../../birdwatch/birds", () => ({
    ...jest.requireActual("../../../birdwatch/birds"),
    observeData: jest.fn(),
    readBirds: jest.fn(),
}));

const sighting = {
    sanctuary: 2,
    bird: 4,
    name: "Robin",
    place: "Park",
    block: 300,
    fee: 441_540_000_000_000n,
};
const data =
    "0xca749478" +
    "2".padStart(64, "0") +
    "4".padStart(64, "0") +
    sighting.fee.toString(16).padStart(64, "0");
const time = 1_900_000_000;
const maxFeePerGas = 2_000_000_000n;
const maxPriorityFeePerGas = 500_000_000n;
const gas = 120_000n * maxFeePerGas;
const balance = sighting.fee + gas;
// Public, offline test vector only. No account provider or live wallet.
const key = new utils.SigningKey(utils.hexZeroPad("0x01", 32));
const owner = utils.computeAddress(key.publicKey);
function signed({ from: _, ...request }, signer = key) {
    const bytes = utils.serializeTransaction(request);
    return utils.serializeTransaction(
        request,
        signer.signDigest(utils.keccak256(bytes))
    ) as `0x${string}`;
}
function fixture() {
    const rpc = {
        getChainId: jest.fn().mockResolvedValue(1),
        getCode: jest.fn().mockResolvedValue(undefined),
        getBalance: jest.fn().mockResolvedValue(balance),
        getTransactionCount: jest.fn().mockResolvedValue(3),
        estimateFeesPerGas: jest
            .fn()
            .mockResolvedValue({ maxFeePerGas, maxPriorityFeePerGas }),
        estimateGas: jest.fn().mockResolvedValue(100_000n),
        call: jest.fn().mockResolvedValue({ data: undefined }),
        sendRawTransaction: jest.fn(async ({ serializedTransaction }) =>
            utils.keccak256(serializedTransaction)
        ),
        getTransaction: jest.fn().mockRejectedValue(Error("not found")),
    };
    (createPublicClient as jest.Mock).mockReturnValue(rpc);
    const client = birdPayments(owner);
    const abort = new AbortController();
    const quote = () => client.quote(sighting, abort.signal);
    const sign = jest.fn(async (request) => signed(request));
    const before = jest.fn();
    const check = jest.fn();
    const identify = jest.fn().mockResolvedValue(undefined);
    const submit = (q, until?: number) =>
        client.observe(q, abort.signal, check, sign, before, identify, until);
    return { rpc, client, abort, quote, sign, before, check, identify, submit };
}
beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(time * 1000);
    (readBirds as jest.Mock).mockResolvedValue([{ ...sighting }]);
    (observeData as jest.Mock).mockImplementation(
        jest.requireActual("../../../birdwatch/birds").observeData
    );
});
afterEach(() => jest.restoreAllMocks());

test("one exact Ethereum call is simulated, signed as the game wallet, verified and journaled before broadcast", async () => {
    const { rpc, quote, submit, sign, before } = fixture();
    const q = await quote();
    expect(q).toEqual({ owner, sighting, balance, gas, expires: time + 45 });
    expect(Object.isFrozen(q)).toBe(true);
    expect(Object.isFrozen(q.sighting)).toBe(true);
    expect(sign).not.toHaveBeenCalled();
    expect(rpc.estimateGas.mock.calls[0][0].stateOverride).toBeUndefined();
    (readBirds as jest.Mock).mockResolvedValue([{ ...sighting, block: 301 }]);
    const result = await submit(q);
    const fields = {
        to: OBSERVATIONS,
        data,
        value: sighting.fee,
        nonce: 3,
        maxFeePerGas,
        maxPriorityFeePerGas,
    };
    const request = {
        ...fields,
        type: 2,
        chainId: 1,
        gasLimit: 120_000n,
        from: owner,
    };
    expect(sign).toHaveBeenCalledWith(request);
    expect(rpc.call).toHaveBeenCalledTimes(2);
    expect(rpc.call).toHaveBeenCalledWith({
        ...fields,
        gas: 120_000n,
        account: owner,
        blockTag: "pending",
        batch: false,
    });
    const serializedTransaction = signed(request);
    expect(result).toEqual({
        address: owner,
        transaction: utils.keccak256(serializedTransaction),
    });
    expect(before).toHaveBeenCalledWith(result);
    expect(before.mock.invocationCallOrder[0]).toBeLessThan(
        rpc.sendRawTransaction.mock.invocationCallOrder[0]
    );
    expect(rpc.sendRawTransaction).toHaveBeenCalledWith({
        serializedTransaction,
    });
    await expect(submit(q)).rejects.toThrow("invalid");
    expect(sign).toHaveBeenCalledTimes(1);
});

test("unfunded estimates change the simulated balance only on eth_estimateGas and cannot authorize an unfunded call", async () => {
    const { rpc, quote, submit, sign, before } = fixture();
    rpc.getBalance.mockResolvedValue(0n);
    const q = await quote();
    expect(q.balance).toBe(0n);
    expect(q.gas).toBe(gas);
    expect(rpc.estimateGas).toHaveBeenCalledWith(
        expect.objectContaining({
            account: owner,
            to: OBSERVATIONS,
            data,
            value: sighting.fee,
            stateOverride: [{ address: owner, balance: expect.any(BigInt) }],
        })
    );
    rpc.getBalance.mockResolvedValue(balance - 1n);
    await expect(submit(q)).rejects.toThrow("funds");
    expect(rpc.call).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
    expect(before).not.toHaveBeenCalled();
    expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
});

test("a missing block or changed observation fee cannot start a quote", async () => {
    const { client, abort, rpc } = fixture();
    for (const change of [{ block: 0 }, { fee: 0n }])
        await expect(
            client.quote({ ...sighting, ...change }, abort.signal)
        ).rejects.toThrow("expired");
    expect(rpc.estimateGas).not.toHaveBeenCalled();
});

test("copies, superseded and cross-session quotes cannot be submitted", async () => {
    const { quote, submit, sign } = fixture();
    const first = await quote(),
        current = await quote();
    const foreign = await fixture().quote();
    for (const q of [
        first,
        foreign,
        Object.freeze({ ...current }),
        { ...current, gas: 0n },
    ])
        await expect(submit(q)).rejects.toThrow("invalid");
    jest.spyOn(Date, "now").mockReturnValue((time + 45) * 1000);
    await expect(submit(current)).rejects.toThrow("expired");
    expect(sign).not.toHaveBeenCalled();
});

test.each([
    "chain",
    "account",
    "code",
    "negative fee",
    "large estimate",
    "aborted",
])("refuses a quote on invalid %s", async (scenario) => {
    const { rpc, quote, abort, sign } = fixture();
    if (scenario === "chain") rpc.getChainId.mockResolvedValue(4217);
    if (scenario === "account") rpc.getCode.mockResolvedValue("0xef0100");
    if (scenario === "code")
        (readBirds as jest.Mock).mockRejectedValue(Error("unverified"));
    if (scenario === "negative fee")
        rpc.estimateFeesPerGas.mockResolvedValue({
            maxFeePerGas: -1n,
            maxPriorityFeePerGas,
        });
    if (scenario === "large estimate")
        rpc.estimateGas.mockResolvedValue(2_000_000n);
    if (scenario === "aborted") abort.abort();
    await expect(quote()).rejects.toThrow();
    expect(sign).not.toHaveBeenCalled();
    expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
});

test.each([
    { bird: 5 },
    { sanctuary: 3 },
    { place: "Different" },
    { name: "Changed" },
    { block: 299 },
    { fee: sighting.fee + 1n },
])("does not sign if the sighting changed (%p)", async (change) => {
    const { quote, submit, sign } = fixture();
    const q = await quote();
    (readBirds as jest.Mock).mockResolvedValue([{ ...sighting, ...change }]);
    await expect(submit(q)).rejects.toThrow("expired");
    expect(sign).not.toHaveBeenCalled();
});

test.each([
    "expired",
    "unavailable",
    "reverted",
    "new nonce",
    "different call",
])("stops before signing when preflight is %s", async (scenario) => {
    const { rpc, quote, submit, sign, check } = fixture();
    const q = await quote();
    if (scenario === "expired")
        jest.spyOn(Date, "now").mockReturnValue((time + 45) * 1000);
    if (scenario === "unavailable")
        check.mockImplementation(() => {
            throw Error("cancelled");
        });
    if (scenario === "reverted") rpc.call.mockRejectedValue(Error("reverted"));
    if (scenario === "new nonce") rpc.getTransactionCount.mockResolvedValue(4);
    if (scenario === "different call")
        (observeData as jest.Mock).mockReturnValue("0x1234");
    await expect(submit(q)).rejects.toThrow();
    expect(sign).not.toHaveBeenCalled();
    expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
});

test.each([
    { value: sighting.fee + 1n },
    { to: owner },
    { data: "0x1234" },
    { chainId: 4217 },
    { nonce: 2 },
    { gasLimit: 120_001n },
    { maxFeePerGas: maxFeePerGas + 1n },
    { maxPriorityFeePerGas: 0n },
    { accessList: [{ address: owner, storageKeys: [] }] },
])("rejects bytes that alter any signed field (%p)", async (change) => {
    const { rpc, quote, submit, sign, before } = fixture();
    sign.mockImplementationOnce(async (req) =>
        signed(Object.assign(req, change))
    );
    await expect(submit(await quote())).rejects.toThrow("invalid");
    expect(before).not.toHaveBeenCalled();
    expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
});

test.each([
    "account",
    "expired",
    "aborted",
    "fee changed",
    "reverted",
    "journal",
])("prevents broadcast after signature on %s", async (scenario) => {
    const { rpc, quote, submit, abort, sign, before } = fixture();
    const q = await quote();
    sign.mockImplementationOnce(async (req) => {
        if (scenario === "account")
            return signed(
                req,
                new utils.SigningKey(utils.hexZeroPad("0x02", 32))
            );
        if (scenario === "expired")
            jest.spyOn(Date, "now").mockReturnValue((time + 46) * 1000);
        if (scenario === "aborted") abort.abort();
        if (scenario === "fee changed")
            (readBirds as jest.Mock).mockResolvedValue([
                { ...sighting, fee: sighting.fee + 1n },
            ]);
        if (scenario === "reverted")
            rpc.call.mockRejectedValue(Error("reverted"));
        if (scenario === "journal")
            before.mockImplementation(() => {
                throw Error("storage");
            });
        return signed(req);
    });
    await expect(submit(q)).rejects.toThrow();
    expect(before).toHaveBeenCalledTimes(scenario === "journal" ? 1 : 0);
    expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
});

test("the fee leaves room for Ethereum's base fee to double", async () => {
    await fixture().quote();
    expect((createPublicClient as jest.Mock).mock.calls[0][0].chain).toEqual({
        id: 1,
        fees: { baseFeeMultiplier: 2 },
    });
});

test("only an approved follow-up may outlast the price, up to its own deadline", async () => {
    const { rpc, quote, submit, sign } = fixture();
    const first = await quote();
    jest.spyOn(Date, "now").mockReturnValue((time + 45 + 119) * 1000);
    await expect(submit(first, first.expires + 120)).resolves.toMatchObject({
        address: owner,
    });
    jest.spyOn(Date, "now").mockReturnValue(time * 1000);
    const second = await quote();
    jest.spyOn(Date, "now").mockReturnValue((time + 45 + 120) * 1000);
    await expect(submit(second, second.expires + 120)).rejects.toThrow(
        "expired"
    );
    expect(sign).toHaveBeenCalledTimes(1);
    expect(rpc.sendRawTransaction).toHaveBeenCalledTimes(1);
});

describe("a broadcast whose answer got lost", () => {
    const real = setTimeout;
    beforeEach(() => {
        jest.spyOn(global, "setTimeout").mockImplementation(((
            work: () => void
        ) => real(work, 0)) as typeof setTimeout);
    });

    test("is over once Ethereum knows the payment", async () => {
        const { rpc, quote, submit, before } = fixture();
        const q = await quote();
        rpc.sendRawTransaction.mockRejectedValueOnce(Error("timeout"));
        rpc.getTransaction.mockResolvedValueOnce({});
        const sent = await submit(q);
        expect(before).toHaveBeenCalledWith(sent);
        expect(rpc.getTransaction).toHaveBeenCalledWith({
            hash: sent.transaction,
        });
        expect(rpc.sendRawTransaction).toHaveBeenCalledTimes(1);
    });

    test("hands over the same bytes again, never a new signature", async () => {
        const { rpc, quote, submit, sign, before } = fixture();
        const q = await quote();
        rpc.sendRawTransaction
            .mockRejectedValueOnce(Error("429"))
            .mockRejectedValueOnce(TypeError("Failed to fetch"));
        await expect(submit(q)).resolves.toMatchObject({ address: owner });
        const [first, second, third] = rpc.sendRawTransaction.mock.calls;
        expect(second).toEqual(first);
        expect(third).toEqual(first);
        expect(sign).toHaveBeenCalledTimes(1);
        expect(before).toHaveBeenCalledTimes(1);
    });

    test("stays unconfirmed when nobody will take it", async () => {
        const { rpc, quote, submit, before } = fixture();
        const q = await quote();
        rpc.sendRawTransaction.mockRejectedValue(Error("refused"));
        await expect(submit(q)).rejects.toThrow("unconfirmed");
        expect(rpc.sendRawTransaction).toHaveBeenCalledTimes(3);
        expect(before).toHaveBeenCalledTimes(1);
    });
});

test("an ambiguous result retains the computed hash and never retries", async () => {
    const { rpc, quote, submit, before } = fixture();
    const q = await quote();
    rpc.sendRawTransaction.mockResolvedValue("0x" + "ff".repeat(32));
    await expect(submit(q)).rejects.toThrow("unconfirmed");
    await expect(submit(q)).rejects.toThrow("invalid");
    expect(before).toHaveBeenCalledWith({
        address: owner,
        transaction: expect.stringMatching(/^0x[a-f0-9]{64}$/),
    });
    expect(rpc.sendRawTransaction).toHaveBeenCalledTimes(1);
});

test("who is paying is asked beside both reads of the chain", async () => {
    const { rpc, quote, submit, sign, identify } = fixture();
    const q = await quote();
    rpc.getBalance.mockClear();
    let answer: () => void;
    identify.mockImplementationOnce(
        () => new Promise<void>((resolve) => (answer = resolve))
    );
    const observing = submit(q);
    await new Promise(setImmediate);
    // The chain has answered, the server hasn't. Nothing is signed yet.
    expect(rpc.getBalance).toHaveBeenCalledTimes(1);
    expect(sign).not.toHaveBeenCalled();
    answer();
    await observing;
    expect(identify).toHaveBeenCalledTimes(2);
    expect(identify.mock.invocationCallOrder[1]).toBeGreaterThan(
        sign.mock.invocationCallOrder[0]
    );
    expect(identify.mock.invocationCallOrder[1]).toBeLessThan(
        rpc.sendRawTransaction.mock.invocationCallOrder[0]
    );
});

test.each(["before", "after"])(
    "a different answer about who is paying %s the signature stops the broadcast",
    async (when) => {
        const { rpc, quote, submit, sign, before, identify } = fixture();
        const q = await quote();
        if (when === "after") identify.mockResolvedValueOnce(undefined);
        identify.mockRejectedValueOnce(Error("account"));
        await expect(submit(q)).rejects.toThrow("account");
        expect(sign).toHaveBeenCalledTimes(when === "after" ? 1 : 0);
        expect(before).not.toHaveBeenCalled();
        expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
    }
);
