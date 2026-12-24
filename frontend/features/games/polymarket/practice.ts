import type { Market, Outcome } from "./market";
import type { Quote } from "./quote";

/**
 * Practice money: real markets, real prices and fees, and a balance that is
 * worth nothing. It is kept in this browser and never leaves it.
 */
export const START = 1000;
const KEY = "oncyber:polymarket:practice:1";
const MOST = 60;

export interface Position {
    market: string;
    question: string;
    outcome: Outcome;
    name: string;
    shares: number;
    /** Dollars paid for the shares still held, fees included. */
    cost: number;
}
export interface Practice {
    cash: number;
    positions: Position[];
}

const cents = (n: number) => Math.round(n * 100) / 100;
const amount = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e9;

export const fresh = (): Practice => ({ cash: START, positions: [] });

export function held(book: Practice, market: string, outcome: Outcome) {
    return book.positions.find(
        (p) => p.market === market && p.outcome === outcome
    );
}

/** The balance after an order, or null when it doesn't cover it. */
export function trade(
    book: Practice,
    market: Pick<Market, "id" | "question" | "outcomes">,
    outcome: Outcome,
    quote: Quote
): Practice | null {
    const own = held(book, market.id, outcome);
    const rest = book.positions.filter((p) => p !== own);
    if (quote.side === "buy") {
        if (quote.total > book.cash || (!own && rest.length >= MOST))
            return null;
        return {
            cash: cents(book.cash - quote.total),
            positions: [
                {
                    market: market.id,
                    question: market.question,
                    outcome,
                    name: market.outcomes[outcome],
                    shares: cents((own?.shares ?? 0) + quote.shares),
                    cost: cents((own?.cost ?? 0) + quote.total),
                },
                ...rest,
            ],
        };
    }
    if (!own || quote.shares > own.shares + 1e-6) return null;
    const left = cents(own.shares - quote.shares);
    return {
        cash: cents(book.cash + quote.total),
        positions: left
            ? [
                  {
                      ...own,
                      shares: left,
                      cost: cents((own.cost * left) / own.shares),
                  },
                  ...rest,
              ]
            : rest,
    };
}

/** Pays out what has been decided. */
export function settle(book: Practice, markets: Market[]): Practice {
    const paid = new Map(
        markets.flatMap((m) => (m.paid ? [[m.id, m.paid] as const] : []))
    );
    if (!book.positions.some((p) => paid.has(p.market))) return book;
    let { cash } = book;
    const positions = book.positions.filter((p) => {
        const worth = paid.get(p.market);
        if (worth) cash += p.shares * worth[p.outcome];
        return !worth;
    });
    return { cash: cents(cash), positions };
}

/** Anything unreadable starts again from the opening balance. */
export function parse(text: string | null): Practice {
    try {
        const { cash, positions } = JSON.parse(text);
        if (
            amount(cash) &&
            Array.isArray(positions) &&
            positions.length <= MOST &&
            positions.every(
                (p) =>
                    typeof p.market === "string" &&
                    typeof p.question === "string" &&
                    typeof p.name === "string" &&
                    (p.outcome === 0 || p.outcome === 1) &&
                    amount(p.shares) &&
                    amount(p.cost)
            )
        )
            return { cash, positions };
    } catch {}
    return fresh();
}

export function load(): Practice {
    try {
        return parse(localStorage.getItem(KEY));
    } catch {
        return fresh();
    }
}

export function save(book: Practice) {
    try {
        localStorage.setItem(KEY, JSON.stringify(book));
    } catch {}
}
