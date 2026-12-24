import type { Book, Level, Market, Side } from "./market";

/** What an order taken from the book right now would come to. */
export interface Quote {
    side: Side;
    shares: number;
    /** Average price of a share, before the fee. */
    price: number;
    /** The furthest price the order reaches. */
    worst: number;
    fee: number;
    /** Dollars that leave the balance (buy) or reach it (sell). */
    total: number;
}
export type QuoteProblem = "empty" | "thin" | "small";

/** Polymarket's smallest order to buy at the market's price, in dollars. */
export const SMALLEST = 1;

const cents = (n: number) => Math.round(n * 100) / 100;
/** Shares are counted in hundredths and never rounded in the visitor's favour. */
const lots = (n: number) => Math.floor(n * 100 + 1e-6) / 100;

/** Polymarket's taker fee per share at a price. */
export const feeAt = ({ rate, exponent }: Market["fee"], price: number) =>
    rate * Math.pow(price * (1 - price), exponent);

function finish(
    market: Market,
    side: Side,
    taken: Level[],
    whole: boolean
): Quote | QuoteProblem {
    if (!taken.length) return "empty";
    let shares = 0,
        value = 0,
        fee = 0;
    for (const { price, size } of taken) {
        shares += size;
        value += price * size;
        fee += size * feeAt(market.fee, price);
    }
    if (!whole) return "thin";
    const count = lots(shares);
    if (count < 0.01) return "small";
    fee = cents(fee);
    return {
        side,
        shares: count,
        price: value / shares,
        worst: taken[taken.length - 1].price,
        fee,
        total: cents(side === "buy" ? value + fee : Math.max(0, value - fee)),
    };
}

/** Spends `dollars`, the fee included, on the cheapest shares offered. */
export function quoteBuy(market: Market, book: Book, dollars: number) {
    if (dollars < SMALLEST) return "small";
    const taken: Level[] = [];
    let left = dollars;
    for (const { price, size } of book.asks) {
        const each = price + feeAt(market.fee, price);
        const take = Math.min(size, left / each);
        taken.push({ price, size: take });
        left -= take * each;
        if (left < 0.005) break;
    }
    return finish(market, "buy", taken, left < 0.005);
}

/** Sells `shares` to the highest bids. */
export function quoteSell(market: Market, book: Book, shares: number) {
    const taken: Level[] = [];
    let left = shares;
    for (const { price, size } of book.bids) {
        const take = Math.min(size, left);
        taken.push({ price, size: take });
        left -= take;
        if (left < 1e-6) break;
    }
    return finish(market, "sell", taken, left < 1e-6);
}

/** Whether a fresh quote is worse than the one agreed to by over a cent a share. */
export const slipped = (agreed: Quote, now: Quote) =>
    agreed.side === "buy"
        ? now.price > agreed.price + 0.01
        : now.price < agreed.price - 0.01;
