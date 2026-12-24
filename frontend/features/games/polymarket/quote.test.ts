import { readBook, readMarket, type Book, type Market } from "./market";
import { feeAt, quoteBuy, quoteSell, slipped, type Quote } from "./quote";
import { fresh, held, parse, settle, START, trade } from "./practice";
import { readRegion } from "./region";

const raw = {
    id: "7547086",
    question: "Boxing: Paul vs. Doumbé",
    outcomes: '["Paul", "Doumbé"]',
    clobTokenIds: '["778850", "778851"]',
    outcomePrices: '["0.745", "0.255"]',
    active: true,
    closed: false,
    acceptingOrders: true,
    enableOrderBook: true,
    feesEnabled: true,
    feeSchedule: { rate: 0.05, exponent: 1 },
    events: [{ slug: "boxing" }],
};
const market = readMarket(raw) as Market;
const book: Book = {
    asks: [
        { price: 0.5, size: 10 },
        { price: 0.6, size: 100 },
    ],
    bids: [
        { price: 0.4, size: 10 },
        { price: 0.3, size: 5 },
    ],
};

test("a market is read, or refused whole", () => {
    expect(market).toMatchObject({
        outcomes: ["Paul", "Doumbé"],
        tokens: ["778850", "778851"],
        open: true,
        paid: null,
        fee: { rate: 0.05, exponent: 1 },
    });
    expect(readMarket({ ...raw, id: "../x" })).toBeNull();
    expect(readMarket({ ...raw, clobTokenIds: '["1"]' })).toBeNull();
    expect(readMarket({ ...raw, outcomePrices: '["2","0"]' })).toBeNull();
    expect(readMarket({ ...raw, acceptingOrders: false })?.open).toBe(false);
    expect(
        readMarket({ ...raw, closed: true, outcomePrices: '["1","0"]' })?.paid
    ).toEqual([1, 0]);
});

test("a book is sorted best first and drops nonsense", () => {
    expect(
        readBook({
            bids: [
                { price: "0.1", size: "5" },
                { price: "0.4", size: "1" },
            ],
            asks: [
                { price: "0.9", size: "1" },
                { price: "0.5", size: "0" },
                { price: "0.6", size: "2" },
            ],
        })
    ).toEqual({
        bids: [
            { price: 0.4, size: 1 },
            { price: 0.1, size: 5 },
        ],
        asks: [
            { price: 0.6, size: 2 },
            { price: 0.9, size: 1 },
        ],
    });
    expect(readBook({ error: "no book" })).toBeNull();
});

test("buying spends the amount asked for, the fee inside it", () => {
    const small = quoteBuy(market, book, 5) as Quote;
    expect(feeAt(market.fee, 0.5)).toBeCloseTo(0.0125);
    expect(small.shares).toBe(9.75);
    expect(small.total).toBe(5);
    expect(small.fee).toBe(0.12);
    // Past the first level, the average climbs toward the second.
    const big = quoteBuy(market, book, 20) as Quote;
    expect(big.price).toBeGreaterThan(0.5);
    expect(big.price).toBeLessThan(0.6);
    expect(big.worst).toBe(0.6);
    expect(big.total).toBe(20);
});

test("an order the book can't fill is not quoted", () => {
    expect(quoteBuy(market, book, 0.5)).toBe("small");
    expect(quoteBuy(market, book, 5000)).toBe("thin");
    expect(quoteBuy(market, { asks: [], bids: [] }, 5)).toBe("empty");
    expect(quoteSell(market, book, 16)).toBe("thin");
});

test("selling pays the bids, less the fee", () => {
    const sale = quoteSell(market, book, 12) as Quote;
    expect(sale.price).toBeCloseTo(4.6 / 12);
    expect(sale.fee).toBe(0.14);
    expect(sale.total).toBe(4.46);
});

test("a price that moved by over a cent is asked about again", () => {
    const at = (price: number, side: "buy" | "sell") =>
        ({ price, side } as Quote);
    expect(slipped(at(0.5, "buy"), at(0.505, "buy"))).toBe(false);
    expect(slipped(at(0.5, "buy"), at(0.52, "buy"))).toBe(true);
    expect(slipped(at(0.5, "buy"), at(0.4, "buy"))).toBe(false);
    expect(slipped(at(0.5, "sell"), at(0.48, "sell"))).toBe(true);
});

test("practice money buys, sells and is paid out", () => {
    const bought = trade(
        fresh(),
        market,
        0,
        quoteBuy(market, book, 5) as Quote
    );
    expect(bought.cash).toBe(START - 5);
    expect(held(bought, market.id, 0)).toMatchObject({ shares: 9.75, cost: 5 });
    const some = { ...(quoteSell(market, book, 4) as Quote) };
    const sold = trade(bought, market, 0, some);
    expect(held(sold, market.id, 0).shares).toBe(5.75);
    expect(sold.cash).toBe(START - 5 + some.total);
    expect(trade(sold, market, 0, { ...some, shares: 6 })).toBeNull();
    expect(
        trade(
            { cash: 1, positions: [] },
            market,
            0,
            quoteBuy(market, book, 5) as Quote
        )
    ).toBeNull();
    const won = settle(sold, [{ ...market, paid: [1, 0] }]);
    expect(won.positions).toEqual([]);
    expect(won.cash).toBeCloseTo(sold.cash + 5.75);
    expect(settle(sold, [market])).toBe(sold);
});

test("a stored balance that can't be read starts again", () => {
    expect(parse("{")).toEqual(fresh());
    expect(parse(null)).toEqual(fresh());
    expect(parse('{"cash":-5,"positions":[]}')).toEqual(fresh());
    expect(parse('{"cash":12,"positions":[]}').cash).toBe(12);
});

test("where orders are taken is Polymarket's answer, or unknown", () => {
    expect(readRegion({ blocked: true, country: "US" })).toEqual({
        state: "closed",
        country: "United States",
    });
    expect(readRegion({ blocked: false, country: "AE" }).state).toBe("open");
    expect(readRegion({ blocked: "no", country: "AE" }).state).toBe("unknown");
    expect(readRegion(null).state).toBe("unknown");
});
