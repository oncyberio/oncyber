// The wallet kit is installed only when the checkout origin is configured.
export function builderWallet(
    origin: string,
    chain: number,
    token: string
): {
    connect(
        signal: AbortSignal
    ): Promise<{ address: string; accessKey?: unknown }>;
    fund(owner: string, amount: string, signal: AbortSignal): Promise<unknown>;
    pay(
        owner: string,
        recipient: string,
        amount: string,
        memo: string,
        signal: AbortSignal
    ): Promise<{ address: string; transaction: string }>;
};
