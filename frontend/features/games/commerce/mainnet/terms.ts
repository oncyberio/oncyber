// Host-owned payment terms. The game can request only the lemonade SKU.
// These constants are deliberately independent of every testnet payer.
export const ORIGIN = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
export const CHAIN = 4217;
export const OUSD = "0x20c0000000000000000000006a37DA5C996874BE";
export const RECIPIENT = "0xCa24d739DE03Ac3035FD16a028A6E5b601B63040";
export const CENTS = 2;
export const PRICE = BigInt(CENTS * 10_000);
export const CAP = BigInt(100_000);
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
export function amount(units: bigint) {
    const scaled = Number(units) / 1_000_000;
    return (
        scaled.toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 6,
        }) + " OUSD"
    );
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
export function exactGrant(p: Permission, expiry: number, now: number) {
    const l = p.limits?.[0],
        s = p.scopes?.[0];
    return (
        p.chainId === CHAIN &&
        Number.isSafeInteger(expiry) &&
        expiry > now &&
        expiry <= now + LIFETIME &&
        !!l &&
        p.limits?.length === 1 &&
        same(l.token, OUSD) &&
        l.limit === CAP &&
        !l.period &&
        Array.isArray(p.scopes) &&
        p.scopes.length === 1 &&
        !!s &&
        typeof s === "object" &&
        same(s.address, OUSD) &&
        s.selector === "0x95777d59" &&
        s.recipients?.length === 1 &&
        same(s.recipients[0], RECIPIENT)
    );
}

// Match exactly one decoded OUSD event. Other transfers in the same
// wallet batch (including fees) have separate memos.
export function matchesPayment(
    events: readonly {
        args: { from: string; to: string; amount: bigint; memo: string };
    }[],
    owner: string,
    memo: string
) {
    const rows = events.filter(
        (e) => e.args.memo.toLowerCase() === memo.toLowerCase()
    );
    return (
        hash(memo) &&
        rows.length === 1 &&
        same(rows[0].args.from, owner) &&
        same(rows[0].args.to, RECIPIENT) &&
        rows[0].args.amount === PRICE
    );
}

export interface Payment {
    address: string;
    transaction: string;
}
export interface Grant {
    address: string;
    expires: number;
    remaining: bigint;
}
export interface TempoProvider {
    connect(signal: AbortSignal): Promise<string>;
    fund(owner: string, signal: AbortSignal): Promise<void>;
    balance(owner: string): Promise<bigint>;
    authorize(signal: AbortSignal): Promise<Grant>;
    revoke(signal: AbortSignal): Promise<void>;
    forget(): void;
    once(memo: string, signal: AbortSignal): Promise<Payment>;
    spend(memo: string, signal: AbortSignal): Promise<Payment>;
    remaining(): Promise<bigint>;
    verify(
        payment: Payment,
        memo: string,
        signal: AbortSignal
    ): Promise<boolean>;
}
