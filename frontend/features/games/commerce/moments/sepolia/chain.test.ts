/** @jest-environment node */
import { providers, utils, BigNumber } from "ethers";
import { chain, rateFromRound } from "./chain";
import {
    abi,
    creator,
    oncyber,
    tokenId,
    priceFor,
    split,
    typed,
} from "./postcard";
import { checkedPayment, sendParent } from "./payment";
import type { Config } from "./serverConfig";
const mockGet = jest.fn(),
    mockPolicy = jest.fn(),
    mockSign = jest.fn();
jest.mock("@privy-io/node", () => ({
    PrivyClient: class {
        policies() {
            return { get: mockPolicy };
        }
        wallets() {
            return {
                get: mockGet,
                ethereum: () => ({ signTypedData: mockSign }),
            };
        }
    },
}));
const contract = "0x" + "44".repeat(20),
    wallet = "0x" + "33".repeat(20);
const hash = utils.id("tx"),
    fixture = new utils.SigningKey(utils.hexZeroPad("0x01", 32));
const issuer = utils.computeAddress(fixture.publicKey);
const card = {
    wallet,
    recipient: wallet,
    priceWei: "1000000000000000",
    score: 51,
    cans: 2,
    nonce: utils.id("nonce"),
    photo: utils.id("photo"),
    uri: "ipfs://b" + "a".repeat(58),
    deadline: Math.floor(Date.now() / 1000) + 240,
};
const snap = typed(contract, card);
const signature = utils.joinSignature(
    fixture.signDigest(
        utils._TypedDataEncoder.hash(snap.domain, snap.types, snap.message)
    )
);
const cfg = {
    contract,
    issuer,
    issuerId: "issuer",
    policy: "policy",
    codeHash: utils.keccak256("0x1122"),
    rpc: "https://sepolia.invalid",
    prices: "https://index.invalid",
} as Config;
const capability = {
    issuer,
    contract,
    appId: "test",
    account: "test",
    method: "google" as const,
};
const quote = { card, signature, gasWei: "245000", rate: "200000000000" };
function offline() {
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const network = jest
        .spyOn(rpc, "send")
        .mockImplementation(async function () {
            return this.connection.url === cfg.rpc ? "0xaa36a7" : "0x1";
        });
    const code = jest.spyOn(rpc, "getCode").mockResolvedValue("0x1122");
    const read = jest.spyOn(rpc, "call").mockImplementation(async (tx) => {
        if (tx.to !== contract) {
            if (tx.data === "0x313ce567")
                return utils.defaultAbiCoder.encode(["uint8"], [8]);
            return utils.defaultAbiCoder.encode(
                ["uint80", "int256", "uint256", "uint256", "uint80"],
                [1, quote.rate, 1, Math.floor(Date.now() / 1000), 1]
            );
        }
        const f = abi.getFunction(String(tx.data).slice(0, 10));
        return abi.encodeFunctionResult(f, [
            { issuer, creator, oncyber, ownerOf: wallet, tokenURI: card.uri }[
                f.name
            ],
        ]);
    });
    const balance = jest
        .spyOn(rpc, "getBalance")
        .mockResolvedValue(utils.parseEther("2"));
    const estimate = jest
        .spyOn(rpc, "estimateGas")
        .mockResolvedValue(BigNumber.from(245000));
    jest.spyOn(rpc, "getGasPrice").mockResolvedValue(BigNumber.from(1));
    mockGet.mockResolvedValue({
        id: "issuer",
        chain_type: "ethereum",
        address: issuer,
        policy_ids: ["policy"],
    });
    mockPolicy.mockResolvedValue({
        id: "policy",
        chain_type: "ethereum",
        version: "1.0",
        rules: [
            {
                method: "eth_signTypedData_v4",
                action: "ALLOW",
                conditions: [
                    {
                        field_source: "ethereum_typed_data_domain",
                        field: "chainId",
                        operator: "eq",
                        value: "11155111",
                    },
                    {
                        field_source: "ethereum_typed_data_domain",
                        field: "verifyingContract",
                        operator: "eq",
                        value: contract,
                    },
                    {
                        field_source: "ethereum_typed_data_message",
                        field: "priceWei",
                        operator: "lte",
                        value: "20000000000000000",
                        typed_data: {
                            primary_type: "Postcard",
                            types: snap.types,
                        },
                    },
                ],
            },
        ],
    });
    mockSign.mockResolvedValue({ signature });
    return { network, code, read, balance, estimate, service: chain(cfg) };
}
afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
});
test("two dollars rounded by less than 50 wei with exact 98/2 shares", () => {
    for (const rate of ["200000000000", "140596197638", "323401295000"]) {
        const total = BigInt(priceFor(rate)),
            parts = split(total.toString());
        expect(total * BigInt(rate) >= 2n * 10n ** 26n).toBe(true);
        expect((total - 50n) * BigInt(rate) < 2n * 10n ** 26n).toBe(true);
        expect(BigInt(parts.oncyberWei) * 50n).toBe(total);
        expect(BigInt(parts.creatorWei) + BigInt(parts.oncyberWei)).toBe(total);
    }
    for (const bad of ["0", "-10", "100", "1e27"])
        expect(() => priceFor(bad)).toThrow();
    for (const round of [
        [1, quote.rate, 1, 1, 1],
        [2, quote.rate, 1, 7999, 1],
        [1, quote.rate, 1, 8001, 1],
    ])
        expect(() => rateFromRound(round, 8000)).toThrow();
});
test("an unfunded Privy authorizer signs only a Sepolia quote and never sends a transaction", async () => {
    const { service } = offline();
    await service.ready();
    expect(await service.quote(wallet)).toEqual({
        rate: quote.rate,
        priceWei: card.priceWei,
    });
    expect(await service.authorize(card)).toBe(signature);
    expect(mockSign).toHaveBeenCalledWith(
        "issuer",
        expect.objectContaining({
            caip2: "eip155:11155111",
            params: {
                typed_data: {
                    domain: snap.domain,
                    types: snap.types,
                    message: card,
                    primary_type: "Postcard",
                },
            },
        })
    );
    expect(await service.estimate(card, signature)).toBe("245000");
});
test("network, bytecode, policy, balance, fee and price are checked before paying", async () => {
    const { service, network, code, balance, estimate } = offline();
    network.mockResolvedValueOnce("0x1");
    await expect(service.ready()).rejects.toThrow();
    code.mockResolvedValueOnce("0x");
    await expect(service.ready()).rejects.toThrow();
    mockGet.mockResolvedValueOnce({
        chain_type: "ethereum",
        address: issuer,
        policy_ids: ["policy", "other"],
    });
    await expect(service.authorize(card)).rejects.toThrow();
    const changed = await mockPolicy();
    changed.rules[0].conditions[0].value = "1";
    await expect(service.authorize(card)).rejects.toThrow();
    changed.rules[0].conditions[0].value = "11155111";
    changed.rules.push({
        method: "eth_sendTransaction",
        action: "ALLOW",
        conditions: [],
    });
    await expect(service.authorize(card)).rejects.toThrow();
    expect(mockSign).not.toHaveBeenCalled();
    balance.mockResolvedValueOnce(BigNumber.from(0));
    await expect(service.quote(wallet)).rejects.toThrow();
    estimate.mockResolvedValueOnce(BigNumber.from(963283));
    await expect(service.estimate(card, signature)).resolves.toBe("963283");
    estimate.mockResolvedValueOnce(BigNumber.from(1500001));
    await expect(service.estimate(card, signature)).rejects.toThrow();
    for (const bad of [
        { rate: "220000000000" },
        { signature: "0x12" },
        { card: { ...card, cans: 25 } },
        { gasWei: "-12" },
    ])
        expect(() =>
            checkedPayment(capability, card, { ...quote, ...bad })
        ).toThrow();
});
test("an account switch or wrong chain never opens the payment request", async () => {
    const payment = checkedPayment(capability, card, quote);
    for (const [accounts, network] of [
        [[wallet], "0x1"],
        [[creator], "0xaa36a7"],
    ]) {
        const request = jest
            .fn()
            .mockResolvedValueOnce(accounts)
            .mockResolvedValueOnce(network);
        await expect(
            sendParent({ request }, payment, new AbortController().signal)
        ).rejects.toThrow();
        expect(request).toHaveBeenCalledTimes(2);
    }
});
test("receipt requires the price split and ordered transfer evidence", async () => {
    const { service } = offline();
    const id = tokenId(card);
    const log = (name: string, args: any[]) => ({
        address: contract,
        ...abi.encodeEventLog(abi.getEvent(name), args),
    });
    const mint = log("Transfer", ["0x" + "00".repeat(20), wallet, id]);
    const payment = log("Payment", [
        id,
        wallet,
        "980000000000000",
        "20000000000000",
    ]);
    const response = {
        confirmations: 2,
        status: 1,
        from: wallet,
        to: contract,
        transactionHash: hash,
        logs: [mint, payment],
    };
    const receipt = jest.spyOn(
        providers.StaticJsonRpcProvider.prototype,
        "getTransactionReceipt"
    );
    for (const [changes, state] of [
        [{ confirmations: 1 }, "pending"],
        [{ from: creator }, "failed"],
        [{ logs: [mint] }, "failed"],
        [{ logs: [mint, log("Payment", [id, wallet, 1, 0])] }, "failed"],
        [{}, "confirmed"],
    ] as const) {
        receipt.mockResolvedValueOnce({ ...response, ...changes } as any);
        expect(await service.receipt(card, hash)).toBe(state);
    }
});
