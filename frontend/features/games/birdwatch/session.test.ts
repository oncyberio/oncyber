/** @jest-environment jsdom */
import { birdSession } from "./session";
import { checkObservation, readBirds, type Sighting } from "./birds";
import { readRate } from "./budget";
import { hasObservation, lastObservation } from "./observationJournal";
import type { BirdQuote, EmbeddedTempo } from "../commerce/mainnet/embedded";
import { beginTransfer } from "../commerce/mainnet/journal";
import { relayRecord } from "../commerce/mainnet/relayJournal";
import { getRelayQuote } from "../commerce/mainnet/relayQuote";
import { isRelayQuote, type RelayQuote } from "../commerce/mainnet/relayOrder";
import { checkRelayReceipt } from "../commerce/mainnet/relaySettlement";
import { screenTransfer } from "../commerce/mainnet/screen";
import { LIFETIME, MAX_CAP, MAX_DRINK_FEE } from "../commerce/mainnet/terms";

// Keep the real spending limit, both journals and the wallet lock. Only
// wallet calls, price feed, RPC reads and remote policy checks are simulated.
jest.mock("./birds", () => ({
    ...jest.requireActual("./birds"),
    readBirds: jest.fn(),
    checkObservation: jest.fn(),
}));
jest.mock("./budget", () => ({
    ...jest.requireActual("./budget"),
    readRate: jest.fn(),
}));
jest.mock("../commerce/mainnet/relayQuote", () => ({
    getRelayQuote: jest.fn(),
}));
jest.mock("../commerce/mainnet/relayOrder", () => ({
    isRelayQuote: jest.fn(),
}));
jest.mock("../commerce/mainnet/relaySettlement", () => ({
    checkRelayReceipt: jest.fn(),
}));
jest.mock("../commerce/mainnet/screen", () => ({ screenTransfer: jest.fn() }));

const owner = "0x" + "11".repeat(20);
const other = "0x" + "22".repeat(20);
const hash = (byte: string) => "0x" + byte.repeat(32);
const source = { address: owner, transaction: hash("33") };
const observed = { address: owner, transaction: hash("44") };
const delivered = {
    status: "delivered",
    destinationTx: hash("55"),
    fee: 1500n,
};
const start = 1_900_000_000;
const seconds = () => Math.floor(Date.now() / 1000);
const rate = 2000n * 10n ** 8n;
const fee = 1_000_000_000_000_000n;
const gas = fee / 10n;
const topUp = fee + gas / 10n;
const sighting = Object.freeze({
    sanctuary: 2,
    bird: 3,
    name: "Robin",
    place: "Park",
    block: 135,
    fee,
});
const another = Object.freeze({ ...sighting, bird: 5, name: "Heron" });
const cap = 2_305_000n;
const funding = (changes: Partial<RelayQuote> = {}): RelayQuote =>
    Object.freeze({
        owner,
        recipient: owner,
        destination: 1 as const,
        output: topUp,
        units: 2_120_000n,
        fee: MAX_DRINK_FEE,
        expires: seconds() + 60,
        orderId: hash("aa"),
        requestId: hash("bb"),
        ...changes,
    });
const activation = { isActive: true };
const locks = { request: jest.fn() };
const original = ["userActivation", "locks"].map((k) =>
    Object.getOwnPropertyDescriptor(navigator, k)
);
let signal: AbortSignal;
beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(start * 1000);
    localStorage.clear();
    signal = new AbortController().signal;
    jest.spyOn(document, "hasFocus").mockReturnValue(true);
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: activation,
    });
    Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: locks,
    });
    activation.isActive = true;
    locks.request.mockImplementation(async (name, options, work) => {
        expect(name).toBe("oncyber:tempo:transfer:v1:" + owner);
        expect(options).toEqual({ mode: "exclusive", ifAvailable: true });
        return work({ name });
    });
    (readRate as jest.Mock).mockResolvedValue(rate);
    (readBirds as jest.Mock).mockResolvedValue([sighting]);
    (getRelayQuote as jest.Mock).mockImplementation(async () => funding());
    (isRelayQuote as unknown as jest.Mock).mockImplementation(
        (q) => q && Object.isFrozen(q) && q.expires > seconds()
    );
    (screenTransfer as jest.Mock).mockResolvedValue("review");
    (checkObservation as jest.Mock).mockResolvedValue("confirmed");
    (checkRelayReceipt as jest.Mock).mockResolvedValue(delivered);
});
afterEach(() => {
    localStorage.clear();
    ["userActivation", "locks"].forEach((key, i) => {
        if (original[i]) Object.defineProperty(navigator, key, original[i]);
        else Reflect.deleteProperty(navigator, key);
    });
    jest.restoreAllMocks();
    jest.useRealTimers();
});
function fixture(initialETH = gas) {
    const eth = jest.fn(() => initialETH);
    const active = jest.fn(() => true);
    const balance = jest.fn(async () => MAX_CAP);
    const wallet = {
        address: owner,
        dispose: jest.fn(),
        once: jest.fn(),
        sendCashout: jest.fn(),
        birdQuote: jest.fn(
            async (s: Sighting): Promise<BirdQuote> =>
                Object.freeze({
                    owner,
                    sighting: s,
                    balance: eth(),
                    gas,
                    expires: seconds() + 45,
                })
        ),
        relay: jest.fn(async (_q, _signal, before, allow) => {
            if (!allow()) throw Error("expired");
            before(source);
            if (!allow()) throw Error("expired");
            return source;
        }),
        observe: jest.fn(async (_q, _signal, before, allow) => {
            if (!allow()) throw Error("expired");
            before(observed);
            if (!allow()) throw Error("expired");
            return observed;
        }),
    } satisfies EmbeddedTempo;
    const session = birdSession(wallet, balance, active);
    const review = (amount = cap, s: Sighting = sighting) =>
        session.review(s, amount, signal);
    return { session, review, wallet, eth, active, balance };
}

test("a top-up and a later observation share one cap, charging the prepaid ETH once", async () => {
    const { session, review, wallet, eth, balance } = fixture();
    const first = await review();
    expect(first).toMatchObject({
        cap,
        remaining: cap,
        debit: 2_125_000n,
        total: cap,
        expires: start + 45,
        funding: { output: topUp, owner, recipient: owner, destination: 1 },
    });
    expect(Object.isFrozen(first)).toBe(true);
    expect(getRelayQuote).toHaveBeenCalledWith(
        { owner, recipient: owner, destination: 1, output: topUp },
        signal
    );
    expect(session.limit()).toBeUndefined();
    expect(screenTransfer).toHaveBeenCalledWith(
        { action: "allowance", units: cap },
        signal
    );
    expect(wallet.relay).not.toHaveBeenCalled();
    const pending = await session.sign(first, signal);
    expect(pending).toEqual({ step: "funding", record: relayRecord(owner) });
    expect(session.limit()).toEqual({
        cap,
        remaining: 180_000n,
        expires: start + LIFETIME,
    });
    expect(wallet.observe).not.toHaveBeenCalled();
    expect(wallet.relay).toHaveBeenCalledTimes(1);
    await expect(review()).rejects.toThrow("pending");
    (checkRelayReceipt as jest.Mock).mockResolvedValueOnce({
        status: "pending",
    });
    expect(await session.check(signal)).toEqual(pending);
    expect(session.limit().remaining).toBe(180_000n);
    // Funding takes longer than the first quote's TTL. A second host click
    // and a fresh funded Ethereum quote must be required.
    jest.advanceTimersByTime(70_000);
    expect(await session.check(signal)).toMatchObject({
        step: "funding",
        record: { status: "delivered", gas: 1500n },
    });
    expect(session.limit().remaining).toBe(183_500n);
    expect(wallet.observe).not.toHaveBeenCalled();
    await expect(session.sign(first, signal)).rejects.toThrow("inactive");
    eth.mockReturnValue(topUp + gas);
    balance.mockResolvedValue(0n);
    await expect(review(MAX_CAP)).rejects.toThrow("scope");
    const second = await review();
    expect(second.funding).toBeUndefined();
    expect(second).toMatchObject({
        remaining: 183_500n,
        debit: 180_000n,
        total: 180_000n,
        expires: start + 115,
    });
    expect(screenTransfer).toHaveBeenCalledTimes(1);
    expect(getRelayQuote).toHaveBeenCalledTimes(1);
    const observation = await session.sign(second, signal);
    expect(observation).toEqual({
        step: "observation",
        record: lastObservation(owner),
    });
    expect(session.limit().remaining).toBe(3_500n);
    expect(wallet.observe).toHaveBeenCalledWith(
        second.bird,
        signal,
        expect.any(Function),
        expect.any(Function)
    );
    await expect(review()).rejects.toThrow("pending");
    (checkObservation as jest.Mock).mockResolvedValueOnce("pending");
    expect(await session.check(signal)).toEqual(observation);
    expect(await session.check(signal)).toMatchObject({
        step: "observation",
        record: { status: "confirmed" },
    });
    expect(hasObservation(owner, sighting)).toBe(true);
    expect(session.unresolved()).toBeUndefined();
    await expect(review(cap, { ...sighting, block: 400 })).rejects.toThrow(
        "collected"
    );
    await expect(review(cap, another)).rejects.toThrow("limit");
    await expect(session.sign(second, signal)).rejects.toThrow("inactive");
    expect(wallet.once).not.toHaveBeenCalled();
    expect(wallet.sendCashout).not.toHaveBeenCalled();
    expect(wallet.observe).toHaveBeenCalledTimes(1);
});

test("an empty Ethereum wallet can use the full prepaid amount including the gas cushion after re-quoting", async () => {
    const { session, review, wallet, eth } = fixture(0n);
    const output = fee + gas + gas / 10n;
    const selected = 2_325_000n;
    (getRelayQuote as jest.Mock).mockResolvedValueOnce(
        funding({ output, units: 2_320_000n })
    );
    const first = await review(selected);
    expect(first).toMatchObject({
        debit: selected,
        total: selected,
        funding: { output },
    });
    await session.sign(first, signal);
    expect(session.limit().remaining).toBe(0n);
    (checkRelayReceipt as jest.Mock).mockResolvedValueOnce({
        ...delivered,
        fee: MAX_DRINK_FEE,
    });
    await session.check(signal);
    eth.mockReturnValue(output);
    wallet.birdQuote.mockResolvedValueOnce(
        Object.freeze({
            owner,
            sighting,
            balance: output,
            gas: gas + gas / 10n,
            expires: start + 45,
        })
    );
    const second = await review(selected);
    expect(second).toMatchObject({ debit: 0n, total: 0n, remaining: 0n });
    await session.sign(second, signal);
    await session.check(signal);
    expect(session.limit().remaining).toBe(0n);
    expect(getRelayQuote).toHaveBeenCalledTimes(1);
    expect(wallet.observe).toHaveBeenCalledTimes(1);
});

test("a funded wallet signs directly and cannot reuse a stale, copied, or in-flight review", async () => {
    const { session, review, wallet } = fixture(fee + gas);
    const stale = await review();
    const current = await review();
    await expect(session.sign(stale, signal)).rejects.toThrow("inactive");
    await expect(
        session.sign(Object.freeze({ ...current }), signal)
    ).rejects.toThrow("inactive");
    const pending = session.sign(current, signal);
    await expect(session.sign(current, signal)).rejects.toThrow("inactive");
    await pending;
    expect(getRelayQuote).not.toHaveBeenCalled();
    expect(wallet.relay).not.toHaveBeenCalled();
    expect(wallet.observe).toHaveBeenCalledTimes(1);
    expect(session.limit().remaining).toBe(105_000n);
    await session.check(signal);
    jest.advanceTimersByTime(LIFETIME * 1000);
    expect(session.limit()).toBeUndefined();
    await expect(review()).rejects.toThrow("collected");
});

test("an older review cannot replace a newer choice after a slow quote", async () => {
    const { review, session, wallet } = fixture(fee + gas);
    let complete: (quote: BirdQuote) => void;
    wallet.birdQuote.mockImplementationOnce(
        () =>
            new Promise<BirdQuote>((done) => {
                complete = done;
            })
    );
    const old = review();
    const next = await review(MAX_CAP, another);
    complete(
        Object.freeze({
            owner,
            sighting,
            balance: fee + gas,
            gas,
            expires: start + 45,
        })
    );
    await expect(old).rejects.toThrow("expired");
    await session.sign(next, signal);
    expect(lastObservation(owner).sighting).toEqual(another);
});

test.each(["moved", "price", "expired", "disconnected", "cleared", "blurred"])(
    "stops the top-up when the sighting or visit changes (%s)",
    async (reason) => {
        const { session, review, active, wallet } = fixture();
        const q = await review();
        (readBirds as jest.Mock).mockImplementationOnce(async () => {
            if (reason === "expired") jest.advanceTimersByTime(45_000);
            if (reason === "disconnected") active.mockReturnValue(false);
            if (reason === "cleared") session.clear();
            if (reason === "blurred")
                jest.spyOn(document, "hasFocus").mockReturnValue(false);
            if (reason === "moved") return [another];
            if (reason === "price") return [{ ...sighting, fee: fee + 1n }];
            return [sighting];
        });
        await expect(session.sign(q, signal)).rejects.toThrow("expired");
        expect(wallet.relay).not.toHaveBeenCalled();
        expect(session.limit()).toBeUndefined();
        expect(session.unresolved()).toBeUndefined();
    }
);

test.each(["expired", "stale", "owner", "fee", "pair", "blocked"])(
    "rejects %s terms before creating permission",
    async (reason) => {
        const { session, review, wallet } = fixture();
        const q = await wallet.birdQuote(sighting);
        if (reason === "expired")
            wallet.birdQuote.mockResolvedValueOnce({ ...q, expires: start });
        if (reason === "stale")
            (getRelayQuote as jest.Mock).mockResolvedValueOnce(
                funding({ expires: start + 3 })
            );
        if (reason === "owner")
            wallet.birdQuote.mockResolvedValueOnce({ ...q, owner: other });
        if (reason === "fee")
            wallet.birdQuote.mockResolvedValueOnce({
                ...q,
                sighting: { ...sighting, fee: fee + 1n },
            });
        if (reason === "pair")
            wallet.birdQuote.mockResolvedValueOnce({ ...q, sighting: another });
        if (reason === "blocked")
            (screenTransfer as jest.Mock).mockResolvedValueOnce("block");
        await expect(review()).rejects.toThrow(
            reason === "blocked" ? "screen" : "expired"
        );
        expect(session.limit()).toBeUndefined();
        expect(wallet.relay).not.toHaveBeenCalled();
        expect(wallet.observe).not.toHaveBeenCalled();
    }
);

test.each([
    [{ output: topUp - 1n }, "route"],
    [{ owner: other }, "route"],
    [{ recipient: other }, "route"],
    [{ destination: 8453 }, "route"],
    [{ units: 2_520_001n }, "fee"],
    [{ units: 1_817_999n }, "fee"],
] as const)(
    "rejects a substituted route or outlier price %o",
    async (fields, message) => {
        const { review } = fixture();
        (getRelayQuote as jest.Mock).mockResolvedValueOnce(
            funding(fields as Partial<RelayQuote>)
        );
        await expect(review(MAX_CAP)).rejects.toThrow(message);
    }
);

test("the full observation, embedded fees and outstanding transfers must all fit before signing", async () => {
    const { session, review, balance, wallet } = fixture();
    await expect(review(MAX_CAP + 5_000n)).rejects.toThrow("scope");
    await expect(review(2_195_000n)).rejects.toThrow("limit");
    await expect(review(2_300_000n)).rejects.toThrow("limit");
    balance.mockResolvedValueOnce(2_124_999n);
    await expect(review()).rejects.toThrow("funds");
    const q = await review();
    beginTransfer(
        {
            owner,
            to: other,
            units: 25_000n,
            fee: 5_000n,
            memo: hash("cc"),
            expires: start + 30,
        },
        false
    );
    await expect(session.sign(q, signal)).rejects.toThrow("pending");
    expect(wallet.relay).not.toHaveBeenCalled();
    expect(session.limit()).toBeUndefined();
});

test.each([
    "no activation",
    "lock",
    "no focus",
    "account",
    "aborted",
    "cleared",
    "expired",
])("rejects an invalid signing request (%s)", async (reason) => {
    const { session, review, wallet } = fixture(fee + gas);
    const q = await review();
    const abort = new AbortController();
    if (reason === "no activation") activation.isActive = false;
    if (reason === "lock")
        locks.request.mockImplementationOnce(async (_name, _options, work) =>
            work(null)
        );
    if (reason === "no focus")
        jest.spyOn(document, "hasFocus").mockReturnValue(false);
    if (reason === "account") wallet.address = other;
    if (reason === "aborted") abort.abort();
    if (reason === "cleared") session.clear();
    if (reason === "expired") jest.advanceTimersByTime(45_000);
    await expect(session.sign(q, abort.signal)).rejects.toThrow();
    expect(wallet.observe).not.toHaveBeenCalled();
    expect(session.limit()).toBeUndefined();
});

test.each([
    "disconnect",
    "rebound",
    "payer",
    "expired",
    "cleared",
    "abort",
    "missing callback",
])(
    "losing observation approval on %s cannot create a pending receipt",
    async (reason) => {
        const { session, review, wallet, active } = fixture(fee + gas);
        const q = await review();
        const abort = new AbortController();
        wallet.observe.mockImplementationOnce(
            async (_bird, _signal, before, allow) => {
                expect(allow()).toBe(true);
                if (reason === "disconnect") active.mockReturnValue(false);
                if (reason === "rebound") wallet.address = other;
                if (reason === "expired") jest.advanceTimersByTime(45_000);
                if (reason === "cleared") session.clear();
                if (reason === "abort") abort.abort();
                if (reason === "missing callback") return observed;
                if (reason !== "payer") expect(allow()).toBe(false);
                before(
                    reason === "payer"
                        ? { ...observed, address: other }
                        : observed
                );
                return observed;
            }
        );
        await expect(session.sign(q, abort.signal)).rejects.toThrow();
        expect(session.unresolved()).toBeUndefined();
        expect(session.limit()).toBeUndefined();
    }
);

test.each(["funding", "observation"])(
    "a lost %s response recovers the hash across reloads without a grant or retry",
    async (leg) => {
        const direct = leg === "observation";
        const { session, review, wallet } = fixture(direct ? fee + gas : gas);
        const method = direct ? wallet.observe : wallet.relay;
        method.mockImplementationOnce(async (_q, _signal, before) => {
            before(direct ? observed : source);
            throw Error("network");
        });
        const pending = await session.sign(await review(), signal);
        expect(pending.step).toBe(leg);
        session.clear();
        const reload = fixture();
        expect(reload.session.unresolved()).toEqual(pending);
        await expect(reload.review()).rejects.toThrow("pending");
        expect(await reload.session.check(signal)).toMatchObject({
            record: { status: direct ? "confirmed" : "delivered" },
        });
        expect(reload.session.limit()).toBeUndefined();
        expect(method).toHaveBeenCalledTimes(1);
        expect(reload.wallet.relay).not.toHaveBeenCalled();
        expect(reload.wallet.observe).not.toHaveBeenCalled();
    }
);

test.each(["refund", "failed"])(
    "revokes local permission when settlement is unsuccessful (%s)",
    async (state) => {
        const { session, review } = fixture(
            state === "refund" ? gas : fee + gas
        );
        await session.sign(await review(), signal);
        (checkRelayReceipt as jest.Mock).mockResolvedValueOnce({
            status: "refund",
        });
        (checkObservation as jest.Mock).mockResolvedValueOnce("failed");
        expect(await session.check(signal)).toMatchObject({
            record: { status: state },
        });
        expect(session.limit()).toBeUndefined();
        expect(session.unresolved()).toBeUndefined();
        expect(hasObservation(owner, sighting)).toBe(false);
    }
);

test.each(["disconnected", "wrong account"])(
    "an invalid lookup cannot free the pending amount or activate prepaid credit (%s)",
    async (reason) => {
        const { session, review, active, wallet } = fixture();
        const pending = await session.sign(await review(), signal);
        (checkRelayReceipt as jest.Mock).mockImplementationOnce(async () => {
            if (reason === "wrong account") wallet.address = other;
            else active.mockReturnValue(false);
            return delivered;
        });
        expect(await session.check(signal)).toEqual(pending);
        expect(session.limit().remaining).toBe(180_000n);
        expect(session.unresolved()).toEqual(pending);
        await expect(session.check(signal)).rejects.toThrow("inactive");
    }
);
