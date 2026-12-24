import { address, OUSD, RECIPIENT, same } from "./terms";

// Native USDC contracts, excluding bridged variants and testnets.
// https://developers.circle.com/stablecoins/usdc-contract-addresses
const sources = [
    {
        id: 8453,
        name: "Base",
        token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    },

    {
        // Relay's Solana ID and the case-sensitive mainnet mint.
        id: 792703809,
        name: "Solana",
        token: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    },

    {
        id: 42161,
        name: "Arbitrum",
        token: "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
    },

    {
        id: 137,
        name: "Polygon",
        token: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
    },

    {
        id: 1,
        name: "Ethereum",
        token: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    },

    {
        id: 10,
        name: "Optimism",
        token: "0x0b2c639c533813f4aa9d7837caf62653d097ff85",
    },

    {
        id: 43114,
        name: "Avalanche",
        token: "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e",
    },
] as const;
export const relaySources = Object.freeze(
    sources.map((source) => Object.freeze(source))
);

export function relayRecipient(owner: string) {
    return (
        address(owner) &&
        owner.startsWith("0x") &&
        !same(owner, RECIPIENT) &&
        !same(owner, OUSD)
    );
}

export function validRelayInput(amount: string) {
    if (typeof amount !== "string") return false;
    const parts = /^(0|[1-9]\d?)(?:\.(\d{1,2}))?$/.exec(amount);
    if (!parts) return false;
    const cents =
        Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"));
    return cents >= 5 && cents <= 1500;
}

// The hosted bridge takes a human-readable amount of source USDC.
// https://docs.relay.link/references/api/api_guides/deep-linking
export function relayUrl(
    owner: string,
    sourceId: number,
    amount: string
): string | undefined {
    const source = relaySources.find(({ id }) => id === sourceId);
    if (!source || !relayRecipient(owner) || !validRelayInput(amount)) return;

    const query = new URLSearchParams({
        fromChainId: String(source.id),
        fromCurrency: source.token,
        toCurrency: OUSD.toLowerCase(),
        toAddress: owner,
        amount,
        tradeType: "EXACT_INPUT",
    });
    return `https://relay.link/bridge/tempo?${query}`;
}
