import type { AiUsage } from "@utils/worldScripts/server";
import type { Invoice } from "./creditLedger";
import { grayGet, million } from "./gray";

function tokenRate(model: any, name: string) {
    const direct = model?.pricing_per_million?.[name];
    const raw = direct ?? model?.pricing?.[name];
    if (typeof raw !== "number" && !(typeof raw === "string" && raw.trim()))
        return NaN;
    const rate = Number(raw) * (direct == null ? million : 1);
    return rate >= 0 && Number.isFinite(rate) ? rate : NaN;
}

// A catalog rate in dollars per million tokens is the same number of
// microdollars per token. Operator risk limits never set the retail price.
export function catalogMicros(catalog: unknown, usage: AiUsage) {
    const { promptTokens, completionTokens, model } = usage;
    if (
        !Array.isArray(catalog) ||
        ![promptTokens, completionTokens].every(
            (n) => Number.isSafeInteger(n) && n > 0
        )
    )
        return null;
    const row = catalog.find((entry) => entry?.id === model);
    const input = tokenRate(row, "prompt"),
        output = tokenRate(row, "completion");
    const estimate = Math.ceil(
        promptTokens * input + completionTokens * output
    );
    return Number.isSafeInteger(estimate) ? estimate : null;
}

/** The charged amount is capped again by the original per-job hold.
 * When metering is unavailable, the site absorbs that cost. */
export async function invoiceFor(
    provider: string,
    usage: AiUsage
): Promise<Invoice> {
    const fields = { provider, model: usage.model };
    const micros = Math.ceil(usage.costUsd * million);
    if (usage.costUsd != null && Number.isSafeInteger(micros) && micros >= 0)
        return { ...fields, basis: "reported", chargeMicros: micros };
    if (provider === "gray") {
        const catalog = await grayGet(
            "models",
            process.env.GRAY_API_KEY?.trim()
        ).catch(() => null);
        const estimated = catalogMicros(catalog, usage);
        if (estimated != null)
            return { ...fields, basis: "catalog", chargeMicros: estimated };
    }
    return { ...fields, basis: "unpriced", chargeMicros: 0 };
}
