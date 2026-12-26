import { CHAIN, OUSD, same } from "./terms";
import { relayRecipient, relayUrl, validRelayInput } from "./relayFunding";
import {
    NATIVE,
    STABLE,
    fundingAsset,
    fundingAssets,
    solanaId,
    type FundingQuote,
    type FundingKind,
} from "./fundingAssets";
import type { FundingBalances } from "./fundingBalances";
import { withScreenDeadline } from "./screen";

export type FundingAccounts = { evm?: string; solana?: string };
export type FundingOption = {
    id: number;
    kind: FundingKind;
    source: string;
    available: bigint;
    cost: bigint;
    output: bigint;
    quote?: FundingQuote;
    blocked?: boolean;
};

export const nowSeconds = () => Math.floor(Date.now() / 1000);

export function fundingUnits(amount: string) {
    if (!validRelayInput(amount)) return;
    const [dollars, cents = ""] = amount.split(".");
    return BigInt(dollars) * 1_000_000n + BigInt(cents.padEnd(6, "0"));
}

export function fundingCandidates(
    accounts: FundingAccounts,
    balances: FundingBalances,
    amount: string
) {
    const units = fundingUnits(amount);
    if (!units) return [];
    return fundingAssets.flatMap(({ id, kind }) => {
        const source = id === solanaId ? accounts.solana : accounts.evm;
        const available = balances[id]?.[kind];
        if (!source || !available || (kind === STABLE && available < units))
            return [];
        return [{ id, kind, source }];
    });
}

const unsigned = (x: unknown): x is string =>
    typeof x === "string" &&
    /^(0|[1-9]\d{0,77})$/.test(x) &&
    BigInt(x) < 1n << 256n;

function validQuote(q: FundingQuote, units: bigint, now: number) {
    if (
        !q ||
        !Number.isSafeInteger(q.expires) ||
        q.expires <= now ||
        q.expires > now + 60 ||
        ![q.input, q.inputUsd, q.output, q.gas, q.gasUsd].every(unsigned) ||
        (q.gas === "0") !== (q.gasUsd === "0")
    )
        return false;
    const usd = BigInt(q.inputUsd);
    return (
        BigInt(q.input) > 0n &&
        (q.kind === NATIVE || BigInt(q.input) === units) &&
        usd * 100n >= units * 99n &&
        usd * 100n <= units * 101n &&
        BigInt(q.output) > 0n &&
        BigInt(q.output) * 100n <= units * 101n
    );
}

// Compare like-for-like dollar inputs. Solver fees are already reflected in
// output. Origin gas is paid separately, in the sending chain's currency.
export function fundingOptions(
    accounts: FundingAccounts,
    balances: FundingBalances,
    amount: string,
    quotes: readonly FundingQuote[],
    directGas?: bigint,
    now = nowSeconds()
) {
    const units = fundingUnits(amount);
    const options: FundingOption[] = [];
    if (!units) return options;
    const direct = balances[CHAIN]?.stable;
    // A normal transfer costs a fraction of a cent. If simulation fails,
    // reserve half a cent for ranking only. The wallet checks the actual fee.
    const fee = directGas ?? 5_000n;
    if (accounts.evm && direct != null)
        options.push({
            id: CHAIN,
            kind: STABLE,
            source: accounts.evm,
            available: direct,
            blocked: direct < units + fee,
            cost: fee,
            output: units,
        });
    for (const { id, kind, source } of fundingCandidates(
        accounts,
        balances,
        amount
    )) {
        const matches = quotes.filter(
            (q) => q?.id === id && q.kind === kind && q.source === source
        );
        if (matches.length !== 1 || !validQuote(matches[0], units, now))
            continue;
        const quote = matches[0];
        const input = BigInt(quote.input),
            gas = BigInt(quote.gas),
            gasUsd = BigInt(quote.gasUsd);
        const raw = balances[id][kind];
        // SOL/ETH etc must cover both the native input and the fee. A failed
        // gas-balance lookup must never be counted as sufficient funds.
        const output = BigInt(quote.output);
        const blocked =
            raw < input ||
            output <= gasUsd ||
            (gas > 0n &&
                (balances[id].native ?? 0n) <
                    gas + (kind === NATIVE ? input : 0n));
        const available =
            kind === STABLE ? raw : (raw * BigInt(quote.inputUsd)) / input;
        options.push({
            id,
            kind,
            source,
            available,
            blocked,
            output,
            quote,
            cost: BigInt(quote.inputUsd) + gasUsd - output,
        });
    }
    // Keep the failed checks so a manual selection cannot bypass them.
    return options.sort(
        (a, b) =>
            Number(a.blocked) - Number(b.blocked) ||
            (a.cost === b.cost ? 0 : a.cost < b.cost ? -1 : 1)
    );
}

export function nativeAmount(input: string, decimals: number) {
    const digits = input.padStart(decimals + 1, "0");
    const fraction = digits.slice(-decimals).replace(/0+$/, "");
    return digits.slice(0, -decimals) + (fraction ? "." + fraction : "");
}

// The hosted review takes human units. Never interpret a dollar amount as
// ETH/SOL, and never accept a URL, token address or call data from a quote.
export function fundingLink(
    owner: string,
    id: number,
    kind: FundingKind,
    amount: string,
    option?: FundingOption
) {
    const url = relayUrl(owner, id, amount);
    if (option?.blocked) return;
    if (!url || kind === STABLE) return url;
    const asset = fundingAsset(id, kind),
        q = option?.quote;
    if (
        !asset ||
        !q ||
        q.kind !== kind ||
        q.id !== id ||
        option.source !== q.source ||
        !validQuote(q, fundingUnits(amount), nowSeconds())
    )
        return;
    const link = new URL(url);
    link.searchParams.set("fromCurrency", asset.token);
    link.searchParams.set("amount", nativeAmount(q.input, asset.decimals));
    return link.toString();
}

async function estimateDirect(
    source: string,
    owner: string,
    units: bigint,
    signal: AbortSignal
) {
    if (
        !relayRecipient(source) ||
        !relayRecipient(owner) ||
        same(source, owner)
    )
        return;
    const data =
        "0xa9059cbb" +
        owner.slice(2).toLowerCase().padStart(64, "0") +
        units.toString(16).padStart(64, "0");
    const res = await fetch("https://rpc.tempo.xyz", {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
            {
                jsonrpc: "2.0",
                id: 1,
                method: "eth_estimateGas",
                params: [{ from: source, to: OUSD, data }],
            },
            { jsonrpc: "2.0", id: 2, method: "eth_gasPrice", params: [] },
        ]),
    });
    if (!res.ok) return;
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length !== 2) return;
    const [gas, price] = [1, 2].map(
        (id) => rows.find((row) => row?.id === id)?.result
    );
    if (
        ![gas, price].every(
            (x) =>
                typeof x === "string" &&
                /^0x[0-9a-f]{1,16}$/i.test(x) &&
                BigInt(x) > 0n
        )
    )
        return;
    return (
        (BigInt(gas) * BigInt(price) + 999_999_999_999n) / 1_000_000_000_000n
    );
}

export async function compareFunding(
    accounts: FundingAccounts,
    balances: FundingBalances,
    owner: string,
    amount: string,
    signal: AbortSignal
) {
    const units = fundingUnits(amount);
    if (!units || !relayRecipient(owner)) return [];
    const routes = fundingCandidates(accounts, balances, amount);
    const [quotes, fee] = await Promise.all([
        routes.length === 0
            ? []
            : withScreenDeadline(
                  7000,
                  async (signal) => {
                      const response = await fetch(
                          "/api/commerce/funding-quotes",
                          {
                              method: "POST",
                              credentials: "same-origin",
                              mode: "same-origin",
                              redirect: "error",
                              cache: "no-store",
                              signal,
                              headers: {
                                  "Content-Type": "application/json",
                                  "X-OC-Funding": "1",
                              },
                              body: JSON.stringify({ owner, amount, routes }),
                          }
                      );
                      if (!response.ok) return [];
                      const data = await response.json();
                      return Array.isArray(data?.quotes) &&
                          data.quotes.length <= routes.length
                          ? (data.quotes as FundingQuote[])
                          : [];
                  },
                  signal
              ).catch(() => []),
        accounts.evm && balances[CHAIN]?.stable >= units
            ? withScreenDeadline(
                  1800,
                  (signal) =>
                      estimateDirect(accounts.evm, owner, units, signal),
                  signal
              ).catch(() => undefined)
            : undefined,
    ]);
    return signal.aborted
        ? []
        : fundingOptions(accounts, balances, amount, quotes, fee);
}
