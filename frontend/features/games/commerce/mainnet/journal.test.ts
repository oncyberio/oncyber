/** @jest-environment jsdom */
import {
    beginTransfer,
    clearTransfer,
    readTransfer,
    settled,
    submitted,
    withTransferLock,
} from "./journal";
import { OUSD } from "./terms";

const owner = "0x" + "a".repeat(40);
const quote = {
    owner,
    to: "0x" + "b".repeat(40),
    units: (1n << 100n) + 1n,
    memo: "0x" + "c".repeat(64),
    expires: 1700000000,
    fee: 321n,
};
const other = { ...quote, memo: "0x" + "d".repeat(64) };
const payment = { address: owner, transaction: "0x" + "e".repeat(64) };

afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
    Reflect.deleteProperty(navigator, "locks");
});

test("the pre-send marker and receipt survive reload without provider secrets", () => {
    const privateQuote = { ...quote, signature: "secret" };
    const privatePayment = { ...payment, signingKey: "secret" };
    const started = Date.now();
    beginTransfer(privateQuote, false);
    const record = readTransfer(owner.toUpperCase());
    expect(record).toMatchObject({ quote, status: "sending", auto: false });
    expect(record.started).toBeGreaterThanOrEqual(started);
    expect(localStorage.getItem(localStorage.key(0))).not.toContain("secret");
    expect(() => beginTransfer(other, false)).toThrow("pending");
    settled(quote);
    expect(readTransfer(owner).status).toBe("sending");
    submitted(quote, privatePayment);
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem(localStorage.key(0))).not.toContain("secret");
    jest.isolateModules(() => {
        const journal = require("./journal");
        expect(journal.readTransfer(owner)).toEqual({
            ...record,
            payment,
            status: "pending",
        });
        expect(() => journal.beginTransfer(other, false)).toThrow("pending");
        journal.settled(quote);
    });
    expect(readTransfer(owner).status).toBe("verified");
    expect(() => beginTransfer(quote, false)).toThrow("pending");
});

test("stale callbacks cannot replace, remove, or verify another transfer", () => {
    beginTransfer(quote, false);
    submitted(quote, payment);
    settled(quote);
    beginTransfer(other, false);
    submitted(quote, payment);
    submitted({ ...other, units: 1n }, payment);
    expect(readTransfer(owner).status).toBe("sending");
    submitted(other, payment);
    submitted(other, { ...payment, transaction: quote.memo });
    settled(quote);
    clearTransfer(quote);
    expect(readTransfer(owner)).toMatchObject({
        quote: other,
        payment,
        status: "pending",
    });
    clearTransfer(other);
    expect(readTransfer(owner)).toBeUndefined();
});

test("a payment from a different address cannot be used as a receipt", () => {
    beginTransfer(quote, false);
    expect(() => submitted(quote, { ...payment, address: quote.to })).toThrow(
        "storage"
    );
    expect(() => submitted(quote, { ...payment, transaction: "0x" })).toThrow(
        "storage"
    );
    expect(readTransfer(owner).status).toBe("sending");
    const second = { ...quote, owner: quote.to, to: owner };
    beginTransfer(second, false);
    clearTransfer(quote);
    expect(readTransfer(second.owner).quote).toEqual(second);
});

test("malformed, mismatched or unavailable storage fails closed before sending", () => {
    beginTransfer(quote, false);
    const key = localStorage.key(0);
    const row = JSON.parse(localStorage.getItem(key));
    const badRows = [
        { from: quote.to },
        { to: OUSD },
        { to: owner },
        { memo: "0x" },
        { units: "0" },
        { units: (1n << 256n).toString() },
        { fee: "-1" },
        { auto: 1 },
        { expires: null },
        { started: 0 },
        { status: "verified" },
        { tx: payment.transaction },
        { status: "paid" },
        { signature: "secret" },
    ];
    for (const raw of [
        "{",
        ...badRows.map((patch) => JSON.stringify({ ...row, ...patch })),
    ]) {
        localStorage.setItem(key, raw);
        expect(readTransfer(owner)).toBeUndefined();
        expect(() => beginTransfer(other, false)).toThrow("storage");
        expect(localStorage.getItem(key)).toBe(raw);
    }
    localStorage.clear();
    jest.spyOn(Storage.prototype, "setItem")
        .mockImplementationOnce(() => {
            throw Error("quota");
        })
        .mockImplementationOnce(() => {});
    expect(() => beginTransfer(quote, false)).toThrow("storage");
    expect(() => beginTransfer(quote, false)).toThrow("storage");
    expect(readTransfer(owner)).toBeUndefined();
});

test("Web Locks skip busy wallets and hold an exclusive per-owner lock", async () => {
    const request = jest.fn(async (_name, _options, run) => run(null));
    Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: { request },
    });
    const work = jest.fn(async () => {
        beginTransfer(quote, true);
        return "started";
    });
    await expect(withTransferLock(owner, work)).rejects.toThrow("busy");
    expect(work).not.toHaveBeenCalled();
    request.mockImplementationOnce(async (_name, _options, run) => run({}));
    await expect(withTransferLock(owner.toUpperCase(), work)).resolves.toBe(
        "started"
    );
    expect(request.mock.calls[0][0]).toEqual(request.mock.calls[1][0]);
    expect(request.mock.calls[0][1]).toEqual({
        mode: "exclusive",
        ifAvailable: true,
    });
    expect(readTransfer(owner).auto).toBe(true);
});

test("without Web Locks the journal only allows manual transfers", async () => {
    await expect(
        withTransferLock(owner, async () => beginTransfer(quote, true))
    ).rejects.toThrow("storage");
    await withTransferLock(owner, async () => beginTransfer(quote, false));
    await expect(
        withTransferLock(owner, async () => beginTransfer(other, false))
    ).rejects.toThrow("pending");
});
