import { followPhoto, orderPhoto, photoStand, tendPhotos } from "./client";

const order = {
    order: "0x" + "a1".repeat(32),
    state: "open" as const,
    expires: 1_800_000_000,
};
const stand = {
    ready: true,
    cents: 200,
    minter: "0x" + "11".repeat(20),
    collection: "0x" + "34".repeat(20),
    waiting: false,
};
const round = { score: 1240, cans: 12 };
const signal = new AbortController().signal;
const print = "data:image/png;base64,iVBORw0KGgo=";
const before = global.fetch;
const send = jest.fn();
const answer = (body: unknown, status = 200) =>
    send.mockResolvedValueOnce({
        ok: status < 300,
        status,
        json: async () => {
            if (body === undefined) throw SyntaxError("no JSON");
            return body;
        },
    });
beforeEach(() => {
    send.mockReset();
    global.fetch = send as any;
});
afterAll(() => {
    global.fetch = before;
});
const sent = () => {
    const [address, init] = send.mock.calls[send.mock.calls.length - 1];
    expect(address).toBe("/api/commerce/photos");
    expect(init).toMatchObject({
        credentials: "same-origin",
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal,
    });
    return { ...init, body: init.body && JSON.parse(init.body) };
};

test("reads whether photos are on sale, at the price this page knows", async () => {
    answer(stand);
    expect(await photoStand(signal)).toEqual(stand);
    expect(sent().method).toBeUndefined();
    for (const wrong of [
        { ...stand, cents: 300 },
        { ...stand, collection: undefined },
        { ...stand, minter: "0x1" },
        {},
        null,
        undefined,
    ]) {
        answer(wrong);
        await expect(photoStand(signal)).rejects.toThrow();
    }
});

test("hands in the picture and how the round went, and nothing else", async () => {
    answer(order);
    expect(
        await orderPhoto(print, { ...round, extra: 1 } as any, signal)
    ).toEqual(order);
    const request = sent();
    expect(request.method).toBe("POST");
    expect(request.headers).toEqual({
        "Content-Type": "application/json",
        "X-OC-Photo": "1",
    });
    expect(request.body).toEqual({
        action: "create",
        png: "iVBORw0KGgo=",
        ...round,
    });
    send.mockClear();
    // What a browser gives when it keeps pages from reading pictures.
    for (const bad of [
        "data:,",
        "",
        "data:image/jpeg;base64,/9j/",
        "data:image/png;base64," + "A".repeat(4_000_001),
    ])
        await expect(orderPhoto(bad, round, signal)).rejects.toThrow("print");
    expect(send).not.toHaveBeenCalled();
});

test("follows an order, with the payment that is on its way", async () => {
    const sending = { transaction: "0x" + "b1".repeat(32), expires: 5 };
    answer({ ...order, state: "paid" });
    expect((await followPhoto(order.order, sending, signal)).state).toBe(
        "paid"
    );
    const request = sent();
    // It has to arrive even when the page closes right after it.
    expect(request.keepalive).toBe(true);
    expect(request.body).toEqual({
        action: "follow",
        order: order.order,
        sending,
    });
    answer(order);
    await followPhoto(order.order, undefined, signal);
    expect(sent().body).toEqual({ action: "follow", order: order.order });
    // Another order's answer is no answer.
    answer({ ...order, order: "0x" + "ff".repeat(32) });
    await expect(followPhoto(order.order, undefined, signal)).rejects.toThrow(
        "network"
    );
});

test.each([
    [409, { reason: "closed" }, "closed"],
    [429, { reason: "limit" }, "limit"],
    [422, { reason: "print" }, "print"],
    [404, { reason: "order" }, "order"],
    [403, { reason: "anything" }, "signin"],
    [503, { reason: "PINATA_JWT_KEY is missing" }, "network"],
    [500, undefined, "network"],
    [200, { ...order, state: "gone" }, "network"],
    [200, undefined, "network"],
])("an answer of %s is told in one word", async (status, body, word) => {
    answer(body, status);
    await expect(orderPhoto(print, round, signal)).rejects.toThrow(
        new Error(word)
    );
});

test("a connection that is gone is told the same way, and helping needs no answer", async () => {
    send.mockRejectedValueOnce(TypeError("Failed to fetch"));
    await expect(tendPhotos(signal)).rejects.toThrow("network");
    send.mockResolvedValueOnce({ ok: true, status: 204 });
    expect(await tendPhotos(signal)).toBeUndefined();
    expect(sent().body).toEqual({ action: "tend" });
});
