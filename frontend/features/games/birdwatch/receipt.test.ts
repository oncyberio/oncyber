/** @jest-environment node */
import { readReceipt } from "./receipt";

const original = globalThis.WebSocket;
const pending = { step: "observation", record: { status: "pending" } };
const confirmed = { step: "observation", record: { status: "confirmed" } };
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
beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    globalThis.WebSocket = connect as unknown as typeof WebSocket;
});
afterEach(() => {
    globalThis.WebSocket = original;
    jest.useRealTimers();
});

test("a new Ethereum block wakes a verified read, never confirms by itself", async () => {
    const check = jest
        .fn()
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(confirmed);
    const result = readReceipt({ check }, new AbortController().signal, 8);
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

test("blocked sockets still use the original timer and manual checks never subscribe", async () => {
    connect.mockImplementationOnce(() => {
        throw Error("blocked");
    });
    const check = jest.fn().mockResolvedValue(pending);
    const signal = new AbortController().signal;
    const result = readReceipt({ check }, signal, 3);
    await advance(3999);
    expect(check).toHaveBeenCalledTimes(1);
    await advance(1);
    await advance(4000);
    expect(await result).toBe(pending);
    expect(check).toHaveBeenCalledTimes(3);
    expect(await readReceipt({ check }, signal, 1)).toBe(pending);
    expect(connect).toHaveBeenCalledTimes(1);
});

test("an aborted observation disconnects and never retries", async () => {
    const check = jest.fn().mockResolvedValue(pending);
    const controller = new AbortController();
    const result = readReceipt({ check }, controller.signal, 8);
    await advance(1);
    controller.abort();
    expect(await result).toBeUndefined();
    expect(check).toHaveBeenCalledTimes(1);
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
});

test("funding stays on the private status path", async () => {
    const check = jest.fn().mockResolvedValue({ ...pending, step: "funding" });
    const result = readReceipt({ check }, new AbortController().signal, 2);
    await advance(4000);
    await result;
    expect(check).toHaveBeenCalledTimes(2);
    expect(connect).not.toHaveBeenCalled();
});
