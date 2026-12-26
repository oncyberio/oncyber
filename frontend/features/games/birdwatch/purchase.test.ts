/** @jest-environment jsdom */
import { birdPurchase } from "./purchase";
import type { BirdSession, Receipt, Review } from "./session";

const start = 1_900_000_000;
const sighting = { sanctuary: 2, bird: 44, name: "Ziggy", place: "Park" };
const review = {
    bird: { sighting },
    expires: start + 45,
} as unknown as Review;
const swap = (status: string) =>
    ({ step: "funding", record: { status } } as unknown as Receipt);
const mint = (status: string, included?: true) =>
    ({
        step: "observation",
        record: { status, sighting },
        ...(included && { included }),
    } as unknown as Receipt);

const socket = globalThis.WebSocket;
let focus: jest.SpyInstance;
beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(start * 1000);
    globalThis.WebSocket = jest.fn(() => ({
        close: jest.fn(),
    })) as unknown as typeof WebSocket;
    focus = jest.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => {
    globalThis.WebSocket = socket;
    focus.mockRestore();
    jest.useRealTimers();
});
const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
};
async function advance(ms: number) {
    await flush();
    jest.advanceTimersByTime(ms);
    await flush();
}
// A wallet that answers when the test says so.
function wallet() {
    let sent: () => void;
    let settle: { yes(r?: Receipt): void; no(e: Error): void };
    const answer = (_r: Review, _s: AbortSignal, submitted: () => void) => {
        sent = submitted;
        return new Promise<Receipt>((yes, no) => (settle = { yes, no }));
    };
    const client = {
        sign: jest.fn(answer),
        finishPurchase: jest.fn(answer),
        check: jest.fn(),
        unresolved: jest.fn(),
    };
    return {
        client: client as typeof client & BirdSession,
        send(receipt: Receipt) {
            client.unresolved.mockReturnValue(receipt);
            sent();
        },
        done: (receipt?: Receipt) => settle.yes(receipt),
        fail: (code: string) => settle.no(Error(code)),
    };
}
function watch(purchase: ReturnType<typeof birdPurchase>) {
    const steps = [purchase.progress().step];
    purchase.subscribe(() => {
        const { step } = purchase.progress();
        if (steps[steps.length - 1] !== step) steps.push(step);
    });
    return steps;
}

test("shows the receipt from the first block and is over once it is written down", async () => {
    const { client, send, done } = wallet();
    const purchase = birdPurchase(client, review);
    const steps = watch(purchase);
    expect(client.sign).toHaveBeenCalledWith(
        review,
        expect.any(AbortSignal),
        expect.any(Function)
    );
    expect(purchase.sighting).toBe(sighting);
    const pending = mint("pending");
    send(pending);
    expect(purchase.progress()).toEqual({
        step: "confirming",
        receipt: pending,
    });
    client.check
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(mint("pending", true))
        // The next look can land on a node that is a block behind.
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(mint("confirmed"));
    done(pending);
    const over = jest.fn();
    void purchase.done.then(over);
    await advance(4000);
    expect(purchase.progress().step).toBe("collected");
    await advance(4000);
    expect(purchase.progress().step).toBe("collected");
    expect(over).not.toHaveBeenCalled();
    await advance(4000);
    expect(over).toHaveBeenCalled();
    expect(purchase.progress().receipt).toEqual(mint("confirmed"));
    expect(steps).toEqual(["paying", "confirming", "collected"]);
    expect(client.finishPurchase).not.toHaveBeenCalled();
});

test("one press pays for the conversion and the bird, also after walking on", async () => {
    const { client, send, done } = wallet();
    const purchase = birdPurchase(client, review);
    const steps = watch(purchase);
    send(swap("pending"));
    done(swap("pending"));
    purchase.leave();
    client.check
        .mockResolvedValueOnce(swap("pending"))
        .mockResolvedValueOnce(swap("delivered"));
    // Looking elsewhere only holds it up.
    focus.mockReturnValue(false);
    await advance(4000);
    expect(purchase.progress().step).toBe("observing");
    await advance(20_000);
    expect(client.finishPurchase).not.toHaveBeenCalled();
    focus.mockReturnValue(true);
    await advance(500);
    expect(client.finishPurchase).toHaveBeenCalledTimes(1);
    expect(client.finishPurchase.mock.calls[0].slice(0, 2)).toEqual(
        client.sign.mock.calls[0].slice(0, 2)
    );
    client.check.mockResolvedValue(mint("confirmed"));
    send(mint("pending"));
    done(mint("pending"));
    await purchase.done;
    expect(steps).toEqual([
        "paying",
        "converting",
        "observing",
        "confirming",
        "collected",
    ]);
    expect(client.sign).toHaveBeenCalledTimes(1);
    expect(client.finishPurchase).toHaveBeenCalledTimes(1);
});

test("a conversion nobody comes back to in time is never followed by a mint", async () => {
    const { client, send, done } = wallet();
    const purchase = birdPurchase(client, review);
    send(swap("pending"));
    done(swap("pending"));
    client.check.mockResolvedValue(swap("delivered"));
    client.finishPurchase.mockResolvedValue(undefined);
    focus.mockReturnValue(false);
    for (let i = 0; i < 400; i++) await advance(500);
    await purchase.done;
    // The session has the last word, and by now it says no.
    expect(client.finishPurchase).toHaveBeenCalledTimes(1);
    expect(purchase.progress()).toEqual({
        step: "ended",
        receipt: swap("delivered"),
    });
});

test("the bird that flew off during the conversion leaves its receipt", async () => {
    const { client, send, done, fail } = wallet();
    const purchase = birdPurchase(client, review);
    send(swap("pending"));
    done(swap("pending"));
    client.check.mockResolvedValue(swap("delivered"));
    await flush();
    fail("expired");
    await purchase.done;
    expect(purchase.progress()).toEqual({
        step: "ended",
        receipt: swap("delivered"),
        error: Error("expired"),
    });
});

test("walking off calls off what hasn't left the wallet, and waits for it to let go", async () => {
    const { client, fail } = wallet();
    const purchase = birdPurchase(client, review);
    const over = jest.fn();
    void purchase.done.then(over);
    purchase.leave();
    expect(client.sign.mock.calls[0][1].aborted).toBe(true);
    await flush();
    expect(purchase.progress()).toEqual({
        step: "ended",
        error: Error("inactive"),
    });
    expect(over).not.toHaveBeenCalled();
    fail("inactive");
    await flush();
    expect(over).toHaveBeenCalled();
    expect(client.check).not.toHaveBeenCalled();
});

test("a wallet that never answers doesn't hold up the next bird for good", async () => {
    const { client } = wallet();
    const purchase = birdPurchase(client, review);
    await advance(59_999);
    expect(purchase.progress().step).toBe("paying");
    await advance(1);
    expect(purchase.progress().step).toBe("ended");
    await advance(5000);
    await purchase.done;
    expect(client.check).not.toHaveBeenCalled();
});

test("nothing that goes wrong in showing it gets in the payment's way", async () => {
    const { client, send } = wallet();
    const purchase = birdPurchase(client, review);
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    const later = jest.fn();
    purchase.subscribe(() => {
        throw Error("render");
    });
    purchase.subscribe(later);
    try {
        expect(() => send(mint("pending"))).not.toThrow();
        expect(later).toHaveBeenCalledTimes(1);
        purchase.leave();
        expect(client.sign.mock.calls[0][1].aborted).toBe(false);
        purchase.stop();
        expect(client.sign.mock.calls[0][1].aborted).toBe(true);
        await advance(5000);
        await purchase.done;
        expect(purchase.progress().receipt).toEqual(mint("pending"));
        expect(log).toHaveBeenCalled();
    } finally {
        log.mockRestore();
    }
});

test("a receipt from before a reload is only ever read", async () => {
    const { client } = wallet();
    client.check.mockResolvedValue(swap("delivered"));
    const purchase = birdPurchase(client, swap("pending"));
    expect(purchase.progress().step).toBe("converting");
    expect(purchase.sighting).toBeUndefined();
    await purchase.done;
    expect(purchase.progress()).toEqual({
        step: "ended",
        receipt: swap("delivered"),
    });
    expect(client.sign).not.toHaveBeenCalled();
    expect(client.finishPurchase).not.toHaveBeenCalled();
});

test("a block that Ethereum took back takes the bird back too", async () => {
    const { client } = wallet();
    client.check
        .mockResolvedValueOnce(mint("pending", true))
        .mockResolvedValueOnce(mint("failed"));
    const purchase = birdPurchase(client, mint("pending"));
    const steps = watch(purchase);
    await advance(4000);
    await purchase.done;
    expect(steps).toEqual(["confirming", "collected", "ended"]);
});
