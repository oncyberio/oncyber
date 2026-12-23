import { z } from "zod";
import { maxOutput, swapTerms } from "../../../birdwatch/privySwap";
import { tempoSwapGas } from "../../../birdwatch/privySwapGas";
import { withScreenDeadline } from "../../mainnet/screen";
import { same } from "../../mainnet/terms";
import { deliveryFor, type Principal } from "./identity";
import { gameSubject } from "./oncyberSession";
import { tempoSigner } from "./tempoAccount";

export type SwapQuote = {
    owner: string;
    units: string;
    estimated: string;
    minimum: string;
    expires: number;
    gas?: string;
    gasAsset?: string;
};

// Keep this read-only even for the quota. Count attempts before any Privy
// lookup, using only opaque subjects for the current minute on this instance.
const counts = new Map<string, number>();
let minute: number;
function reserve(sub: string) {
    const now = Math.floor(Date.now() / 60000);
    if (now !== minute) {
        counts.clear();
        minute = now;
    }
    const used = counts.get(sub) ?? 0;
    if (used >= 12 || (!used && counts.size >= 1024)) return false;
    counts.set(sub, used + 1);
    return true;
}

const integer = z
    .string()
    .refine((s) => /^(0|[1-9]\d{0,77})$/.test(s) && BigInt(s) < 1n << 256n);
const response = z.object({
    caip2: z.string(),
    destination_caip2: z.string(),
    input_token: z.string(),
    output_token: z.string(),
    input_amount: integer,
    est_output_amount: integer,
    minimum_output_amount: integer,
    expires_at: z.number().int().positive().max(253402300799),
    estimated_gas: z
        .object({
            base_amount: integer,
            gas_asset: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,15}$/),
            amount: z.unknown().optional(),
        })
        .optional(),
    destination_address: z.string().optional(),
    wallet_id: z.string().optional(),
});

function project(
    raw: unknown,
    terms: ReturnType<typeof swapTerms>,
    owner: string,
    walletId: string
): SwapQuote | 406 | 422 {
    const parsed = response.safeParse(raw);
    if (!parsed.success) return 422;
    const q = parsed.data;
    const estimated = BigInt(q.est_output_amount);
    const minimum = BigInt(q.minimum_output_amount);
    const now = Math.floor(Date.now() / 1000);
    if (
        q.caip2 !== terms.source.caip2 ||
        q.destination_caip2 !== terms.destination.caip2 ||
        !same(q.input_token, terms.source.asset_address) ||
        q.output_token !== terms.destination.asset_address ||
        q.input_amount !== terms.base_amount ||
        (q.destination_address !== undefined &&
            !same(q.destination_address, owner)) ||
        (q.wallet_id !== undefined && q.wallet_id !== walletId) ||
        estimated > maxOutput ||
        minimum <= 0n ||
        minimum > estimated ||
        minimum < (estimated * BigInt(10000 - terms.slippage_bps)) / 10000n ||
        q.expires_at <= now
    )
        return 422;
    const gas = q.estimated_gas && tempoSwapGas(q.estimated_gas);
    if (typeof gas === "string") {
        // Only a short, validated symbol and fixed reason. Never log the
        // quote, amounts, account, wallet or provider error.
        console.warn("Tempo swap gas rejected", gas, q.estimated_gas.gas_asset);
        return 406;
    }
    return {
        owner,
        units: q.input_amount,
        estimated: q.est_output_amount,
        minimum: q.minimum_output_amount,
        expires: Math.min(q.expires_at, now + 45),
        ...(gas !== undefined && {
            gas: gas.toString(),
            gasAsset:
                q.estimated_gas.gas_asset.toUpperCase() === "OUSD"
                    ? "OUSD"
                    : "USD",
        }),
    };
}

// Called only after both Oncyber cookie checks. A missing mapping is final:
// never create a user, issue a JWT or fall back to another wallet.
export async function readSwapQuote(
    credentials: { appId: string; appSecret: string },
    person: Principal,
    units: string
): Promise<SwapQuote | 403 | 406 | 422 | 424 | 429 | 502 | 503> {
    const sub = gameSubject(credentials.appId, person.id);
    if (!reserve(sub)) return 429;
    try {
        return await withScreenDeadline(9000, async (signal) => {
            const { PrivyClient } = await import("./provider");
            const client = (appSecret: string) =>
                new PrivyClient({
                    appId: credentials.appId,
                    appSecret,
                    logLevel: "off",
                    maxRetries: 0,
                    timeout: 5000,
                    fetchOptions: { redirect: "error", cache: "no-store" },
                });
            const privy = client(credentials.appSecret);
            const user = await privy
                .users()
                .getByCustomAuthID({ custom_user_id: sub })
                .catch((error) => {
                    if (error?.status === 404) return null;
                    throw error;
                });
            if (
                !user ||
                typeof user.id !== "string" ||
                !/^did:privy:\S+$/.test(user.id) ||
                user.is_guest ||
                user.frozen_at != null ||
                !Array.isArray(user.linked_accounts)
            )
                return 403;
            if (signal.aborted) return 503;
            const links = await tempoSigner(privy, person, user, sub).catch(
                (error) => {
                    // Privy API errors (including connection failures) have
                    // a status field. Local binding failures deny the account.
                    if (error && typeof error === "object" && "status" in error)
                        throw error;
                    return null;
                }
            );
            if (!links || typeof links === "string") return 403;
            const wallet = deliveryFor(person, user.id, links, "tempo", sub);
            if (
                wallet.needs !== "ready" ||
                typeof wallet.walletId !== "string" ||
                !/^[A-Za-z0-9_-]{1,128}$/.test(wallet.walletId)
            )
                return 403;
            const terms = swapTerms(wallet.wallet, BigInt(units));
            if (signal.aborted) return 503;
            try {
                // The preview can use a separate app secret for the quote
                // POST. Never use it to check identity or submit a swap.
                const key = process.env.PRIVY_TEMPO_SWAP_SECRET?.trim();
                const quotes = key ? client(key) : privy;
                const raw = await quotes
                    .wallets()
                    .swaps()
                    .quote(wallet.walletId, terms);
                return project(raw, terms, wallet.wallet, wallet.walletId);
            } catch (error) {
                // Distinguish a known app permission problem from an
                // unrelated denial (e.g. IP allowlist) without logging or
                // forwarding the provider's error body.
                if (
                    error?.status === 403 &&
                    error.error?.code === "insufficient_app_secret_permissions"
                )
                    return 424;
                if (error?.status === 401 || error?.status === 403) return 502;
                if ([400, 404, 422].includes(error?.status)) return 422;
                throw error;
            }
        });
    } catch (error) {
        return error?.status === 429 ? 429 : 503;
    }
}
