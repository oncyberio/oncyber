import { z } from "zod";
import { isSolanaAddress } from "@utils/getAddrType";
import {
    NATIVE,
    STABLE,
    fundingAsset,
    fundingAssets,
    solanaId,
    type FundingAsset,
    type FundingQuote,
} from "./fundingAssets";
import { relayRecipient, validRelayInput } from "./relayFunding";
import { withScreenDeadline } from "./screen";
import { CHAIN, OUSD, same } from "./terms";

const route = z.strictObject({
    id: z.number().int(),
    kind: z.enum([STABLE, NATIVE]),
    source: z.string().min(32).max(44),
});

export const fundingRequest = z
    .strictObject({
        owner: z.string().refine(relayRecipient),
        amount: z.string().refine(validRelayInput),
        routes: z.array(route).min(1).max(fundingAssets.length),
    })
    .refine(({ owner, routes }) => {
        const keys = new Set<string>();
        return routes.every(({ id, kind, source }) => {
            const asset = fundingAsset(id, kind);
            const key = id + "/" + kind;
            if (!asset || keys.has(key)) return false;
            keys.add(key);
            return id === solanaId
                ? source !== fundingAsset(id, NATIVE).token &&
                      isSolanaAddress(source)
                : relayRecipient(source) && !same(source, owner);
        });
    });

const units = z
    .string()
    .regex(/^(0|[1-9]\d{0,77})$/)
    .refine((s) => BigInt(s) < 1n << 256n);
const decimal = z.string().regex(/^(0|[1-9]\d{0,9})(\.\d{1,18})?$/);
const quantity = z.object({
    currency: z.object({
        chainId: z.number(),
        address: z.string(),
        decimals: z.number(),
    }),
    amount: units,
});
const priced = quantity.extend({ amountUsd: decimal });
const estimate = z.object({
    steps: z.array(z.unknown()).max(0).optional(),
    details: z.object({
        sender: z.string(),
        recipient: z.string(),
        currencyIn: priced,
        currencyOut: quantity,
    }),
    originGas: priced.optional(),
    fees: z.object({ gas: priced.optional() }).optional(),
});

// Read decimal strings as integers, never through floating-point. Round
// gas up to the next microdollar when it has additional decimal places.
function scaled(value: string, places: number, ceil = false) {
    const [whole, fraction = ""] = value.split(".");
    const extra = ceil && /[1-9]/.test(fraction.slice(places)) ? 1n : 0n;
    return (
        BigInt(whole + fraction.slice(0, places).padEnd(places, "0")) + extra
    );
}

function matches(
    { currency }: z.infer<typeof quantity>,
    asset: Pick<FundingAsset, "id" | "token" | "decimals">
) {
    return (
        currency.chainId === asset.id &&
        currency.decimals === asset.decimals &&
        (asset.id === solanaId
            ? currency.address === asset.token
            : currency.address.toLowerCase() === asset.token.toLowerCase())
    );
}

const api = "https://api.relay.link";
async function request(
    path: string,
    signal: AbortSignal,
    key?: string,
    body?: object
) {
    if (signal.aborted) throw Error("cancelled");
    const response = await fetch(api + path, {
        method: body ? "POST" : "GET",
        signal,
        redirect: "error",
        cache: "no-store",
        headers: {
            ...(body && { "Content-Type": "application/json" }),
            ...(key && { "x-api-key": key }),
        },
        body: body && JSON.stringify(body),
    });
    if (!response.ok) throw Error("unavailable");
    return response.json();
}

// Cache only public native-token prices. Never reuse an account-specific
// quote or a request bound to another browser's cancellation signal.
const prices = new Map<string, { price: bigint; expires: number }>();
async function getPrice(asset: FundingAsset, signal: AbortSignal, key: string) {
    const cached = prices.get(asset.symbol);
    if (cached?.expires > Date.now()) return cached.price;
    const query = new URLSearchParams({
        chainId: String(asset.id),
        address: asset.token,
    });
    const raw = await request(
        "/currencies/token/price/v2?" + query,
        signal,
        key
    );
    const price = scaled(decimal.parse(raw?.price), 18);
    if (!price || signal.aborted) throw Error("unavailable");
    prices.set(asset.symbol, { price, expires: Date.now() + 15000 });
    return price;
}

const destination = { id: CHAIN, token: OUSD, decimals: 6 };
const keylessSunset = Date.UTC(2027, 1, 23);

export async function readFundingQuotes(
    { owner, amount, routes }: z.infer<typeof fundingRequest>,
    parent: AbortSignal
): Promise<FundingQuote[]> {
    const key = process.env.RELAY_API_KEY?.trim();
    // No credential downgrade on provider errors. /price only supports the
    // keyless transition period documented in Relay's quote v3 migration.
    if (!key && Date.now() >= keylessSunset) return [];
    const target = scaled(amount, 6);
    const pending = new Map<string, Promise<bigint>>();
    const quotes: FundingQuote[] = [];
    async function quote(
        { id, kind, source }: z.infer<typeof route>,
        signal: AbortSignal
    ) {
        const asset = fundingAsset(id, kind);
        let input = target;
        if (kind === NATIVE) {
            if (!pending.has(asset.symbol))
                pending.set(asset.symbol, getPrice(asset, signal, key));
            const price = await pending.get(asset.symbol);
            input = (target * 10n ** BigInt(asset.decimals + 12)) / price;
            if (!input) return;
        }
        const raw = await request(key ? "/quote/v3" : "/price", signal, key, {
            user: source,
            recipient: owner,
            originChainId: id,
            originCurrency: asset.token,
            destinationChainId: CHAIN,
            destinationCurrency: OUSD.toLowerCase(),
            amount: input.toString(),
            tradeType: "EXACT_INPUT",
            ...(key && { indicativeQuote: true }),
        });
        const { details, originGas, fees } = estimate.parse(raw);
        const { sender, recipient, currencyIn, currencyOut } = details;
        // Only the v3 specification makes an omitted originGas mean zero.
        // The bridge and destination charges are already reflected in output.
        const gas = key ? originGas : fees?.gas;
        const output = BigInt(currencyOut.amount);
        const inputUsd = scaled(currencyIn.amountUsd, 6);
        if (
            (id === solanaId ? sender !== source : !same(sender, source)) ||
            !same(owner, recipient) ||
            !matches(currencyIn, asset) ||
            !matches(currencyOut, destination) ||
            currencyIn.amount !== input.toString() ||
            !output ||
            output * 100n > target * 101n ||
            inputUsd * 100n < target * 99n ||
            inputUsd * 100n > target * 101n ||
            (!key && !gas) ||
            (gas && !matches(gas, fundingAsset(id, NATIVE))) ||
            signal.aborted
        )
            return;
        const gasUsd = gas ? scaled(gas.amountUsd, 6, true) : 0n;
        if (gas && (gas.amount === "0") !== (gasUsd === 0n)) return;
        quotes.push({
            id,
            kind,
            source,
            input: input.toString(),
            output: output.toString(),
            gas: gas?.amount ?? "0",
            gasUsd: gasUsd.toString(),
            inputUsd: inputUsd.toString(),
            expires: Math.floor(Date.now() / 1000) + 25,
        });
    }
    // Bound fan-out and keep the estimates that finish before the deadline.
    // A missing price, unsupported pair or outage only removes that route.
    let next = 0;
    await withScreenDeadline(
        5000,
        async (signal) => {
            async function worker() {
                while (!signal.aborted && next < routes.length) {
                    await quote(routes[next++], signal).catch(() => {});
                }
            }
            await Promise.all(
                Array.from({ length: Math.min(4, routes.length) }, worker)
            );
        },
        parent
    ).catch(() => {});
    return quotes;
}
