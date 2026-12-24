/**
 * Whether Polymarket takes orders from where the visitor is. Polymarket
 * answers for the address the request comes from, so the visitor's own
 * browser has to ask; the answer is used here and kept nowhere.
 */
const GEOBLOCK = "https://polymarket.com/api/geoblock";

export type Region =
    | { state: "open" | "closed"; country: string }
    | { state: "unknown" };

export function readRegion(raw: any): Region {
    if (
        typeof raw?.blocked !== "boolean" ||
        !/^[A-Z]{2}$/.test(raw.country ?? "")
    )
        return { state: "unknown" };
    let country: string = raw.country;
    try {
        country =
            new Intl.DisplayNames(["en"], { type: "region" }).of(country) ??
            country;
    } catch {}
    return { state: raw.blocked ? "closed" : "open", country };
}

export async function fetchRegion(signal: AbortSignal): Promise<Region> {
    try {
        const answer = await fetch(GEOBLOCK, {
            signal,
            credentials: "omit",
            referrerPolicy: "no-referrer",
            cache: "no-store",
        });
        return answer.ok
            ? readRegion(await answer.json())
            : { state: "unknown" };
    } catch {
        return { state: "unknown" };
    }
}
