// Direct checkout terms from dev-commerce's mainnet/terms.ts. A purchase
// uses the same Tempo token, but its price, merchant and memo are distinct.
export const CHAIN = 4217;
export const OUSD = "0x20c0000000000000000000006a37DA5C996874BE";
export const PACKS = [100, 500, 1000, 2500] as const;
export const MAX_EDIT_MICROS = 20_000;
export const FEE_PERCENT = 5;

export function splitCredits(cents: number) {
    if (!PACKS.some((price) => price === cents))
        throw new Error("Select a listed credit pack.");
    const gross = cents * 10_000;
    const feeMicros = (gross * FEE_PERCENT) / 100;
    return { feeMicros, creditMicros: gross - feeMicros };
}

export type CreditOrder = {
    id: string;
    origin: string;
    payer: string;
    recipient: string;
    cents: number;
    memo: string;
    createdAt: number;
    startBlock: number;
    hash?: string;
    feeMicros: number;
    creditMicros: number;
};
