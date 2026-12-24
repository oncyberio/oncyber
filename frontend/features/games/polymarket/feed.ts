// The live market feed for the Polymarket world: Polymarket's public lists
// (no keys), a few busy markets per category, cached for half a minute.

import { CATEGORIES, interleave, pickMarkets, type Market } from "./markets";

const GAMMA = "https://gamma-api.polymarket.com";
const DATA = "https://data-api.polymarket.com";
const FRESH_MS = 30_000;
const PER_CATEGORY = 4;

let cached: { at: number; markets: Market[] } | null = null;
let pending: Promise<Market[]> | null = null;

async function getJson(url: string, ms = 6000): Promise<unknown> {
    const res = await fetch(url, {
        signal: AbortSignal.timeout(ms),
        headers: { accept: "application/json" },
    });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res.json();
}

/** Last day of the Yes price, hourly, as 0..1 numbers (at most 48). */
async function history(token: string): Promise<number[] | undefined> {
    try {
        const data: any = await getJson(
            `${DATA}/v2/prices-history?token_id=${token}&interval=1d&bucket_seconds=3600`,
            4000
        );
        const points = Array.isArray(data?.data) ? data.data : [];
        const prices = points
            .map((p: any) => Number(p?.price))
            .filter((p: number) => Number.isFinite(p) && p >= 0 && p <= 1);
        return prices.length >= 2 ? prices.slice(-48) : undefined;
    } catch {
        return undefined;
    }
}

async function load(): Promise<Market[]> {
    const groups = await Promise.all(
        CATEGORIES.map(async ({ tag, label }) => {
            try {
                const events = await getJson(
                    `${GAMMA}/events?active=true&closed=false&archived=false` +
                        `&order=volume24hr&ascending=false&limit=20&tag_slug=${tag}`
                );
                return pickMarkets(events, label, PER_CATEGORY);
            } catch {
                return [];
            }
        })
    );
    const markets = interleave(groups);
    await Promise.all(
        markets.map(async (m) => {
            m.history = await history(m.tokens[0]);
        })
    );
    return markets;
}

/** Fresh markets, or the last good list when Polymarket is slow. */
export async function liveMarkets(): Promise<Market[]> {
    if (cached && Date.now() - cached.at < FRESH_MS) return cached.markets;
    pending ??= load()
        .then((markets) => {
            if (markets.length) cached = { at: Date.now(), markets };
            return markets.length ? markets : cached?.markets ?? [];
        })
        .finally(() => {
            pending = null;
        });
    return pending;
}

export function findMarket(markets: Market[], id: string) {
    return markets.find((m) => m.id === id) ?? null;
}
