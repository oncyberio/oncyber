// Polymarket markets for the Polymarket world: read from Polymarket's
// public market list (Gamma), kept to plain two-outcome markets that are
// open for trading, with the few fields the world and the trade panel use.

export const CATEGORIES = [
    { tag: "sports", label: "Sports" },
    { tag: "politics", label: "Politics" },
    { tag: "crypto", label: "Crypto" },
] as const;

/** One market as the host keeps it. `tokens` and the rest stay on the host. */
export type Market = {
    id: string;
    slug: string;
    eventSlug: string;
    event: string;
    category: string;
    question: string;
    outcomes: [string, string];
    prices: [number, number];
    tokens: [string, string];
    negRisk: boolean;
    tick: number;
    minSize: number;
    volume: number;
    change: number;
    endDate: string | null;
    image: string | null;
    history?: number[];
};

/** What enters the world's frame: public, display-only. */
export type PublicMarket = Pick<
    Market,
    | "id"
    | "category"
    | "question"
    | "outcomes"
    | "prices"
    | "volume"
    | "change"
    | "history"
>;

const json = (v: unknown): unknown => {
    if (typeof v !== "string") return v;
    try {
        return JSON.parse(v);
    } catch {
        return null;
    }
};
const num = (v: unknown): number | null => {
    const n = typeof v === "string" ? Number(v) : v;
    return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const text = (v: unknown, max = 200) =>
    typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** A market from a Gamma event's `markets` entry, or null when unusable. */
export function readMarket(
    m: any,
    event: any,
    category: string
): Market | null {
    if (!m || typeof m !== "object") return null;
    if (m.closed || m.active === false || m.archived) return null;
    if (m.enableOrderBook === false || m.acceptingOrders === false) return null;
    const outcomes = json(m.outcomes);
    const prices = (json(m.outcomePrices) as unknown[] | null)?.map(num);
    const tokens = json(m.clobTokenIds);
    if (
        !Array.isArray(outcomes) ||
        outcomes.length !== 2 ||
        !Array.isArray(prices) ||
        prices.length !== 2 ||
        prices.some((p) => p === null) ||
        !Array.isArray(tokens) ||
        tokens.length !== 2 ||
        tokens.some((t) => typeof t !== "string" || !/^\d{1,80}$/.test(t))
    )
        return null;
    const id = text(String(m.id ?? ""), 40);
    const question = text(m.question, 160);
    if (!id || !question) return null;
    const tick = num(m.orderPriceMinTickSize) ?? 0.01;
    return {
        id,
        slug: text(m.slug, 160),
        eventSlug: text(event?.slug, 160),
        event: text(event?.title, 160),
        category,
        question,
        outcomes: [text(outcomes[0], 40), text(outcomes[1], 40)],
        prices: [prices[0] as number, prices[1] as number],
        tokens: [tokens[0], tokens[1]],
        negRisk: m.negRisk === true || event?.negRisk === true,
        tick: tick > 0 && tick < 1 ? tick : 0.01,
        minSize: num(m.orderMinSize) ?? 5,
        volume: num(m.volume24hr) ?? 0,
        change: num(m.oneDayPriceChange) ?? 0,
        endDate: typeof m.endDate === "string" ? m.endDate : null,
        image:
            typeof m.image === "string" && m.image.startsWith("https://")
                ? m.image
                : null,
    };
}

/**
 * The plaza's picks from one category's events: one market per event (its
 * busiest), only undecided ones (the first price between 8% and 92%), busiest
 * first.
 */
export function pickMarkets(
    events: unknown,
    category: string,
    count: number
): Market[] {
    if (!Array.isArray(events)) return [];
    const picks: Market[] = [];
    for (const event of events) {
        const markets = Array.isArray(event?.markets) ? event.markets : [];
        const usable = markets
            .map((m: any) => readMarket(m, event, category))
            .filter(
                (m: Market | null): m is Market =>
                    !!m && m.prices[0] >= 0.08 && m.prices[0] <= 0.92
            )
            .sort((a: Market, b: Market) => b.volume - a.volume);
        if (usable[0]) picks.push(usable[0]);
    }
    return picks.sort((a, b) => b.volume - a.volume).slice(0, count);
}

/** Interleave categories so neighbouring tables show different kinds. */
export function interleave(groups: Market[][]): Market[] {
    const out: Market[] = [];
    for (let i = 0; groups.some((g) => i < g.length); i++)
        for (const g of groups) if (g[i]) out.push(g[i]);
    return out;
}

export function publicMarket(m: Market): PublicMarket {
    return {
        id: m.id,
        category: m.category,
        question: m.question,
        outcomes: m.outcomes,
        prices: m.prices,
        volume: m.volume,
        change: m.change,
        ...(m.history?.length ? { history: m.history } : {}),
    };
}

/** The market's page on Polymarket. */
export function marketLink(m: Pick<Market, "eventSlug" | "slug">): string {
    const slug = (m.eventSlug || m.slug).replace(/[^a-z0-9-]/gi, "");
    return `https://polymarket.com/event/${slug}`;
}

/**
 * What a buy of `dollars` at `price` gets: whole cents of shares rounded
 * down, each paying $1 if the outcome happens. An estimate before fees and
 * the order book's depth.
 */
export function buyEstimate(dollars: number, price: number) {
    if (!(dollars > 0) || !(price > 0 && price < 1)) return null;
    const shares = Math.floor((dollars / price) * 100) / 100;
    return { shares, payout: shares, profit: shares - dollars };
}
