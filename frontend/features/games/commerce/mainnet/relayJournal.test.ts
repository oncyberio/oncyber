/** @jest-environment node */
import { finishDeposit, recordDeposit, relayRecord } from "./relayJournal";
import { MAX_CAP, MAX_DRINK_FEE } from "./terms";
import type { RelayQuote } from "./relayOrder";

const owner = "0x" + "ab".repeat(20);
const recipient = "0x" + "cd".repeat(20);
const hash = (byte: string) => "0x" + byte.repeat(32);
const quote: RelayQuote = Object.freeze({
    owner,
    recipient: owner,
    destination: 1,
    output: 500000000000000n,
    units: 1_021_440n,
    fee: MAX_DRINK_FEE,
    expires: 1_900_000_000,
    orderId: hash("ac"),
    requestId: hash("bd"),
});
const next: RelayQuote = Object.freeze({
    ...quote,
    output: 400000000000000n,
    orderId: hash("13"),
    requestId: hash("24"),
});
const paid = { address: owner, transaction: hash("ce") };
const other = { address: owner, transaction: hash("df") };
const delivered = {
    status: "delivered",
    destinationTx: hash("67"),
    fee: 481n,
} as const;
const storage = new Map<string, string>();
const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const getItem = jest.fn((key: string) => storage.get(key) ?? null);
const setItem = jest.fn((key: string, data: string) => {
    storage.set(key, data);
});

beforeEach(() => {
    storage.clear();
    jest.clearAllMocks();
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: { getItem, setItem },
    });
});
afterEach(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
});

test("reloading restores exactly one payer's pending receipt, never a permission or signature", () => {
    expect(relayRecord(owner)).toBeUndefined();
    const record = recordDeposit(quote, paid);
    const { expires: _, ...terms } = quote;
    expect(record).toMatchObject({
        status: "pending",
        started: expect.any(Number),
        receipt: { ...terms, transaction: paid.transaction },
    });
    const raw = JSON.parse([...storage.values()][0]);
    expect(raw).toEqual({
        status: "pending",
        started: record.started,
        receipt: {
            ...terms,
            transaction: paid.transaction,
            output: "500000000000000",
            units: "1021440",
            fee: "5000",
        },
    });
    expect(relayRecord(recipient)).toBeUndefined();
    jest.isolateModules(() => {
        const journal: typeof import("./relayJournal") = require("./relayJournal");
        const restored = journal.relayRecord("0x" + "AB".repeat(20));
        expect(restored).toEqual(record);
        expect(Object.isFrozen(restored)).toBe(true);
        expect(Object.isFrozen(restored.receipt)).toBe(true);
        expect(() => journal.recordDeposit(next, other)).toThrow("pending");
        journal.finishDeposit(restored, delivered);
    });
    expect(relayRecord(owner)).toEqual({
        ...record,
        status: "delivered",
        destinationTx: delivered.destinationTx,
        gas: delivered.fee,
    });
    expect(() => finishDeposit(record, { status: "refund" })).toThrow(
        "pending"
    );
});

test("refunds never imply delivery and stale callbacks cannot replace a newer pending transfer", () => {
    const first = recordDeposit(quote, paid);
    const refund = finishDeposit(first, { status: "refund" });
    expect(refund.status).toBe("refund");
    expect(refund.gas).toBeUndefined();
    expect(refund.destinationTx).toBeUndefined();
    expect(relayRecord(owner)).toEqual(refund);
    for (const [attempt, payment] of [
        [{ ...next, orderId: hash("AC") }, other],
        [{ ...next, requestId: hash("BD") }, other],
        [next, { ...other, transaction: hash("CE") }],
    ] as const)
        expect(() => recordDeposit(attempt, payment)).toThrow("pending");
    const newer = recordDeposit(next, other);
    expect(() => finishDeposit(first, delivered)).toThrow("pending");
    expect(relayRecord(owner)).toEqual(newer);
});

test("storing the full eight-digit cap does not round a single micro-unit of gas", () => {
    const units = MAX_CAP - MAX_DRINK_FEE;
    const full = { ...quote, output: quote.output, units };
    const pending = recordDeposit(full, paid);
    expect(pending.receipt.units).toBe(14_995_000n);
    finishDeposit(pending, { ...delivered, fee: 1n });
    expect(relayRecord(owner).gas).toBe(1n);
});

test("invalid deposit data is rejected before any write", () => {
    for (const payment of [
        { ...paid, address: recipient },
        { ...paid, transaction: "0x1234" },
    ])
        expect(() => recordDeposit(quote, payment)).toThrow("scope");
    for (const change of [
        { units: 0n },
        { units: MAX_CAP },
        { fee: 1n },
        { output: MAX_CAP, units: MAX_CAP },
        { destination: 792703809 as 1 },
        { orderId: hash("00") },
        { requestId: hash("AC") },
        { recipient: "invalid" },
    ])
        expect(() => recordDeposit({ ...quote, ...change }, paid)).toThrow(
            "storage"
        );
    expect(setItem).not.toHaveBeenCalled();
});

test("altered terms or invalid settlement cannot destroy a pending recovery record", () => {
    const record = recordDeposit(quote, paid);
    for (const change of [
        { destination: 10 },
        { recipient },
        { units: quote.units + 1n },
        { output: quote.output + 1n },
        { fee: 1n },
        { transaction: other.transaction },
        { orderId: next.orderId },
        { requestId: next.requestId },
    ]) {
        const altered = {
            ...record,
            receipt: { ...record.receipt, ...change },
        };
        expect(() =>
            finishDeposit(altered as typeof record, delivered)
        ).toThrow("pending");
    }
    for (const change of [
        { fee: 0n },
        { fee: -1n },
        { fee: MAX_DRINK_FEE + 1n },
        { destinationTx: "0xff" },
        { destinationTx: hash("CE") },
    ])
        expect(() =>
            finishDeposit(record, { ...delivered, ...change })
        ).toThrow("storage");
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(relayRecord(owner)).toEqual(record);
});

test("unreadable, blocked and silently failing storage all prevent submission", () => {
    getItem.mockImplementationOnce(() => {
        throw Error("denied");
    });
    expect(() => recordDeposit(quote, paid)).toThrow("storage");
    setItem.mockImplementationOnce(() => {
        throw Error("full");
    });
    expect(() => recordDeposit(quote, paid)).toThrow("storage");
    setItem.mockImplementationOnce(() => {});
    expect(() => recordDeposit(quote, paid)).toThrow("storage");
    expect(storage.size).toBe(0);
    const pending = recordDeposit(quote, paid);
    setItem.mockImplementationOnce(() => {});
    expect(() => finishDeposit(pending, delivered)).toThrow("storage");
    expect(relayRecord(owner)).toEqual(pending);
});

test("malformed local data blocks recovery and cannot be overwritten by a new transfer", () => {
    recordDeposit(quote, paid);
    const [[key, data]] = [...storage.entries()];
    const row = JSON.parse(data);
    const invalid = [
        "{",
        "null",
        " ".repeat(1501),
        "{}",
        ...[
            { owner: recipient },
            { recipient: "bad" },
            { destination: 4217 },
            { units: "0" },
            { units: "15000000" },
            { units: "001021440" },
            { output: "1000000.0" },
            { output: "0" },
            { output: 1000000 },
            { fee: "5001" },
            { orderId: hash("BD") },
            { requestId: "bad" },
            { transaction: hash("00") },
        ].map((change) =>
            JSON.stringify({ ...row, receipt: { ...row.receipt, ...change } })
        ),
        ...[
            { status: "success" },
            { started: 0 },
            { started: 0.5 },
            { gas: "1" },
            { destinationTx: delivered.destinationTx },
            { status: "refund", gas: "3" },
            {
                status: "delivered",
                destinationTx: delivered.destinationTx,
                gas: "0",
            },
            { status: "delivered", destinationTx: paid.transaction, gas: "1" },
        ].map((change) => JSON.stringify({ ...row, ...change })),
    ];
    for (const raw of invalid) {
        storage.set(key, raw);
        expect(() => relayRecord(owner)).toThrow("storage");
        expect(() => recordDeposit(next, other)).toThrow("storage");
        expect(storage.get(key)).toBe(raw);
    }
});
