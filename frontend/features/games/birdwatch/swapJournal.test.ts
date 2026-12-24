/** @jest-environment node */
import type { PrivyFunding } from "./privySwap";
import {
    attachAction,
    finishSwap,
    recordSwap,
    swapRecord,
} from "./swapJournal";

const owner = "0x" + "ab".repeat(20);
const other = "0x" + "cd".repeat(20);
const now = 1_800_000_000_123;
const reference = "4eee2f02-3ae8-4a13-b87e-e4241cd221a9";
const actionId = "privy_Action-123";
const quote: PrivyFunding = Object.freeze({
    provider: "privy" as const,
    owner,
    recipient: owner,
    destination: 1,
    fee: 5000n,
    units: 2_123_456n,
    output: 1_000_000_000_000_001n,
    estimated: 1_004_000_000_000_001n,
    expires: Math.floor(now / 1000) + 30,
    reference,
});
const next = { ...quote, reference: "6eee2f02-3ae8-4a13-b87e-e4241cd221a8" };
const paid = {
    status: "delivered" as const,
    output: quote.output + 100n,
    actionId,
    gas: 124n,
};
const storage = new Map<string, string>();
const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const getItem = jest.fn((key: string) => storage.get(key) ?? null);
const setItem = jest.fn((key: string, value: string) => {
    storage.set(key, value);
});
beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(now);
    storage.clear();
    jest.clearAllMocks();
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: { getItem, setItem },
    });
});
afterEach(() => {
    jest.useRealTimers();
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
});

test("persist only the reference and receipt before POST, then recover a lost response after reload", () => {
    expect(swapRecord(owner)).toBeUndefined();
    const supplied = {
        ...quote,
        authorization: "secret",
        signature: "private",
        cap: 10_000_000n,
    };
    const pending = recordSwap(supplied);
    expect(JSON.parse([...storage.values()][0])).toEqual({
        receipt: {
            owner,
            units: "2123456",
            output: "1000000000000001",
            reference,
            started: now,
        },
        status: "pending",
    });
    expect(swapRecord(other)).toBeUndefined();
    jest.setSystemTime(now + 86400000);
    jest.isolateModules(() => {
        const journal: typeof import("./swapJournal") = require("./swapJournal");
        const restored = journal.swapRecord("0x" + "AB".repeat(20));
        expect(restored).toEqual(pending);
        expect(Object.isFrozen(restored)).toBe(true);
        expect(Object.isFrozen(restored.receipt)).toBe(true);
        expect(() =>
            journal.recordSwap({ ...next, expires: quote.expires + 86400 })
        ).toThrow("pending");
        expect(journal.finishSwap(restored, { status: "pending" })).toEqual(
            restored
        );
        expect(setItem).toHaveBeenCalledTimes(1);
        journal.finishSwap(restored, {
            status: "delivered",
            actionId,
            output: quote.output - 1n,
        });
    });
    const result = swapRecord(owner);
    expect(result.status).toBe("delivered");
    expect(result.delivered).toBe(quote.output - 1n);
    expect(result.gas).toBeUndefined();
    expect(result.receipt).toEqual({ ...pending.receipt, actionId });
    expect(() => finishSwap(pending, paid)).toThrow("pending");
});

test("attaching a provider ID invalidates earlier callbacks and pins the final receipt", () => {
    const original = recordSwap(quote);
    const attached = attachAction(original, actionId);
    expect(attached.status).toBe("pending");
    expect(swapRecord(owner).receipt.actionId).toBe(actionId);
    expect(attachAction(attached, actionId)).toEqual(attached);
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(() => attachAction(original, actionId)).toThrow("pending");
    expect(() => finishSwap(original, paid)).toThrow("pending");
    expect(() => attachAction(attached, "other")).toThrow("pending");
    expect(() => finishSwap(attached, { ...paid, actionId: "other" })).toThrow(
        "pending"
    );
    expect(() => recordSwap(next)).toThrow("pending");
    expect(swapRecord(owner)).toEqual(attached);
    const result = finishSwap(attached, paid);
    expect(result).toEqual({
        ...attached,
        status: "delivered",
        delivered: paid.output,
        gas: paid.gas,
    });
    expect(swapRecord(owner)).toEqual(result);
    expect(() => finishSwap(attached, { status: "failed" })).toThrow("pending");
    expect(() =>
        recordSwap({ ...quote, reference: reference.toUpperCase() })
    ).toThrow("pending");
    const newer = recordSwap(next);
    expect(() => finishSwap(attached, paid)).toThrow("pending");
    expect(swapRecord(owner)).toEqual(newer);
});

test.each(["failed" as const, "rejected" as const])(
    "%s never grants ETH or reuses the same reference",
    (status) => {
        const pending = recordSwap(quote);
        const result = finishSwap(pending, { status });
        expect(result.status).toBe(status);
        expect(result.delivered).toBeUndefined();
        expect(result.gas).toBeUndefined();
        expect(() => recordSwap(quote)).toThrow("pending");
        expect(() => finishSwap(pending, paid)).toThrow("pending");
        expect(recordSwap(next).status).toBe("pending");
    }
);

test("the full OUSD cap, largest quoted minimum, actual ETH above it and zero gas remain exact", () => {
    const output = 10n ** 16n;
    const pending = recordSwap({
        ...quote,
        units: 15_000_000n,
        fee: 0n,
        output,
        estimated: output,
    });
    const result = finishSwap(pending, {
        ...paid,
        output: output + 1n,
        gas: 0n,
        actionId: "x".repeat(128),
    });
    expect(result.receipt.units).toBe(15_000_000n);
    expect(result.receipt.output).toBe(output);
    expect(result.delivered).toBe(output + 1n);
    expect(result.gas).toBe(0n);
    expect(swapRecord(owner)).toEqual(result);
});

test("invalid or expired funding attempts leave storage untouched", () => {
    for (const change of [
        { provider: "relay" },
        { owner: "bad" },
        { recipient: other },
        { destination: 2 },
        { fee: -1n },
        { units: 0n },
        { units: 15_000_000n, fee: 1n },
        { units: 15_000_001n },
        { units: "1" },
        { output: 0n },
        { output: "1" },
        { output: 10n ** 16n + 1n, estimated: 10n ** 16n + 1n },
        { estimated: quote.output - 1n },
        { estimated: "1" },
        { reference: "invalid/uuid" },
        { expires: Math.floor(now / 1000) },
        { expires: Infinity },
        { expires: quote.expires + 0.5 },
    ])
        expect(() =>
            recordSwap({ ...quote, ...change } as PrivyFunding)
        ).toThrow();
    expect(setItem).not.toHaveBeenCalled();
});

test("only the exact pending receipt can receive an action ID or terminal result", () => {
    const pending = recordSwap(quote);
    for (const change of [
        { owner: other },
        { owner: "0x" + "AB".repeat(20) },
        { units: 1n },
        { output: 1n },
        { started: now - 1 },
        { reference: next.reference },
        { actionId },
    ]) {
        const stale = {
            ...pending,
            receipt: { ...pending.receipt, ...change },
        };
        expect(() => attachAction(stale, actionId)).toThrow("pending");
        expect(() => finishSwap(stale, paid)).toThrow("pending");
    }
    for (const id of ["", "bad/id", "other?step", "a".repeat(129), "é"]) {
        expect(() => attachAction(pending, id)).toThrow();
        expect(() => finishSwap(pending, { ...paid, actionId: id })).toThrow();
    }
    for (const change of [
        { output: 0n },
        { output: -1n },
        { output: 1n << 256n },
        { output: "2" },
        { gas: -1n },
        { gas: "1" },
        { gas: 1n << 256n },
        { status: "settled" },
    ])
        expect(() =>
            finishSwap(pending, { ...paid, ...change } as typeof paid)
        ).toThrow();
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(swapRecord(owner)).toEqual(pending);
});

test("corrupt storage blocks lookup and replacement, including unexpected receipt fields", () => {
    const pending = recordSwap(quote);
    const [[name, raw]] = [...storage.entries()];
    const row = JSON.parse(raw);
    for (const data of [
        "",
        "null",
        "{}",
        "{",
        "x".repeat(1025),
        ...[
            { owner: other },
            { units: 1 },
            { units: "0" },
            { units: "0001" },
            { units: "15000001" },
            { output: "1.00" },
            { output: "0" },
            { output: "10000000000000001" },
            { reference: "invalid/ref" },
            { started: 0 },
            { started: now + 0.5 },
            { actionId: "" },
            { actionId: "abc\n" },
            { approval: true },
        ].map((change) =>
            JSON.stringify({ ...row, receipt: { ...row.receipt, ...change } })
        ),
        ...[
            { status: "in-flight" },
            { status: "pending", gas: "1" },
            { status: "failed", delivered: "4" },
            { status: "delivered", delivered: "1" },
            { status: "delivered", receipt: { ...row.receipt, actionId } },
            { signed: "unexpected" },
        ].map((change) => JSON.stringify({ ...row, ...change })),
    ]) {
        storage.set(name, data);
        expect(() => swapRecord(owner)).toThrow("storage");
        expect(() => recordSwap(next)).toThrow("storage");
        expect(() => attachAction(pending, actionId)).toThrow("storage");
        expect(() => finishSwap(pending, paid)).toThrow("storage");
        expect(storage.get(name)).toBe(data);
    }
    expect(setItem).toHaveBeenCalledTimes(1);
});

test("unavailable storage and silent write failures never count as persisted", () => {
    const blocked = () => {
        throw Error("blocked");
    };
    getItem.mockImplementationOnce(blocked);
    expect(() => recordSwap(quote)).toThrow("storage");
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockImplementationOnce(blocked);
    expect(() => recordSwap(quote)).toThrow("storage");
    setItem.mockImplementationOnce(() => {});
    expect(() => recordSwap(quote)).toThrow("storage");
    const pending = recordSwap(quote);
    setItem.mockImplementationOnce(() => {});
    expect(() => attachAction(pending, actionId)).toThrow("storage");
    setItem.mockImplementationOnce(() => {});
    expect(() => finishSwap(pending, paid)).toThrow("storage");
    expect(swapRecord(owner)).toEqual(pending);
});
