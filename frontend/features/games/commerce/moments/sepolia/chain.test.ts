/** @jest-environment node */
import { providers, utils, BigNumber } from "ethers";
import { chain } from "./chain";
import { abi, tokenId } from "./postcard";
import type { Config } from "./serverConfig";

const mockSend = jest.fn(),
    mockWallet = jest.fn();
jest.mock("@privy-io/node", () => ({
    PrivyClient: class {
        wallets() {
            return {
                get: mockWallet,
                ethereum: () => ({ sendTransaction: mockSend }),
            };
        }
    },
}));
const contract = "0x" + "44".repeat(20),
    sponsor = "0x" + "66".repeat(20),
    wallet = "0x" + "33".repeat(20);
const hash = utils.id("sample");
const card = {
    wallet,
    recipient: wallet,
    photo: utils.id("image"),
    nonce: utils.id("intent"),
    uri: "ipfs://b" + "a".repeat(58),
    cans: 3,
    score: 40,
    deadline: Math.floor(Date.now() / 1000) + 180,
};
const config = {
    contract,
    sponsor,
    rpc: "https://example.invalid",
    policy: "policy",
    codeHash: utils.keccak256("0x1122"),
    relayId: "sponsor",
} as Config;
function offline() {
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const network = jest.spyOn(rpc, "send").mockResolvedValue("0xaa36a7");
    jest.spyOn(rpc, "getCode").mockResolvedValue("0x1122");
    const read = jest.spyOn(rpc, "call").mockImplementation(async (tx) => {
        const f = abi.getFunction(String(tx.data).slice(0, 10));
        return abi.encodeFunctionResult(f, [
            { sponsor, ownerOf: wallet, tokenURI: card.uri }[f.name],
        ]);
    });
    jest.spyOn(rpc, "getBalance").mockResolvedValue(
        BigNumber.from("10000000000000000")
    );
    const estimate = jest
        .spyOn(rpc, "estimateGas")
        .mockResolvedValue(BigNumber.from(250000));
    mockWallet.mockResolvedValue({
        chain_type: "ethereum",
        address: sponsor,
        policy_ids: ["policy"],
    });
    mockSend.mockResolvedValue({ hash, caip2: "eip155:11155111" });
    return { network, estimate, read, service: chain(config) };
}
afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
});
test("a relay with an unexpected second policy cannot send", async () => {
    const { service } = offline();
    mockWallet.mockResolvedValueOnce({
        chain_type: "ethereum",
        address: sponsor,
        policy_ids: ["policy", "other"],
    });
    await expect(service.submit(card, "0x12")).rejects.toThrow();
    expect(mockSend).not.toHaveBeenCalled();
});
test("only relay the bounded, zero-value Sepolia call with the confirmed card", async () => {
    const { service } = offline();
    await service.funded();
    expect(await service.submit(card, "0x12")).toBe(hash);
    const [id, request] = mockSend.mock.calls[0];
    expect(id).toBe("sponsor");
    expect(request.idempotency_key).toBe(card.nonce.slice(2));
    expect(request.params.transaction).toEqual({
        chain_id: 11155111,
        to: contract,
        type: 2,
        value: 0,
        gas_limit: 450000,
        max_fee_per_gas: 15000000000,
        max_priority_fee_per_gas: 1000000000,
        data: abi.encodeFunctionData("collect", [card, "0x12"]),
    });
});
test("block mainnet, wrong code, high gas and unexpected relay policies", async () => {
    const { network, estimate, service } = offline();
    network.mockResolvedValueOnce("0x1");
    await expect(service.submit(card, "0x12")).rejects.toThrow();
    await expect(
        chain({ ...config, codeHash: hash }).funded()
    ).rejects.toThrow();
    estimate.mockResolvedValueOnce(BigNumber.from(450001));
    await expect(service.submit(card, "0x12")).rejects.toThrow();
    mockWallet.mockResolvedValueOnce({
        chain_type: "ethereum",
        address: sponsor,
        policy_ids: [],
    });
    await expect(service.submit(card, "0x12")).rejects.toThrow();
    expect(mockSend).not.toHaveBeenCalled();
});
test("only confirm after two blocks, matching logs, owner and immutable URI", async () => {
    const { service, read } = offline();
    const result = {
        transactionHash: hash,
        from: sponsor,
        to: contract,
        status: 1,
        blockNumber: 456,
        confirmations: 1,
        logs: [
            {
                address: contract,
                ...abi.encodeEventLog(abi.getEvent("Transfer"), [
                    "0x" + "00".repeat(20),
                    wallet,
                    tokenId(card),
                ]),
            },
        ],
    };
    jest.spyOn(
        providers.StaticJsonRpcProvider.prototype,
        "getTransactionReceipt"
    ).mockResolvedValue(result as any);
    expect(await service.receipt(card, hash)).toBe("pending");
    result.confirmations++;
    expect(await service.receipt(card, hash)).toBe("confirmed");
    expect(read).toHaveBeenCalledWith(
        expect.objectContaining({
            to: contract,
            data: abi.encodeFunctionData("ownerOf", [tokenId(card)]),
        }),
        456
    );
    expect(await service.receipt({ ...card, uri: "ipfs://wrong" }, hash)).toBe(
        "failed"
    );
    result.status = 0;
    expect(await service.receipt(card, hash)).toBe("failed");
});
