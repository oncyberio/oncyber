/** @jest-environment node */
import { providers } from "ethers";
import { tempoBalance } from "./tempoBalance";
import { CHAIN, OUSD } from "../../mainnet/terms";

const owner = "0x3333333333333333333333333333333333333333";
afterEach(() => {
    jest.restoreAllMocks();
});

function transport(chain: number, balance: string) {
    return jest
        .spyOn(providers.StaticJsonRpcProvider.prototype, "send")
        .mockImplementation(async function (
            this: providers.StaticJsonRpcProvider,
            method
        ) {
            expect(this.connection.url).toBe("https://rpc.tempo.xyz");
            if (method === "eth_chainId") return "0x" + chain.toString(16);
            if (method === "eth_call") return balance;
            throw Error("Unexpected RPC method");
        });
}

test("reads the exact OUSD balance on Tempo without any wallet provider", async () => {
    const amount = 10n ** 20n + 12345n;
    const rpc = transport(CHAIN, "0x" + amount.toString(16).padStart(64, "0"));
    expect(await tempoBalance(owner)).toBe(amount);
    expect(rpc.mock.calls).toEqual([
        ["eth_chainId", []],
        [
            "eth_call",
            [
                {
                    to: OUSD.toLowerCase(),
                    data: "0x70a08231" + owner.slice(2).padStart(64, "0"),
                },
                "latest",
            ],
        ],
    ]);
});

test("wrong chain or malformed RPC responses never count as zero", async () => {
    const rpc = transport(1, "0x");
    await expect(tempoBalance(owner)).rejects.toThrow("network");
    expect(rpc).toHaveBeenCalledTimes(1);
    transport(CHAIN, "0x");
    await expect(tempoBalance(owner)).rejects.toThrow();
    transport(CHAIN, "0x00");
    await expect(tempoBalance(owner)).rejects.toThrow();
});
