// Public pilot constants. There is no fallback to a production network or
// conversion from an unrelated fiat, ETH or stablecoin balance.
export const CHAIN = 42431;
export const TOKEN = "0x20c0000000000000000000000000000000000001";

export interface EmbeddedPayer {
    address: string;
    send(data: string, consent?: AbortSignal): Promise<string>;
    addFunds?(): Promise<void>;
    registerTips?(): Promise<void>;
    dispose(): void;
}

export function sandboxFunding(address: string) {
    if (!/^0x[\da-f]{40}$/i.test(address) || /^0x0{40}$/i.test(address))
        throw Error("Invalid game wallet");
    return {
        destination: {
            address,
            chain: `eip155:${CHAIN}` as const,
            asset: TOKEN,
        },
        fiat: { environment: "sandbox" as const },
    };
}
