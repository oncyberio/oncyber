import { CHAIN, OUSD, RECIPIENT, address, same } from "./terms";

export const maxOutput = 10_000_000_000_000_000n; // 0.01 native ETH, in wei
export const quoteLifetime = 60;
export type RouteRequest = {
    owner: string;
    recipient: string;
    destination: 1;
    output: bigint;
};

// One exact-output top-up to the same wallet on Ethereum. Build every field
// here to keep destination calls, token substitutions and overrides out.
export function routeBody({
    owner,
    recipient,
    destination,
    output,
}: RouteRequest) {
    if (
        destination !== 1 ||
        !address(owner) ||
        !owner.startsWith("0x") ||
        recipient !== owner ||
        same(owner, OUSD) ||
        same(owner, RECIPIENT) ||
        typeof output !== "bigint" ||
        output <= 0n ||
        output > maxOutput
    )
        throw Error("route");
    return {
        user: owner,
        recipient: owner,
        originChainId: CHAIN,
        originCurrency: OUSD.toLowerCase(),
        destinationChainId: 1,
        destinationCurrency: "0x" + "0".repeat(40),
        amount: output.toString(),
        tradeType: "EXACT_OUTPUT" as const,
        explicitDeposit: true,
        includeProtocolData: true,
    };
}
