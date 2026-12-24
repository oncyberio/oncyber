// Where Polymarket lets people place orders. From Polymarket's published
// rules (docs.polymarket.com/api-reference/geoblock, read 2026-12-24):
// orders from these places are rejected, so the trade panel says so before
// anyone signs. Polymarket's own check stays the final word.

/** No trading at all, not even closing a position. */
const BLOCKED = new Set(["IR", "SY", "CU", "KP"]);
const BLOCKED_REGIONS = new Set(["UA-43", "UA-14", "UA-09"]);
/** Close-only: existing positions can be closed, no new ones. */
const CLOSE_ONLY = new Set([
    "AU",
    "BY",
    "BE",
    "BI",
    "BR",
    "CF",
    "CD",
    "ET",
    "FR",
    "DE",
    "IQ",
    "IT",
    "LB",
    "LY",
    "MM",
    "NZ",
    "NI",
    "PL",
    "RU",
    "SG",
    "SO",
    "SK",
    "SS",
    "SD",
    "TW",
    "TH",
    "GB",
    "US",
    "UM",
    "VE",
    "YE",
    "ZW",
]);
const CLOSE_ONLY_REGIONS = new Set(["CA-BC", "CA-ON", "CA-AB", "CA-QC"]);
/** Close-only on Polymarket's own site, but its API takes orders. */
const SITE_ONLY = new Set(["IE", "JP", "NL", "KR"]);

export type TradingAccess =
    | { trade: true; country: string | null; note?: string }
    | {
          trade: false;
          country: string | null;
          reason: "blocked" | "close-only" | "unknown";
      };

export function tradingAccess(
    country?: string | null,
    region?: string | null
): TradingAccess {
    const c =
        typeof country === "string" && /^[A-Z]{2}$/.test(country)
            ? country
            : null;
    if (!c) return { trade: false, country: null, reason: "unknown" };
    const r =
        typeof region === "string" && region
            ? `${c}-${region.toUpperCase()}`
            : null;
    if (BLOCKED.has(c) || (r && BLOCKED_REGIONS.has(r)))
        return { trade: false, country: c, reason: "blocked" };
    if (CLOSE_ONLY.has(c) || (r && CLOSE_ONLY_REGIONS.has(r)))
        return { trade: false, country: c, reason: "close-only" };
    if (SITE_ONLY.has(c))
        return {
            trade: true,
            country: c,
            note: "Polymarket's own site limits trading here.",
        };
    return { trade: true, country: c };
}
