/**
 * A Polymarket market and its order book, as this page reads them. The
 * world in the frame only names a market: every word and price on the trade
 * panel comes from here, read by the page from Polymarket's public API.
 */
export const GAMMA = "https://gamma-api.polymarket.com";
export const CLOB = "https://clob.polymarket.com";

export type Side = "buy" | "sell";
export type Outcome = 0 | 1;

export interface Market {
    id: string;
    question: string;
    /** Its event's page on Polymarket, where the rules are. */
    slug: string;
    /** Polymarket's name for each answer: "Yes" and "No", or two teams. */
    outcomes: [string, string];
    /** The token traded for each answer. */
    tokens: [string, string];
    prices: [number, number];
    /** Takes orders now. */
    open: boolean;
    /** Paid out: each answer's worth, 0 to 1. */
    paid: [number, number] | null;
    ends: number | null;
    /** Polymarket's taker fee: shares x rate x (price x (1 - price)) ^ exponent. */
    fee: { rate: number; exponent: number };
    tick: number;
    /** Which of Polymarket's two exchange contracts settles it. */
    negRisk: boolean;
}

export interface Level {
    price: number;
    size: number;
}
/** Best first on both sides. */
export interface Book {
    bids: Level[];
    asks: Level[];
}

const MARKET_ID = /^[0-9]{1,12}$/;
const TOKEN = /^[0-9]{1,80}$/;
export const isMarketId = (id: unknown): id is string =>
    typeof id === "string" && MARKET_ID.test(id);

function pairOf<T>(value: unknown, read: (v: unknown) => T | null) {
    let list = value;
    if (typeof value === "string")
        try {
            list = JSON.parse(value);
        } catch {
            return null;
        }
    if (!Array.isArray(list) || list.length !== 2) return null;
    const pair = list.map(read);
    return pair.includes(null) ? null : (pair as [T, T]);
}
const share = (value: unknown) => {
    const n = Number(value);
    return value !== "" && n >= 0 && n <= 1 ? n : null;
};
const words = (value: unknown) =>
    typeof value === "string" && value.trim()
        ? value.trim().slice(0, 240)
        : null;
const positive = (value: unknown, other: number) =>
    Number(value) > 0 ? Number(value) : other;

/** Null for anything that is not a two-answer market with an order book. */
export function readMarket(raw: any): Market | null {
    const question = words(raw?.question);
    const outcomes = pairOf(raw?.outcomes, words);
    const tokens = pairOf(raw?.clobTokenIds, (t) =>
        typeof t === "string" && TOKEN.test(t) ? t : null
    );
    const prices = pairOf(raw?.outcomePrices, share);
    const id = String(raw?.id ?? "");
    if (!isMarketId(id) || !question || !outcomes || !tokens || !prices)
        return null;
    const closed = raw.closed === true;
    // A paid-out market's prices are what each share was paid.
    const paid =
        closed && Math.abs(prices[0] + prices[1] - 1) < 1e-6 ? prices : null;
    const schedule = raw.feesEnabled === true ? raw.feeSchedule : null;
    const rate = Number(schedule?.rate);
    const ends = Date.parse(raw.endDate);
    const slug = raw.events?.[0]?.slug;
    return {
        id,
        question,
        slug:
            typeof slug === "string" && /^[a-z0-9-]{1,200}$/.test(slug)
                ? slug
                : "",
        outcomes,
        tokens,
        prices,
        open:
            !closed &&
            raw.active === true &&
            raw.acceptingOrders === true &&
            raw.enableOrderBook === true,
        paid,
        ends: Number.isFinite(ends) ? ends : null,
        fee: {
            rate: rate > 0 && rate < 1 ? rate : 0,
            exponent: positive(schedule?.exponent, 1),
        },
        tick: positive(raw.orderPriceMinTickSize, 0.01),
        negRisk: raw.negRisk === true,
    };
}

export function readBook(raw: any): Book | null {
    if (!Array.isArray(raw?.bids) || !Array.isArray(raw?.asks)) return null;
    const levels = (list: any[]) =>
        list
            .map((l) => ({ price: Number(l?.price), size: Number(l?.size) }))
            .filter((l) => l.price > 0 && l.price < 1 && l.size > 0);
    return {
        bids: levels(raw.bids).sort((a, b) => b.price - a.price),
        asks: levels(raw.asks).sort((a, b) => a.price - b.price),
    };
}

async function json(url: string, signal: AbortSignal) {
    const answer = await fetch(url, {
        signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
    });
    if (!answer.ok) throw Error("polymarket " + answer.status);
    return answer.json();
}

export async function fetchMarket(id: string, signal: AbortSignal) {
    if (!isMarketId(id)) throw Error("market");
    const market = readMarket(await json(`${GAMMA}/markets/${id}`, signal));
    if (market?.id !== id) throw Error("market");
    return market;
}

export async function fetchBook(token: string, signal: AbortSignal) {
    if (!TOKEN.test(token)) throw Error("token");
    const book = readBook(await json(`${CLOB}/book?token_id=${token}`, signal));
    if (!book) throw Error("book");
    return book;
}
