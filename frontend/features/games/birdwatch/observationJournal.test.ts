/** @jest-environment node */
import type { BirdQuote } from "../commerce/mainnet/embedded";
import {
    finishObservation,
    hasObservation,
    lastObservation,
    recordObservation,
} from "./observationJournal";

const owner = "0x" + "ab".repeat(20);
const other = "0x" + "cd".repeat(20);
const hash = (byte: string) => "0x" + byte.repeat(32);
const paid = { address: owner, transaction: hash("de") };
const next = { address: owner, transaction: hash("ef") };
const sighting = Object.freeze({
    sanctuary: 10,
    bird: 100,
    name: "Heron",
    place: "Lake",
    block: 123,
    fee: 1_000_000_000_000_001n,
});
const quote: BirdQuote = Object.freeze({
    owner,
    sighting,
    balance: 3_000_000_000_000_000n,
    gas: 200_000_000_000_000n,
    expires: 1_900_000_000,
});
const another = { ...quote, sighting: { ...sighting, sanctuary: 1 } };
const storage = new Map<string, string>();
const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const getItem = jest.fn((key: string) => storage.get(key) ?? null);
const setItem = jest.fn((key: string, value: string) => {
    storage.set(key, value);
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

test("recovery after reload never recreates a quote, signed payload or permission", () => {
    expect(lastObservation(owner)).toBeUndefined();
    const extra = {
        ...quote,
        sighting: { ...sighting, privateNote: "not for storage" },
        walletToken: "secret",
    };
    const payment = { ...paid, raw: "signed bytes" };
    const pending = recordObservation(extra, payment);
    expect(pending).toEqual({
        owner,
        sighting,
        transaction: paid.transaction,
        started: expect.any(Number),
        status: "pending",
    });
    expect(JSON.parse([...storage.values()][0])).toEqual({
        ...pending,
        sighting: { ...sighting, fee: sighting.fee.toString() },
        confirmed: [],
    });
    expect(hasObservation(owner, sighting)).toBe(false);
    expect(lastObservation(other)).toBeUndefined();
    jest.isolateModules(() => {
        const journal: typeof import("./observationJournal") = require("./observationJournal");
        const loaded = journal.lastObservation("0x" + "AB".repeat(20));
        expect(loaded).toEqual(pending);
        expect(Object.isFrozen(loaded)).toBe(true);
        expect(Object.isFrozen(loaded.sighting)).toBe(true);
        expect(() => journal.recordObservation(another, next)).toThrow(
            "pending"
        );
        journal.finishObservation(loaded, "confirmed");
    });
    expect(lastObservation(owner)).toEqual({ ...pending, status: "confirmed" });
    expect(hasObservation(owner, sighting)).toBe(true);
    expect(hasObservation(other, sighting)).toBe(false);
    expect(() => finishObservation(pending, "failed")).toThrow("pending");
});

test("earlier confirmations survive later mints and renamed birds, scoped to the payer and pair", () => {
    finishObservation(recordObservation(quote, paid), "confirmed");
    expect(hasObservation(owner, another.sighting)).toBe(false);
    const newer = recordObservation(another, next);
    expect(hasObservation(owner, sighting)).toBe(true);
    finishObservation(newer, "confirmed");
    const renamed = {
        ...sighting,
        name: "Reed",
        place: "Pond",
        block: 234,
        fee: sighting.fee + 1n,
    };
    expect(hasObservation(owner, renamed)).toBe(true);
    expect(hasObservation(owner, another.sighting)).toBe(true);
    expect(() =>
        recordObservation({ ...quote, sighting: renamed }, paid)
    ).toThrow("pending");
    const separate = recordObservation(
        { ...quote, owner: other },
        { address: other, transaction: hash("bc") }
    );
    expect(lastObservation(other)).toEqual(separate);
    expect(lastObservation(owner)?.transaction).toBe(next.transaction);
});

test("only a verified failure permits a new transaction for the same pair", () => {
    const pending = recordObservation(quote, paid);
    const failed = finishObservation(pending, "failed");
    expect(lastObservation(owner)).toEqual(failed);
    expect(hasObservation(owner, sighting)).toBe(false);
    expect(() =>
        recordObservation(another, { ...paid, transaction: hash("DE") })
    ).toThrow("pending");
    const retry = recordObservation(quote, next);
    expect(() => finishObservation(pending, "confirmed")).toThrow("pending");
    expect(lastObservation(owner)).toEqual(retry);
    expect(finishObservation(retry, "confirmed").status).toBe("confirmed");
    expect(() => recordObservation(quote, paid)).toThrow("pending");
});

test("mismatched settlement or invalid state preserves the exact pending receipt", () => {
    const pending = recordObservation(quote, paid);
    const changes = [
        { owner: other },
        { owner: "0x" + "AB".repeat(20) },
        { status: "failed" as const },
        { transaction: next.transaction },
        { started: pending.started + 1 },
        { extra: "unexpected" },
        ...[
            { bird: 99 },
            { sanctuary: 1 },
            { block: 124 },
            { fee: sighting.fee + 1n },
            { place: "Pond" },
            { name: "Duck" },
            { extra: "unexpected" },
        ].map((change) => ({ sighting: { ...sighting, ...change } })),
    ];
    for (const change of changes)
        expect(() =>
            finishObservation({ ...pending, ...change }, "confirmed")
        ).toThrow("pending");
    expect(() => finishObservation(pending, "pending" as "failed")).toThrow(
        "storage"
    );
    expect(lastObservation(owner)).toEqual(pending);
    expect(setItem).toHaveBeenCalledTimes(1);
});

test("invalid owner, transaction or sighting cannot overwrite earlier records", () => {
    const stored = finishObservation(
        recordObservation(quote, paid),
        "confirmed"
    );
    for (const payment of [
        { ...next, address: other },
        { ...next, transaction: hash("00") },
        { ...next, transaction: "0x23" },
        { ...next, transaction: next.transaction.toUpperCase() },
    ])
        expect(() => recordObservation(another, payment)).toThrow("scope");
    for (const change of [
        { name: "" },
        { name: "a".repeat(65) },
        { place: "\nLake" },
        { bird: 101 },
        { sanctuary: 0 },
        { block: -1 },
        { fee: -1n },
    ])
        expect(() =>
            recordObservation(
                { ...another, sighting: { ...another.sighting, ...change } },
                next
            )
        ).toThrow();
    expect(lastObservation(owner)).toEqual(stored);
    expect(setItem).toHaveBeenCalledTimes(2);
});

test("disabled storage, silent dropped writes or failed readback prevent broadcast or settlement", () => {
    const blocked = () => {
        throw Error("blocked");
    };
    getItem.mockImplementationOnce(blocked);
    expect(() => recordObservation(quote, paid)).toThrow("storage");
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockImplementationOnce(blocked);
    expect(() => recordObservation(quote, paid)).toThrow("storage");
    setItem.mockImplementationOnce(() => {});
    expect(() => recordObservation(quote, paid)).toThrow("storage");
    getItem.mockReturnValueOnce(null).mockImplementationOnce(blocked);
    expect(() => recordObservation(quote, paid)).toThrow("storage");
    const saved = lastObservation(owner);
    expect(saved.status).toBe("pending");
    setItem.mockImplementationOnce(() => {});
    expect(() => finishObservation(saved, "confirmed")).toThrow("storage");
    expect(lastObservation(owner)).toEqual(saved);
    expect(() => recordObservation(another, next)).toThrow("pending");
});

test("corrupt records block all reads and replacements without erasing recovery data", () => {
    const pending = recordObservation(quote, paid);
    const [[key, data]] = [...storage.entries()];
    const row = JSON.parse(data);
    const invalid = [
        "",
        "{",
        "null",
        "{}",
        "x".repeat(6145),
        ...[
            { owner: other },
            { started: 0 },
            { started: 1.5 },
            { transaction: hash("00") },
            { status: "confirmed" },
            { status: "sent" },
            { signed: "raw" },
            { confirmed: null },
            { confirmed: [0] },
            { confirmed: [1001] },
            { confirmed: [1, 1] },
            { confirmed: [2, 1] },
            { confirmed: [1000] },
            { confirmed: ["1"] },
            { confirmed: [1.5] },
        ].map((change) => JSON.stringify({ ...row, ...change })),
        ...[
            { bird: 0 },
            { sanctuary: 11 },
            { block: 0 },
            { name: 42 },
            { place: "Lake\u202e" },
            { fee: "01000000000000001" },
            { fee: 10 },
            { fee: "0" },
            { fee: "1e15" },
            { fee: "10000000000000001" },
            { extra: "unexpected" },
        ].map((change) =>
            JSON.stringify({ ...row, sighting: { ...row.sighting, ...change } })
        ),
    ];
    for (const raw of invalid) {
        storage.set(key, raw);
        expect(() => lastObservation(owner)).toThrow("storage");
        expect(() => hasObservation(owner, sighting)).toThrow("storage");
        expect(() => recordObservation(another, next)).toThrow("storage");
        expect(() => finishObservation(pending, "failed")).toThrow("storage");
        expect(storage.get(key)).toBe(raw);
    }
    expect(setItem).toHaveBeenCalledTimes(1);
});
