import type { CashoutProvider } from "./cashout";
import type { SweepProvider } from "./sweep";

import origins from "./origins.json";

// Host-owned payment terms. The game can request only the lemonade SKU.
// These constants are deliberately independent of every testnet payer.
// Next publishes only the origin selected by the deployment policy.
export const ORIGIN =
    process.env.NEXT_PUBLIC_GAME_TEMPO_ORIGIN || origins.preview;
/** The site that signs is one of the two previews, not production. */
export const previewSigner = () =>
    ORIGIN === origins.preview || ORIGIN === origins.dev;
export const CHAIN = 4217;
export const OUSD = "0x20c0000000000000000000006a37DA5C996874BE";
export const RECIPIENT = "0xCa24d739DE03Ac3035FD16a028A6E5b601B63040";
export const CENTS = 2;
export const PRICE = BigInt(CENTS * 10_000);
// Auto-pay must cover the drink plus at most half a cent in OUSD fees.
export const MAX_DRINK_FEE = 5_000n;
/** A photo from the shooting gallery, with the cost of minting it included. */
export const PHOTO_CENTS = 200;
export const PHOTO_PRICE = BigInt(PHOTO_CENTS * 10_000);
export const MIN_CAP: bigint = 50_000n;
export const CAP_STEP: bigint = 5_000n;
export const MAX_CAP: bigint = 15_000_000n;
// Keep 10¢ for grants with no explicit amount and for the original storage
// key. Raising the maximum must never increase a previously signed limit.
export const CAP: bigint = 100_000n;
export function isValidCap(value: unknown): value is bigint {
    return (
        typeof value === "bigint" &&
        value >= MIN_CAP &&
        value <= MAX_CAP &&
        (value - MIN_CAP) % CAP_STEP === 0n
    );
}
export const REMEMBER_FOR = 7 * 24 * 60 * 60;
export const LIFETIME = 15 * 60;
export const catalog = { lemonade: { name: "Cold lemonade", cents: CENTS } };
export const address = (s: unknown): s is `0x${string}` =>
    typeof s === "string" &&
    /^0x[0-9a-f]{40}$/i.test(s) &&
    !/^0x0{40}$/i.test(s);
export const same = (a: unknown, b: unknown) =>
    address(a) && address(b) && a.toLowerCase() === b.toLowerCase();
export const hash = (s: unknown): s is `0x${string}` =>
    typeof s === "string" &&
    /^0x[0-9a-f]{64}$/i.test(s) &&
    !/^0x0{64}$/i.test(s);
export function decimalAmount(units: bigint, grouped = false) {
    // Never round a reviewed token amount through floating point.
    const whole = units / 1_000_000n;
    const fraction = (units % 1_000_000n)
        .toString()
        .padStart(6, "0")
        .replace(/0+$/, "")
        .padEnd(2, "0");
    return (
        (grouped ? whole.toLocaleString("en-US") : whole.toString()) +
        "." +
        fraction
    );
}
export function amount(units: bigint) {
    return decimalAmount(units, true) + " OUSD";
}
type Permission = {
    chainId?: number;
    limits?: readonly {
        token: string;
        limit: bigint | string;
        period?: number | string;
    }[];
    scopes?:
        | readonly {
              address: string;
              selector?: string;
              recipients?: readonly string[];
          }[]
        | "any";
};
// Check the returned, signed scope too. The SDK normalizes the RPC format.
export function exactGrant(
    p: Permission,
    expiry: number,
    now: number,
    remembered = false,
    cap: bigint = CAP
) {
    return (
        isValidCap(cap) &&
        exactTransferLimit(
            p,
            expiry,
            now,
            RECIPIENT,
            cap,
            remembered ? REMEMBER_FOR : LIFETIME
        )
    );
}

export function exactTransferLimit(
    p: Permission,
    expiry: number,
    now: number,
    destination: string,
    limit: bigint,
    lifetime = LIFETIME
) {
    const l = p.limits?.[0],
        s = p.scopes?.[0];
    return (
        p.chainId === CHAIN &&
        Number.isSafeInteger(expiry) &&
        expiry > now &&
        expiry <= now + lifetime &&
        !!l &&
        p.limits?.length === 1 &&
        same(l.token, OUSD) &&
        l.limit === limit &&
        !l.period &&
        Array.isArray(p.scopes) &&
        p.scopes.length === 1 &&
        !!s &&
        typeof s === "object" &&
        same(s.address, OUSD) &&
        s.selector === "0x95777d59" &&
        s.recipients?.length === 1 &&
        same(s.recipients[0], destination)
    );
}

// Match exactly one decoded OUSD event. Other transfers in the same
// wallet batch (including fees) have separate memos.
export function matchesPayment(
    events: readonly {
        args: { from: string; to: string; amount: bigint; memo: string };
    }[],
    owner: string,
    memo: string,
    units: bigint = PRICE
) {
    const rows = events.filter(
        (e) => e.args.memo.toLowerCase() === memo.toLowerCase()
    );
    return (
        hash(memo) &&
        rows.length === 1 &&
        same(rows[0].args.from, owner) &&
        same(rows[0].args.to, RECIPIENT) &&
        rows[0].args.amount === units
    );
}

export interface Payment {
    address: string;
    transaction: string;
    /** In seconds. From then on the chain doesn't take it any more. */
    expires?: number;
}
/** Sent, with the receipt the network gave back. Nothing has checked it yet. */
export interface Sent extends Payment {
    receipt?: unknown;
}
export interface Grant {
    id?: string;
    remembered?: boolean;
    /** Legacy grants without a cap were issued only at 10¢. */
    cap?: bigint;
    address: string;
    expires: number;
    remaining: bigint;
}
export interface TempoProvider {
    cashout?: CashoutProvider;
    sweep?: SweepProvider;
    connect(signal: AbortSignal): Promise<string>;
    fund(
        owner: string,
        signal: AbortSignal,
        amount?: string
    ): Promise<"received" | "closed" | "continued" | void>;
    balance(owner: string): Promise<bigint>;
    authorize(
        signal: AbortSignal,
        account?: string,
        cap?: bigint
    ): Promise<Grant>;
    restoreGrant?(
        account: string,
        signal: AbortSignal,
        expectedId: string,
        expectedOwner: string,
        expectedCap?: bigint
    ): Promise<Grant | undefined>;
    release?(): void;
    revoke(signal: AbortSignal): Promise<void>;
    forget(): void | Promise<void>;
    once(memo: string, signal: AbortSignal, owner?: string): Promise<Payment>;
    spend(
        memo: string,
        signal: AbortSignal,
        allowed?: () => boolean
    ): Promise<Payment>;
    remaining(): Promise<bigint>;
    /**
     * `known` is a receipt already in hand. It passes the same checks. False,
     * or any other error, means that nobody can tell yet. A payment that can't
     * happen any more throws what `neverPaid` knows. `units` is the price, a
     * drink's unless said otherwise.
     */
    verify(
        payment: Payment,
        memo: string,
        signal: AbortSignal,
        onFee?: (fee: bigint) => void,
        known?: unknown,
        units?: bigint
    ): Promise<boolean>;
}

/**
 * A payment that was sent and still never happened. The chain ran out of time
 * to take it ("lapsed"), or took it and turned it down for the fee ("reverted").
 */
export function neverPaid(error: unknown): "lapsed" | "reverted" | undefined {
    const reason = error instanceof Error ? error.message : undefined;
    if (reason === "lapsed" || reason === "reverted") return reason;
}

// Tempo takes a decimal hint. Never round it or accept a zero-value request.
export function fundingAmount(value: unknown): string | undefined {
    if (
        typeof value === "string" &&
        /^(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(value) &&
        /[1-9]/.test(value)
    )
        return value;
}
