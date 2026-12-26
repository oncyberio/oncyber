import { relaySources } from "./relayFunding";

export const solanaId = 792703809;
export const STABLE = "stable";
export const NATIVE = "native";
export type FundingKind = typeof STABLE | typeof NATIVE;
export type FundingAsset = Readonly<{
    id: number;
    name: (typeof relaySources)[number]["name"];
    kind: FundingKind;
    symbol: string;
    token: string;
    decimals: number;
}>;

// Only these tokens can be priced or prefilled. No quote-supplied contract,
// decimal count, or URL is ever forwarded to the wallet.
export const fundingAssets: readonly FundingAsset[] = Object.freeze(
    relaySources.flatMap(({ id, name, token }) => [
        Object.freeze({
            id,
            name,
            token,
            kind: STABLE,
            symbol: "USDC",
            decimals: 6,
        }),
        Object.freeze({
            id,
            name,
            kind: NATIVE,
            symbol:
                id === solanaId
                    ? "SOL"
                    : id === 137
                    ? "POL"
                    : id === 43114
                    ? "AVAX"
                    : "ETH",
            token:
                id === solanaId
                    ? "11111111111111111111111111111111"
                    : "0x" + "0".repeat(40),
            decimals: id === solanaId ? 9 : 18,
        }),
    ])
);

export function fundingAsset(id: number, kind: FundingKind) {
    return fundingAssets.find(
        (asset) => asset.id === id && asset.kind === kind
    );
}

export type FundingQuote = {
    id: number;
    kind: FundingKind;
    source: string;
    input: string;
    output: string;
    gas: string;
    gasUsd: string;
    inputUsd: string;
    expires: number;
};
