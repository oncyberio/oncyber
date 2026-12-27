// Preserve the original asset identifiers for receipt recovery only.
export { CHAIN, OUSD } from "@features/games/commerce/mainnet/terms";
export const STUDIO_ID = "studio-draft-v1";
export const PACKS = [100, 500, 1000, 2500] as const;
export const MAX_EDIT_MICROS = 20_000;
export const FEE_PERCENT = 0;
export const BASE_ID = 8453;
export const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
// Pin the operator-confirmed destination independently from the deployment
// setting. An address change requires explicit review of both.
export const depositDigest =
    "7243ba928f261a4c227395590015aaf9eda345eaf5f7a44f472dae47f44d18db";

export function splitCredits(cents: number) {
    if (!PACKS.some((price) => price === cents))
        throw new Error("Select a listed credit pack.");
    const gross = cents * 10_000;
    const feeMicros = (gross * FEE_PERCENT) / 100;
    return { feeMicros, creditMicros: gross - feeMicros };
}

export type CreditOrder = {
    rail?: "base-usdc";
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

export function dollars(micros: number) {
    return "$" + (micros / 1e6).toFixed(6).replace(/(\.\d\d\d*?)0+$/, "$1");
}

export type CreditAccess = {
    allowed: boolean;
    earlyAccess: boolean;
    credits?: {
        balanceMicros: number;
        heldMicros: number;
        pending?: CreditOrder;
        recoverable?: CreditOrder[];
        checkout?: { origin: string; recipient: string; rail?: "base-usdc" };
    };
};
type Account = { expectedAccount: string };
export type CreditApi = {
    order: (
        request: Account & { payer: string; cents: number }
    ) => Promise<CreditOrder>;
    abandon: (request: Account & { id: string }) => Promise<unknown>;
    confirm: (request: Account & { id: string; hash?: string }) => Promise<{
        status: "paid" | "pending" | "failed";
        balanceMicros: number;
    }>;
};
