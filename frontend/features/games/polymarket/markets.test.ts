import { interleave, pickMarkets, publicMarket, readMarket } from "./markets";

const raw = (over: Record<string, unknown> = {}) => ({
    id: "123",
    slug: "will-it-rain",
    question: "Will it rain?",
    outcomes: '["Yes","No"]',
    outcomePrices: '["0.62","0.38"]',
    clobTokenIds: '["111","222"]',
    orderPriceMinTickSize: 0.01,
    orderMinSize: 5,
    volume24hr: 1000,
    active: true,
    closed: false,
    ...over,
});

describe("polymarket markets", () => {
    it("reads a two-outcome market", () => {
        const m = readMarket(raw(), { title: "Weather" }, "Sports");
        expect(m).toMatchObject({
            id: "123",
            outcomes: ["Yes", "No"],
            prices: [0.62, 0.38],
            tokens: ["111", "222"],
            tick: 0.01,
            event: "Weather",
        });
    });

    it("refuses closed, odd or broken markets", () => {
        expect(readMarket(raw({ closed: true }), {}, "x")).toBeNull();
        expect(
            readMarket(raw({ outcomes: '["A","B","C"]' }), {}, "x")
        ).toBeNull();
        expect(
            readMarket(raw({ clobTokenIds: '["abc","1"]' }), {}, "x")
        ).toBeNull();
        expect(readMarket(raw({ outcomePrices: "nope" }), {}, "x")).toBeNull();
        expect(readMarket(raw({ acceptingOrders: false }), {}, "x")).toBeNull();
    });

    it("picks the busiest undecided market per event", () => {
        const events = [
            {
                markets: [
                    raw({ id: "a", volume24hr: 5 }),
                    raw({ id: "b", volume24hr: 50 }),
                ],
            },
            { markets: [raw({ id: "c", outcomePrices: '["0.99","0.01"]' })] },
            { markets: [raw({ id: "d", volume24hr: 70 })] },
        ];
        expect(pickMarkets(events, "Sports", 4).map((m) => m.id)).toEqual([
            "d",
            "b",
        ]);
    });

    it("interleaves categories and keeps token ids off the public row", () => {
        const a = readMarket(raw({ id: "1" }), {}, "A")!;
        const b = readMarket(raw({ id: "2" }), {}, "B")!;
        const c = readMarket(raw({ id: "3" }), {}, "A")!;
        expect(interleave([[a, c], [b]]).map((m) => m.id)).toEqual([
            "1",
            "2",
            "3",
        ]);
        expect(publicMarket(a)).not.toHaveProperty("tokens");
    });
});
