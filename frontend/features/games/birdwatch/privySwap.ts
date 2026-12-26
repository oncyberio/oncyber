import {
    CHAIN,
    MAX_CAP,
    MAX_DRINK_FEE,
    ORIGIN,
    OUSD,
    RECIPIENT,
    address,
    previewSigner,
    same,
} from "../commerce/mainnet/terms";
import { withScreenDeadline } from "../commerce/mainnet/screen";

export const maxOutput = 10_000_000_000_000_000n;
export type PrivyFunding = Readonly<{
    provider: "privy";
    owner: string;
    recipient: string;
    destination: 1;
    units: bigint;
    output: bigint;
    estimated: bigint;
    expires: number;
    reference: string;
    fee: bigint;
}>;
export type SwapReceipt = Readonly<{
    owner: string;
    units: bigint;
    output: bigint;
    reference: string;
    started: number;
    actionId?: string;
}>;
export type SwapStatus =
    | { status: "pending" }
    | { status: "failed" | "rejected" }
    | { status: "delivered"; output: bigint; actionId: string; gas?: bigint };

// Use the same closed set of parameters on the server and at the user's
// signer. Privy requotes at execution, so only sell an exact input amount.
export function swapTerms(owner: string, units: bigint) {
    if (
        !address(owner) ||
        !owner.startsWith("0x") ||
        same(owner, OUSD) ||
        same(owner, RECIPIENT) ||
        typeof units !== "bigint" ||
        units <= 0n ||
        units > MAX_CAP
    )
        throw Error("route");
    return {
        source: { caip2: "eip155:" + CHAIN, asset_address: OUSD.toLowerCase() },
        destination: {
            caip2: "eip155:1",
            asset_address: "native",
            destination_address: owner,
        },
        amount_type: "exact_input" as const,
        base_amount: units.toString(),
        slippage_bps: 50,
    };
}
// One press approves the swap and the single observation it pays for. The
// price only has to hold until the swap goes out. The ETH then needs a block
// or two to arrive, so the observation may follow for this many seconds more.
// Everything else about it stays as approved and is checked again.
export const FOLLOW_UP = 120;

const issued = new WeakSet<PrivyFunding>();
const now = () => Math.floor(Date.now() / 1000);
const hosted = () =>
    typeof window !== "undefined" &&
    window.top === window &&
    previewSigner() &&
    location.origin === ORIGIN;
export function isPrivyFunding(q: unknown, grace = 0): q is PrivyFunding {
    const quote = q as PrivyFunding;
    return hosted() && issued.has(quote) && quote.expires + grace > now();
}
const integer = (s: unknown) =>
    typeof s === "string" && /^[1-9]\d{0,16}$/.test(s);
async function quote(
    account: string,
    owner: string,
    units: bigint,
    signal: AbortSignal
) {
    swapTerms(owner, units);
    const response = await fetch("/api/commerce/embedded", {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-OC-Embedded": "1" },
        body: JSON.stringify({
            action: "swapQuote",
            account,
            units: units.toString(),
        }),
        signal,
    });
    if (response.status === 429) throw Error("swap-busy");
    if (response.status === 403) throw Error("account");
    if (response.status === 406) throw Error("swap-gas");
    if (response.status === 424) throw Error("swap-permission");
    if (response.status === 502) throw Error("swap-denied");
    if (response.status === 503) throw Error("swap-unavailable");
    if (!response.ok) throw Error("route");
    const r = await response.json();
    if (
        !same(owner, r?.owner) ||
        r.units !== units.toString() ||
        !integer(r.minimum) ||
        !integer(r.estimated) ||
        !Number.isSafeInteger(r.expires) ||
        r.expires <= now() + 3 ||
        r.expires > now() + 60
    )
        throw Error("route");
    const output = BigInt(r.minimum),
        estimated = BigInt(r.estimated);
    if (
        estimated > maxOutput ||
        output > estimated ||
        output < (estimated * 995n) / 1000n
    )
        throw Error("route");

    // A swap's actual gas can be higher than a sub-cent estimate. Include
    // at least half a cent in the reviewed total, then reconcile the receipt.
    let fee = MAX_DRINK_FEE;
    if (r.gas !== undefined || r.gasAsset !== undefined) {
        if (
            typeof r.gasAsset !== "string" ||
            !["OUSD", "USD"].includes(r.gasAsset.toUpperCase()) ||
            typeof r.gas !== "string" ||
            !/^(0|[1-9]\d{0,5})$/.test(r.gas)
        )
            throw Error("swap-gas");
        const estimate = BigInt(r.gas);
        if (estimate > 50_000n) throw Error("fee");
        if (estimate > fee) fee = estimate;
    }
    return { output, estimated, units, fee, expires: r.expires as number };
}

// Probe slightly above spot. If the bridge spread makes that insufficient,
// request a single revised exact-input quote before displaying the review.
export async function getPrivyFunding(
    account: string,
    owner: string,
    need: bigint,
    spot: bigint,
    maximum: bigint,
    signal: AbortSignal
): Promise<PrivyFunding> {
    if (
        !hosted() ||
        !account ||
        need <= 0n ||
        need > maxOutput ||
        spot <= 0n ||
        maximum <= 0n ||
        maximum > MAX_CAP ||
        signal.aborted
    )
        throw Error("route");
    const limit = maximum < spot + 500_000n ? maximum : spot + 500_000n;
    const result = await withScreenDeadline(
        16000,
        async (abort) => {
            const first = spot + spot / 100n + 10_000n;
            let q = await quote(
                account,
                owner,
                first > limit ? limit : first,
                abort
            );
            if (q.output < need && q.units < limit) {
                const extra =
                    (q.units * (need - q.output) + q.output - 1n) / q.output;
                const next = q.units + extra + 2_000n;
                q = await quote(
                    account,
                    owner,
                    next > limit ? limit : next,
                    abort
                );
            }
            return q;
        },
        signal
    );
    if (!hosted() || signal.aborted || result.expires <= now() + 3)
        throw Error("expired");
    if (result.output < need || result.units + result.fee > maximum)
        throw Error(maximum < spot + 500_000n ? "limit" : "fee");
    if (result.units * 10n < spot * 9n || result.estimated > need * 2n)
        throw Error("fee");
    const q = Object.freeze({
        provider: "privy" as const,
        owner,
        recipient: owner,
        destination: 1 as const,
        ...result,
        reference: crypto.randomUUID(),
    });
    issued.add(q);
    return q;
}
