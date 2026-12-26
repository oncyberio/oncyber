/** @jest-environment node */
import {
    MAX_DRINK_FEE,
    PHOTO_PRICE,
    type Payment,
    type Sent,
} from "../mainnet/terms";
import type { PhotoOrder } from "./photo";
import { photoPurchase, photoSent, photoShort } from "./purchase";

const hash = (byte: string) => "0x" + byte.repeat(32);
const owner = "0x" + "12".repeat(20);
const collection = "0x" + "34".repeat(20);
const receipt = { status: "success" };
let activation: { isActive: boolean } | undefined;
const seconds = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
    jest.useFakeTimers("modern");
    activation = { isActive: true };
    Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: {
            get userActivation() {
                return activation;
            },
        },
    });
});
afterEach(() => {
    jest.useRealTimers();
    Reflect.deleteProperty(globalThis, "navigator");
});
/** Lets everything that is only waiting for an answer go on. */
const flush = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
};
async function pass(ms: number) {
    for (let left = ms; left > 0; left -= 500) {
        jest.advanceTimersByTime(Math.min(left, 500));
        await flush();
    }
}
function later<T>() {
    let resolve: (value: T) => void, reject: (error: Error) => void;
    const promise = new Promise<T>((yes, no) => {
        resolve = yes;
        reject = no;
    });
    return { promise, resolve, reject };
}

function shop() {
    let made = 0;
    const order = (change: Partial<PhotoOrder> = {}): PhotoOrder => ({
        order: hash("a" + made),
        state: "open",
        expires: seconds() + 900,
        ...change,
    });
    const sent = (id: string): Sent => ({
        address: owner,
        transaction: hash("b" + id[3]),
        expires: seconds() + 30,
    });
    const wallet = {
        balance: jest.fn(async () => 5_000_000n),
        pay: jest.fn(
            async (
                id: string,
                _signal: AbortSignal,
                before: (payment: Payment) => void,
                _allow: () => boolean
            ): Promise<Sent> => {
                before(sent(id));
                return { ...sent(id), receipt };
            }
        ),
        paid: jest.fn(
            async (
                _payment: Payment,
                _order: string,
                _signal: AbortSignal,
                known?: unknown
            ) => !!known
        ),
    };
    const tools = {
        create: jest.fn(async (_signal: AbortSignal) => {
            made++;
            return order();
        }),
        follow: jest.fn(
            async (
                id: string,
                _sending: { transaction: string; expires: number },
                _signal: AbortSignal
            ): Promise<PhotoOrder> => order({ order: id, state: "paid" })
        ),
        connect: jest.fn(async () => wallet),
    };
    const purchase = photoPurchase(tools);
    const steps: string[] = [];
    purchase.subscribe(() => {
        const { step } = purchase.progress();
        if (steps[steps.length - 1] !== step) steps.push(step);
    });
    return { purchase, tools, wallet, steps, order, sent };
}

test("the picture and the wallet get ready together, one press pays, and it is followed until it is minted", async () => {
    const { purchase, tools, wallet, steps, order } = shop();
    const minted = {
        state: "minted" as const,
        collection,
        token: "7",
    };
    void purchase.prepare();
    // Neither waits for the other.
    await flush();
    expect(tools.create).toHaveBeenCalledTimes(1);
    expect(tools.connect).toHaveBeenCalledTimes(1);
    expect(purchase.progress()).toMatchObject({
        step: "ready",
        balance: 5_000_000n,
    });
    expect(wallet.pay).not.toHaveBeenCalled();

    void purchase.pay();
    void purchase.pay();
    await flush();
    expect(wallet.pay).toHaveBeenCalledTimes(1);
    expect(wallet.pay.mock.calls[0][0]).toBe(hash("a1"));
    // The server heard of it before the network did, with what to look for.
    expect(tools.follow.mock.calls[0].slice(0, 2)).toEqual([
        hash("a1"),
        { transaction: hash("b1"), expires: expect.any(Number) },
    ]);
    // The network's own receipt was enough.
    expect(wallet.paid).toHaveBeenCalledTimes(1);
    expect(wallet.paid.mock.calls[0][3]).toBe(receipt);
    expect(purchase.progress()).toMatchObject({
        step: "paid",
        payment: { transaction: hash("b1") },
    });
    expect(tools.follow).toHaveBeenCalledTimes(1);

    await pass(3000);
    expect(tools.follow).toHaveBeenCalledTimes(2);
    tools.follow.mockImplementation(async (id) =>
        order({ order: id, ...minted })
    );
    await pass(5000);
    expect(purchase.progress()).toMatchObject({
        step: "minted",
        order: { order: hash("a1"), ...minted },
    });
    expect(steps).toEqual([
        "preparing",
        "ready",
        "paying",
        "checking",
        "paid",
        "minted",
    ]);
    const asked = tools.follow.mock.calls.length;
    await pass(60_000);
    expect(tools.follow).toHaveBeenCalledTimes(asked);
    // What has been paid for is never prepared or paid for again.
    void purchase.prepare();
    void purchase.pay();
    await flush();
    expect(tools.create).toHaveBeenCalledTimes(1);
    expect(wallet.pay).toHaveBeenCalledTimes(1);
});

test("a press while things are getting ready counts, for as long as the browser lets it", async () => {
    for (const isActive of [true, false]) {
        const { purchase, tools, wallet, order } = shop();
        const picture = later<PhotoOrder>();
        tools.create.mockReturnValueOnce(picture.promise);
        void purchase.prepare();
        await flush();
        void purchase.pay();
        expect(purchase.progress()).toMatchObject({
            step: "preparing",
            pressed: true,
            balance: 5_000_000n,
        });
        activation = { isActive };
        picture.resolve(order());
        await flush();
        expect(wallet.pay).toHaveBeenCalledTimes(isActive ? 1 : 0);
        if (!isActive)
            expect(purchase.progress()).toMatchObject({
                step: "ready",
                pressed: false,
            });
    }
});

test("a press doesn't try to pay with too little", async () => {
    const { purchase, wallet } = shop();
    wallet.balance.mockResolvedValue(PHOTO_PRICE);
    void purchase.prepare();
    void purchase.pay();
    await flush();
    expect(purchase.progress().step).toBe("ready");
    expect(photoShort(purchase.progress())).toBe(true);
    expect(wallet.pay).not.toHaveBeenCalled();
    // They added some.
    wallet.balance.mockResolvedValue(PHOTO_PRICE + MAX_DRINK_FEE);
    await purchase.prepare();
    expect(photoShort(purchase.progress())).toBe(false);
    void purchase.pay();
    await flush();
    expect(wallet.pay).toHaveBeenCalledTimes(1);
});

test("a balance that can't be read keeps nobody from trying", async () => {
    const { purchase, wallet } = shop();
    wallet.balance.mockRejectedValue(Error("network"));
    void purchase.prepare();
    void purchase.pay();
    await flush();
    expect(wallet.pay).toHaveBeenCalledTimes(1);
});

test("what goes wrong before it is sent costs nothing, and the next try has an order of its own", async () => {
    const { purchase, tools, wallet } = shop();
    await purchase.prepare();
    wallet.pay.mockRejectedValueOnce(Error("fee"));
    await purchase.pay();
    expect(purchase.progress()).toMatchObject({
        step: "stopped",
        error: Error("fee"),
    });
    expect(photoSent(purchase.progress())).toBe(false);
    expect(tools.follow).not.toHaveBeenCalled();
    // The same button tries again, and that press is enough.
    void purchase.pay();
    expect(purchase.progress()).toMatchObject({
        step: "preparing",
        pressed: true,
        error: undefined,
    });
    await flush();
    expect(wallet.pay.mock.calls.map(([id]) => id)).toEqual([
        hash("a1"),
        hash("a2"),
    ]);
    expect(purchase.progress().step).toBe("paid");
});

test.each(["create", "connect"] as const)(
    "when %s fails, only that is done over",
    async (part) => {
        const { purchase, tools } = shop();
        tools[part].mockRejectedValueOnce(Error("network"));
        await purchase.prepare();
        expect(purchase.progress()).toMatchObject({
            step: "stopped",
            error: Error("network"),
        });
        await purchase.prepare();
        expect(purchase.progress().step).toBe("ready");
        expect(tools.create).toHaveBeenCalledTimes(part === "create" ? 2 : 1);
    }
);

describe("a payment that has left", () => {
    test("is looked for until it is seen, and never sent again", async () => {
        const { purchase, tools, wallet, order } = shop();
        await purchase.prepare();
        wallet.pay.mockImplementationOnce(async (id, _signal, before) => {
            before({
                address: owner,
                transaction: hash("b1"),
                expires: seconds() + 30,
            });
            throw Error("rpc");
        });
        tools.follow.mockRejectedValue(Error("network"));
        void purchase.pay();
        await flush();
        expect(purchase.progress().step).toBe("checking");
        expect(photoSent(purchase.progress())).toBe(true);
        await pass(1000);
        expect(wallet.paid).toHaveBeenCalledTimes(2);
        // Closing changes nothing any more.
        purchase.leave();
        expect(purchase.progress().step).toBe("checking");
        // Tempo doesn't answer this page, but it did answer Oncyber.
        tools.follow.mockImplementation(async (id) =>
            order({ order: id, state: "paid" })
        );
        await pass(2000);
        expect(purchase.progress().step).toBe("paid");
        expect(wallet.pay).toHaveBeenCalledTimes(1);
    });

    test("is still looked for while neither can tell", async () => {
        const { purchase, tools, wallet, order } = shop();
        await purchase.prepare();
        wallet.paid.mockResolvedValue(false);
        tools.follow.mockImplementation(async (id) =>
            order({ order: id, sending: true })
        );
        void purchase.pay();
        await pass(60_000);
        expect(purchase.progress().step).toBe("checking");
        // Less and less often.
        expect(wallet.paid.mock.calls.length).toBeLessThan(12);
        wallet.paid.mockResolvedValue(true);
        await pass(10_000);
        expect(purchase.progress().step).toBe("paid");
    });

    test.each([
        ["Tempo ran out of time for it", "lapsed", false],
        ["Tempo turned it down", "reverted", false],
        ["Oncyber saw that it is over", "lapsed", true],
    ])("costs nothing when %s", async (_, reason, server) => {
        const { purchase, tools, wallet, order } = shop();
        await purchase.prepare();
        if (server) wallet.paid.mockResolvedValue(false);
        else wallet.paid.mockRejectedValue(Error(reason));
        tools.follow.mockImplementation(async (id) => order({ order: id }));
        await purchase.pay();
        expect(purchase.progress()).toMatchObject({
            step: "stopped",
            error: Error(reason),
            payment: undefined,
        });
        expect(photoSent(purchase.progress())).toBe(false);
        await purchase.prepare();
        expect(purchase.progress().step).toBe("ready");
        expect(tools.create).toHaveBeenCalledTimes(2);
    });
});

describe("a sheet that closes", () => {
    test("calls off what hasn't left, and the next one starts afresh", async () => {
        const { purchase, tools, wallet } = shop();
        await purchase.prepare();
        const signing = later<Sent>();
        let signal: AbortSignal, allow: () => boolean;
        wallet.pay.mockImplementationOnce((_id, theirs, _before, allowed) => {
            signal = theirs;
            allow = allowed;
            return signing.promise;
        });
        void purchase.pay();
        await flush();
        expect(purchase.progress().step).toBe("paying");
        expect(allow()).toBe(true);
        purchase.leave();
        expect(signal.aborted).toBe(true);
        expect(allow()).toBe(false);
        await flush();
        expect(purchase.progress().step).toBe("stopped");
        expect(tools.follow).not.toHaveBeenCalled();
        // The wallet gets a moment to put it down.
        void purchase.prepare();
        await flush();
        expect(tools.connect).toHaveBeenCalledTimes(1);
        signing.reject(Error("expired"));
        await flush();
        expect(tools.connect).toHaveBeenCalledTimes(2);
        expect(purchase.progress().step).toBe("ready");
        // And no longer than that.
        wallet.pay.mockReturnValueOnce(new Promise(() => {}));
        void purchase.pay();
        purchase.leave();
        await flush();
        void purchase.prepare();
        await pass(5000);
        expect(tools.connect).toHaveBeenCalledTimes(3);
    });

    test("keeps the picture, but not a press or a wallet that was still opening", async () => {
        const { purchase, tools, wallet, order } = shop();
        const opening = later<typeof wallet>();
        tools.connect.mockReturnValueOnce(opening.promise);
        void purchase.prepare();
        void purchase.pay();
        await flush();
        purchase.leave();
        expect(purchase.progress()).toMatchObject({
            step: "stopped",
            pressed: false,
            error: undefined,
        });
        void purchase.prepare();
        opening.reject(Error("inactive"));
        await flush();
        expect(purchase.progress()).toMatchObject({
            step: "ready",
            error: undefined,
        });
        expect(tools.create).toHaveBeenCalledTimes(1);
        expect(wallet.pay).not.toHaveBeenCalled();
        expect(order).toBeDefined();
    });

    test("opened again on the same picture, asks for the wallet again", async () => {
        const { purchase, tools } = shop();
        await purchase.prepare();
        purchase.leave();
        expect(purchase.progress().step).toBe("ready");
        await purchase.prepare();
        expect(purchase.progress().step).toBe("ready");
        expect(tools.connect).toHaveBeenCalledTimes(2);
        expect(tools.create).toHaveBeenCalledTimes(1);
    });
});

test("an order that stood too long is replaced before it is paid for", async () => {
    const { purchase, tools, wallet } = shop();
    await purchase.prepare();
    await pass(850_000);
    void purchase.pay();
    await flush();
    expect(tools.create).toHaveBeenCalledTimes(2);
    expect(wallet.pay.mock.calls.map(([id]) => id)).toEqual([hash("a2")]);
});

test("a wallet that stalls is given up on before anything is sent", async () => {
    const { purchase, wallet } = shop();
    await purchase.prepare();
    wallet.pay.mockReturnValueOnce(new Promise(() => {}));
    void purchase.pay();
    await pass(39_000);
    expect(purchase.progress().step).toBe("paying");
    await pass(1500);
    expect(purchase.progress()).toMatchObject({
        step: "stopped",
        error: Error("unavailable"),
    });
});

test("a photo that is slow to reach Ethereum is left to the server after a while", async () => {
    const { purchase, tools } = shop();
    await purchase.prepare();
    void purchase.pay();
    await pass(11 * 60_000);
    const asked = tools.follow.mock.calls.length;
    expect(asked).toBeLessThan(60);
    await pass(5 * 60_000);
    expect(tools.follow).toHaveBeenCalledTimes(asked);
    expect(purchase.progress().step).toBe("paid");
});

test("nothing goes on once the page is gone", async () => {
    const { purchase, tools, wallet, order } = shop();
    await purchase.prepare();
    wallet.paid.mockResolvedValue(false);
    tools.follow.mockImplementation(async (id) =>
        order({ order: id, sending: true })
    );
    void purchase.pay();
    await flush();
    purchase.end();
    await flush();
    const asked = tools.follow.mock.calls.length;
    await pass(60_000);
    expect(tools.follow).toHaveBeenCalledTimes(asked);
    // It was sent, so it isn't said to have cost nothing.
    expect(purchase.progress().step).toBe("checking");
    await purchase.prepare();
    expect(tools.connect).toHaveBeenCalledTimes(1);
});

test("a problem with showing it never gets in the payment's way", async () => {
    const { purchase } = shop();
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    purchase.subscribe(() => {
        throw Error("view");
    });
    await purchase.prepare();
    void purchase.pay();
    await flush();
    expect(purchase.progress().step).toBe("paid");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
});
