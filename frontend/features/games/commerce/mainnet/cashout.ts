import {
    CHAIN,
    ORIGIN,
    address,
    hash,
    same,
    OUSD,
    type Payment,
} from "./terms.ts";

/** A personal_sign receipt, never a session key or a spending approval. */
export interface PersonalWallet {
    readonly address: string;
    readonly owner: string;
    readonly issued: number;
    readonly expires: number;
    readonly nonce: string;
    readonly signature: string;
}
export interface CashoutQuote {
    readonly owner: string;
    readonly to: string;
    readonly units: bigint;
    readonly memo: string;
    readonly expires: number;
    /** OUSD held back for gas, even when the payment page sponsors the fee. */
    readonly fee: bigint;
}
export interface CashoutProvider {
    link(owner: string, signal: AbortSignal): Promise<PersonalWallet>;
    validate(owner: string, wallet: PersonalWallet): Promise<boolean>;
    quote(
        owner: string,
        wallet: PersonalWallet,
        units: bigint | "max",
        signal: AbortSignal
    ): Promise<CashoutQuote>;
    consume(quote: CashoutQuote): void;
    send(quote: CashoutQuote, signal: AbortSignal): Promise<Payment>;
    verify(
        quote: CashoutQuote,
        payment: Payment,
        signal: AbortSignal
    ): Promise<boolean>;
}

const proofLife = 30 * 86400;
export function proofFields(
    owner: string,
    to: string,
    nonce: string,
    now: number
) {
    if (!address(owner) || !address(to) || same(owner, to) || same(to, OUSD))
        throw Error("account");
    if (!hash(nonce)) throw Error("invalid");
    return { owner, address: to, issued: now, expires: now + proofLife, nonce };
}

// Reconstruct every line from host terms and constrained fields. A stored
// challenge cannot add arbitrary text to the message or change its scope.
export function proofMessage(proof: Omit<PersonalWallet, "signature">) {
    return [
        "Oncyber personal wallet link",
        "I control the receiving address below. This signature does not authorize payments or spending.",
        "Site: " + ORIGIN,
        "Network: Tempo mainnet (" + CHAIN + ")",
        "Tempo account: " + proof.owner.toLowerCase(),
        "Receiving address: " + proof.address.toLowerCase(),
        "Issued: " + new Date(proof.issued * 1000).toISOString(),
        "Expires: " + new Date(proof.expires * 1000).toISOString(),
        "Nonce: " + proof.nonce,
    ].join("\n");
}

export function currentProof(
    owner: string,
    proof: PersonalWallet,
    now: number
) {
    return (
        !!proof &&
        same(owner, proof.owner) &&
        address(proof.address) &&
        !same(owner, proof.address) &&
        !same(OUSD, proof.address) &&
        hash(proof.nonce) &&
        Number.isSafeInteger(proof.issued) &&
        proof.issued <= now &&
        proof.expires === proof.issued + proofLife &&
        proof.expires > now &&
        typeof proof.signature === "string" &&
        /^0x[0-9a-f]{130}$/i.test(proof.signature)
    );
}

export const positiveUnits = (v: unknown): v is bigint =>
    typeof v === "bigint" && v > 0n && v < 1n << 256n;

// Tempo gas prices are attodollars. OUSD has 6 decimals, so round up
// after adding headroom for changed calldata and a doubling in price.
export function gasReserve(gas: bigint, price: bigint) {
    if (!positiveUnits(gas) || !positiveUnits(price)) throw Error("network");
    const scale = 1_000_000_000_000n;
    return ((gas + 1024n) * price * 2n + scale - 1n) / scale;
}
