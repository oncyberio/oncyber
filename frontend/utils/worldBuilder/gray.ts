// Server and read-only operator CLI only. All money in this module is integer
// micro-USD unless explicitly named USD. No keys or account details in the UI.
export const million = 1_000_000;
export const grayOrigin = "https://api.gray.ai/v1";

type Env = Record<string, string | undefined>;

function money(value: string | undefined, fallback: string) {
    const text = value?.trim() || fallback;
    if (!/^\d{1,7}(\.\d{1,6})?$/.test(text)) return NaN;
    const [whole, fraction = ""] = text.split(".");
    return Number(whole) * million + Number(fraction.padEnd(6, "0"));
}

export function grayLimits(env: Env = process.env) {
    const limits = {
        input: money(env.GRAY_MAX_INPUT_PER_MILLION_USD, "0.50"),
        output: money(env.GRAY_MAX_OUTPUT_PER_MILLION_USD, "2"),
        request: money(env.GRAY_MAX_REQUEST_USD, "0.02"),
        personal: money(env.GRAY_USER_DAILY_USD, "0.10"),
        shared: money(env.GRAY_DAILY_USD, "1"),
        floor: money(env.GRAY_MIN_BALANCE_USD, "1"),
    };
    return Object.values(limits).every(Number.isSafeInteger) &&
        limits.input > 0 &&
        limits.output > 0
        ? limits
        : null;
}

export type Limits = NonNullable<ReturnType<typeof grayLimits>>;

// Gray applies these buyer price ceilings while choosing a host. A live
// catalog quote alone can't constrain what a later routed call can cost.
export function routing({ input, output }: Limits) {
    return JSON.stringify({
        mode: "flex",
        trusted_hosts: true,
        price_overflow: "capped",
        max_price: {
            input_microusd_per_million: input,
            output_microusd_per_million: output,
        },
    });
}

export function atCeiling(limits: Limits, input: number, output: number) {
    const total = limits.input * input + limits.output * output;
    if (!Number.isSafeInteger(total) || total < 0)
        throw new Error("Invalid token costs.");
    return Math.ceil(total / million);
}

// This is a conservative hold for a text-only two-message request, including
// space for the chat template. The provider's own key limit remains important.
export function requestHold(
    limits: Limits,
    brief: string,
    context: string,
    maxTokens: number
) {
    return atCeiling(
        limits,
        Buffer.byteLength(brief) + Buffer.byteLength(context) + 1024,
        maxTokens
    );
}

function amount(raw: unknown) {
    if (
        typeof raw !== "number" &&
        !(typeof raw === "string" && /^-?\d+(\.\d+)?$/.test(raw))
    )
        return NaN;
    const value = Number(raw);
    return Number.isFinite(value) ? value : NaN;
}

export async function grayGet(
    path: "key" | "models",
    key: string,
    fetcher: typeof fetch = fetch
) {
    if (!key?.trim()) throw new Error("Set GRAY_API_KEY on the server.");
    const res = await fetcher(grayOrigin + "/" + path, {
        headers: { Authorization: "Bearer " + key, Accept: "application/json" },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
    });
    if (!res.ok)
        throw new Error("Gray " + path + " check failed (" + res.status + ").");
    return (await res.json()).data;
}

/** Account credits and the key's spend window are distinct limits. */
export function availableMicros(data: any, floor: number) {
    const balance = amount(data?.balance);
    let left = Math.floor(balance * million) - floor;
    if (data?.limit != null) {
        const limit = amount(data.limit),
            usage = amount(data.usage);
        if (!(limit > 0 && usage >= 0))
            throw new Error("Invalid Gray key limit.");
        left = Math.min(
            left,
            Math.floor(limit * million) - Math.ceil(usage * million)
        );
    }
    if (!Number.isSafeInteger(left)) throw new Error("Invalid Gray balance.");
    return Math.max(0, left);
}
