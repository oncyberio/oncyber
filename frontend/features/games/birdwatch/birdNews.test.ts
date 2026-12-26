import { birdNews, birdStatus } from "./birdNews";
import type { BirdPurchase, Progress } from "./purchase";
import type { Receipt } from "./session";

const ziggy = {
    sanctuary: 2,
    bird: 44,
    name: "Ziggy",
    place: "The Last Light",
    fee: 1_000_000_000_000_000n,
    block: 135,
};
const review = {
    bird: { sighting: ziggy, gas: 100_000_000_000_000n },
    rate: 175_000_000_000n,
    debit: 0n,
} as BirdPurchase["review"];
const receipt = (step: Receipt["step"], status: string) =>
    ({ step, record: { status } } as unknown as Receipt);
const purchase = (progress: Progress, change: Partial<BirdPurchase> = {}) =>
    ({
        review,
        sighting: ziggy,
        progress: () => progress,
        ...change,
    } as BirdPurchase);

test("a collected bird comes with its portrait and the price of its button", () => {
    const collected = { step: "collected" } as const;
    expect(birdNews(purchase(collected))).toEqual({
        name: "Ziggy",
        price: "$1.93",
        image: "/game-media/birds/44.webp",
    });
    // One picked up after a reload no longer has its price, and a bird that
    // moved in yesterday has no picture here yet.
    expect(
        birdNews(
            purchase(collected, {
                review: undefined,
                sighting: { ...ziggy, bird: 9999, name: "Pearl" },
            })
        )
    ).toEqual({ name: "Pearl", price: undefined, image: undefined });
});

test.each([
    [undefined, "Nothing was spent."],
    [receipt("observation", "failed"), "At most a network fee was spent."],
    [
        receipt("funding", "delivered"),
        "The money is in your wallet for the next bird.",
    ],
    [receipt("funding", "failed"), "Check your wallet before trying again."],
    [receipt("funding", "refund"), "Check your wallet before trying again."],
])("a bird that wasn't collected says what became of the money", (r, what) => {
    expect(birdNews(purchase({ step: "ended", receipt: r }))).toBe(
        "Ziggy wasn’t collected. " + what
    );
});

test("no news until there is some", () => {
    for (const step of ["paying", "converting", "observing"] as const) {
        expect(birdNews(purchase({ step }))).toBeUndefined();
        expect(birdStatus(purchase({ step }))).toBe("Paying for Ziggy…");
    }
    const confirming = purchase({ step: "confirming" });
    expect(birdNews(confirming)).toBeUndefined();
    expect(birdStatus(confirming)).toBe("Confirming Ziggy…");
    // Nobody could look any longer, so nobody knows.
    expect(
        birdNews(
            purchase({
                step: "ended",
                receipt: receipt("observation", "pending"),
            })
        )
    ).toBeUndefined();
});

test("a conversion found after a reload names no bird, and only speaks up when it failed", () => {
    const found = (step: Progress["step"], status: string) =>
        purchase(
            { step, receipt: receipt("funding", status) },
            { review: undefined, sighting: undefined }
        );
    expect(birdStatus(found("converting", "pending"))).toBe(
        "Checking a payment…"
    );
    expect(birdNews(found("ended", "delivered"))).toBeUndefined();
    expect(birdNews(found("ended", "failed"))).toBe(
        "A payment didn’t arrive. Check your wallet."
    );
});
