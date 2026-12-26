/** @jest-environment node */
import { readReceipt } from "./receipt";
import type { Receipt } from "./session";

const original = globalThis.WebSocket;
const row = (step: string, status: string, more = {}) =>
    ({ step, record: { status }, ...more } as unknown as Receipt);
const pending = row("observation", "pending");
const confirmed = row("observation", "confirmed");
const socket = {
    send: jest.fn(),
    close: jest.fn(),
    onopen: undefined as () => void,
    onmessage: undefined as (e: { data: string }) => void,
};
const connect = jest.fn(() => socket);
function emit(value: object) {
    socket.onmessage({ data: JSON.stringify({ jsonrpc: "2.0", ...value }) });
}
const head = (number: string, subscription = "heads") =>
    emit({
        method: "eth_subscription",
        params: { subscription, result: { number } },
    });

const flush = () => new Promise<void>((done) => realImmediate(done));
const realImmediate = setImmediate;
async function advance(ms: number) {
    await flush();
    jest.advanceTimersByTime(ms);
    await flush();
}
let signal: AbortSignal;
let controller: AbortController;
beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    controller = new AbortController();
    signal = controller.signal;
    globalThis.WebSocket = connect as unknown as typeof WebSocket;
});
afterEach(() => {
    globalThis.WebSocket = original;
    Reflect.deleteProperty(globalThis, "document");
    jest.useRealTimers();
});

test("a new Ethereum block wakes a verified read, never confirms by itself", async () => {
    const check = jest
        .fn()
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(confirmed);
    const result = readReceipt({ check }, signal, pending);
    await advance(5);
    expect(connect).toHaveBeenCalledWith("wss://ethereum-rpc.publicnode.com");
    socket.onopen();
    expect(JSON.parse(socket.send.mock.calls[0][0])).toEqual({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_subscribe",
        params: ["newHeads"],
    });
    head("0x10");
    emit({ id: 1, result: "heads" });
    head("0x10", "other");
    socket.onmessage({ data: "bad" });
    expect(check).toHaveBeenCalledTimes(1);
    head("0x11");
    await advance(1);
    expect(check).toHaveBeenCalledTimes(2);
    head("0x11");
    head("0x10");
    await advance(1);
    expect(check).toHaveBeenCalledTimes(2);
    head("0x12");
    expect(await result).toBe(confirmed);
    expect(check).toHaveBeenCalledTimes(3);
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
});

test("blocks only bring forward a few looks", async () => {
    const check = jest.fn().mockResolvedValue(pending);
    void readReceipt({ check }, signal, pending);
    await advance(1);
    emit({ id: 1, result: "heads" });
    for (let i = 1; i <= 20; i++) {
        head("0x" + i.toString(16));
        await flush();
    }
    expect(check).toHaveBeenCalledTimes(1 + 12);
    controller.abort();
});

test("a blocked socket still uses the timer", async () => {
    connect.mockImplementationOnce(() => {
        throw Error("blocked");
    });
    const check = jest
        .fn()
        .mockResolvedValue(confirmed)
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(pending);
    const result = readReceipt({ check }, signal, pending);
    await advance(3999);
    expect(check).toHaveBeenCalledTimes(1);
    await advance(1);
    await advance(4000);
    expect(await result).toBe(confirmed);
    expect(check).toHaveBeenCalledTimes(3);
    expect(connect).toHaveBeenCalledTimes(1);
});

test("looks that fail on the way are made up for, and carry the last receipt along", async () => {
    const included = row("observation", "pending", { included: true });
    const check = jest
        .fn()
        .mockRejectedValueOnce(Error("network"))
        .mockResolvedValueOnce(included)
        .mockRejectedValueOnce(Error("unconfirmed"))
        .mockRejectedValueOnce(Error("busy"))
        .mockResolvedValueOnce(confirmed);
    const seen = jest.fn();
    const result = readReceipt({ check }, signal, pending, seen);
    for (let i = 0; i < 4; i++) await advance(4000);
    expect(await result).toBe(confirmed);
    expect(seen.mock.calls).toEqual([[included], [confirmed]]);
    expect(check.mock.calls.map(([, from]) => from)).toEqual([
        pending,
        pending,
        included,
        included,
        included,
    ]);
});

test.each(["inactive", "settled"])(
    "stops at once when the session is %s",
    async (reason) => {
        const check = jest.fn().mockRejectedValue(Error(reason));
        expect(await readReceipt({ check }, signal, pending)).toBe(pending);
        expect(check).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);
    }
);

test("slows down after three minutes and stops after twenty more", async () => {
    connect.mockImplementationOnce(() => {
        throw Error("blocked");
    });
    const check = jest.fn().mockResolvedValue(pending);
    let last: Receipt;
    void readReceipt({ check }, signal, pending).then((r) => (last = r));
    for (let i = 0; i < 44; i++) await advance(4000);
    expect(check).toHaveBeenCalledTimes(45);
    await advance(4000);
    expect(check).toHaveBeenCalledTimes(45);
    await advance(16_000);
    expect(check).toHaveBeenCalledTimes(46);
    for (let i = 46; i < 105; i++) await advance(20_000);
    expect(check).toHaveBeenCalledTimes(105);
    expect(last).toBe(pending);
    expect(jest.getTimerCount()).toBe(0);
});

test("a page in the background waits, and looks as soon as it is back", async () => {
    let shown: () => void;
    const page = {
        hidden: false,
        addEventListener: jest.fn((_name, work) => (shown = work)),
        removeEventListener: jest.fn(),
    };
    Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: page,
    });
    const check = jest.fn().mockResolvedValue(pending);
    void readReceipt({ check }, signal, pending);
    await advance(1);
    emit({ id: 1, result: "heads" });
    page.hidden = true;
    head("0x20");
    await advance(60_000);
    expect(check).toHaveBeenCalledTimes(1);
    page.hidden = false;
    shown();
    await flush();
    expect(check).toHaveBeenCalledTimes(2);
    page.hidden = true;
    await advance(4000);
    controller.abort();
    await flush();
    expect(check).toHaveBeenCalledTimes(2);
    expect(page.removeEventListener).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
});

test("an aborted observation disconnects and never retries", async () => {
    const check = jest.fn().mockResolvedValue(pending);
    const result = readReceipt({ check }, signal, pending);
    await advance(1);
    controller.abort();
    expect(await result).toBeUndefined();
    expect(check).toHaveBeenCalledTimes(1);
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
});

test("funding stays on the private status path", async () => {
    const converting = row("funding", "pending");
    const delivered = row("funding", "delivered");
    const check = jest
        .fn()
        .mockResolvedValueOnce(converting)
        .mockResolvedValueOnce(delivered);
    const result = readReceipt({ check }, signal, converting);
    await advance(4000);
    expect(await result).toBe(delivered);
    expect(check).toHaveBeenCalledTimes(2);
    expect(connect).not.toHaveBeenCalled();
});
