/** @jest-environment node */
// Jest 27 resolves this unused Relay import to source TS in ox.
jest.mock("ox/tempo/VirtualAddress", () => ({}), { virtual: true });
jest.mock("viem", () => ({
    ...jest.requireActual("viem"),
    http: jest.fn(),
}));
import { custom, http } from "viem";
import { tempoBalance } from "./tempoBalance";
import { CHAIN, OUSD } from "../../mainnet/terms";

const owner = "0x3333333333333333333333333333333333333333";
function transport(chain: number, balance: string) {
    const request = jest.fn(async ({ method }) =>
        method === "eth_chainId" ? "0x" + chain.toString(16) : balance
    );
    (http as jest.Mock).mockReturnValue(custom({ request }));
    return request.mock.calls;
}

test("reads the exact OUSD balance on Tempo without any wallet provider", async () => {
    const amount = 10n ** 20n + 12345n;
    const calls = transport(
        CHAIN,
        "0x" + amount.toString(16).padStart(64, "0")
    );
    expect(await tempoBalance(owner)).toBe(amount);
    expect(http).toHaveBeenCalledWith(
        "https://rpc.tempo.xyz",
        expect.anything()
    );
    expect(calls.map(([c]) => c.method)).toEqual(["eth_chainId", "eth_call"]);
    expect(calls[1][0]).toMatchObject({
        params: [
            expect.objectContaining({
                to: expect.stringMatching(new RegExp("^" + OUSD + "$", "i")),
                data: "0x70a08231" + owner.slice(2).padStart(64, "0"),
            }),
            "latest",
        ],
    });
});

test("wrong chain or empty RPC responses never count as zero", async () => {
    const calls = transport(1, "0x");
    await expect(tempoBalance(owner)).rejects.toThrow("network");
    expect(calls).toHaveLength(1);
    transport(CHAIN, "0x");
    await expect(tempoBalance(owner)).rejects.toThrow();
});
