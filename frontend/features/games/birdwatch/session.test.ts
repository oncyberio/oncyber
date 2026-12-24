/** @jest-environment jsdom */
import { birdSession } from "./session";
import {
    hasDeliveredEth,
    checkObservation,
    readBirds,
    type Sighting,
} from "./birds";
import { readRate } from "./budget";
import { hasObservation, lastObservation } from "./observationJournal";
import type { BirdQuote, EmbeddedTempo } from "../commerce/mainnet/embedded";
import { beginTransfer } from "../commerce/mainnet/journal";
import { recordDeposit } from "../commerce/mainnet/relayJournal";
import { swapRecord } from "./swapJournal";
import {
    getPrivyFunding,
    isPrivyFunding,
    type PrivyFunding,
} from "./privySwap";
import { checkRelayReceipt } from "../commerce/mainnet/relaySettlement";
import { screenTransfer } from "../commerce/mainnet/screen";
import { LIFETIME, MAX_CAP, MAX_DRINK_FEE } from "../commerce/mainnet/terms";

// Keep the real spending limit, both journals and the wallet lock. Only
// wallet calls, price feed, RPC reads and remote policy checks are simulated.
jest.mock("./birds", () => ({
    ...jest.requireActual("./birds"),
    hasDeliveredEth: jest.fn(),
    readBirds: jest.fn(),
    checkObservation: jest.fn(),
}));
jest.mock("./budget", () => ({
    ...jest.requireActual("./budget"),
    readRate: jest.fn(),
}));
jest.mock("./privySwap", () => ({
    ...jest.requireActual("./privySwap"),
    getPrivyFunding: jest.fn(),
    isPrivyFunding: jest.fn(),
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
    actionId: "actionId",
    gas: 1500n,
    output: 1_010_000_000_000_000n,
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
const funding = (changes: Partial<PrivyFunding> = {}): PrivyFunding =>
    Object.freeze({
        owner,
        recipient: owner,
        destination: 1 as const,
        output: topUp,
        units: 2_120_000n,
        fee: MAX_DRINK_FEE,
        expires: seconds() + 60,
        provider: "privy" as const,
        reference: "cd7c78c3-62a6-4f93-b6ff-91752cd18a9b",
        estimated: changes.output ?? topUp,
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
    (getPrivyFunding as jest.Mock).mockImplementation(async () => funding());
    (isPrivyFunding as unknown as jest.Mock).mockImplementation(
        (q) => q && Object.isFrozen(q) && q.expires > seconds()
    );
    (screenTransfer as jest.Mock).mockResolvedValue("review");
    (checkObservation as jest.Mock).mockResolvedValue("confirmed");
    (hasDeliveredEth as jest.Mock).mockResolvedValue(true);
    status.mockResolvedValue(delivered);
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
const status = jest.fn();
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
        swapStatus: status,
        swap: jest.fn(async (_q, _signal, before, allow) => {
            if (!allow()) throw Error("expired");
            before();
            if (!allow()) throw Error("expired");
            return "actionId";
        }),
        observe: jest.fn(async (_q, _signal, before, allow) => {
            if (!allow()) throw Error("expired");
            before(observed);
            if (!allow()) throw Error("expired");
            return observed;
        }),
    } satisfies EmbeddedTempo;
    const session = birdSession(wallet, balance, active, "account");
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
    expect(getPrivyFunding).toHaveBeenCalledWith(
        "account",
        owner,
        topUp,
        2_020_000n,
        2_125_000n,
        signal
    );
    expect(session.limit()).toBeUndefined();
    expect(screenTransfer).toHaveBeenCalledWith(
        { action: "allowance", units: cap },
        signal
    );
    expect(wallet.swap).not.toHaveBeenCalled();
    const pending = await session.sign(first, signal);
    expect(pending).toEqual({ step: "funding", record: swapRecord(owner) });
    expect(session.limit()).toEqual({
        cap,
        remaining: 180_000n,
        expires: start + LIFETIME,
    });
    expect(wallet.observe).not.toHaveBeenCalled();
    expect(wallet.swap).toHaveBeenCalledTimes(1);
    await expect(review()).rejects.toThrow("pending");
    status.mockResolvedValueOnce({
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
    expect(getPrivyFunding).toHaveBeenCalledTimes(1);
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
        expect.any(Function),
        undefined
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

test("one approval covers exactly the reviewed swap and observation", async () => {
    const { session, review, wallet } = fixture();
    const q = await review();
    await session.sign(q, signal);
    expect(wallet.swap).toHaveBeenCalledWith(
        q.funding,
        signal,
        expect.any(Function),
        expect.any(Function),
        q.bird
    );
    activation.isActive = false;
    jest.advanceTimersByTime(8_000);
    expect(await session.check(signal)).toMatchObject({
        step: "funding",
        record: { status: "delivered" },
    });
    expect(wallet.observe).not.toHaveBeenCalled();
    const pay = () => session.finishPurchase(q, signal);
    const first = pay();
    expect(await pay()).toBeUndefined();
    expect(await first).toEqual({
        step: "observation",
        record: lastObservation(owner),
    });
    expect(wallet.observe).toHaveBeenCalledWith(
        q.bird,
        signal,
        expect.any(Function),
        expect.any(Function),
        q.funding
    );
    expect(hasDeliveredEth).toHaveBeenLastCalledWith(owner, fee + gas, signal);
    expect(session.limit().remaining).toBe(3_500n);
    expect(await session.check(signal)).toMatchObject({
        step: "observation",
        record: { status: "confirmed" },
    });
    expect(await pay()).toBeUndefined();
    expect(hasObservation(owner, sighting)).toBe(true);
    expect(getPrivyFunding).toHaveBeenCalledTimes(1);
    expect(wallet.birdQuote).toHaveBeenCalledTimes(1);
    expect(wallet.swap).toHaveBeenCalledTimes(1);
    expect(wallet.observe).toHaveBeenCalledTimes(1);
});

test.each([
    "unverified balance",
    "short fill",
    "unknown gas",
    "fee overrun",
    "rejected",
    "pending",
])("a swap with %s cannot spend ETH automatically", async (reason) => {
    const { session, review, wallet } = fixture();
    // A generous cap cannot authorize exceeding this particular quote.
    const q = await review(MAX_CAP);
    await session.sign(q, signal);
    if (reason === "unverified balance")
        (hasDeliveredEth as jest.Mock).mockResolvedValue(false);
    if (reason === "short fill")
        status.mockResolvedValue({ ...delivered, output: topUp - 1n });
    if (reason === "unknown gas")
        status.mockResolvedValue({ ...delivered, gas: undefined });
    if (reason === "fee overrun")
        status.mockResolvedValue({ ...delivered, gas: MAX_DRINK_FEE + 1n });
    if (reason === "rejected" || reason === "pending")
        status.mockResolvedValue({ status: reason });
    await session.check(signal);
    expect(await session.finishPurchase(q, signal)).toBeUndefined();
    expect(wallet.swap).toHaveBeenCalledTimes(1);
    expect(wallet.observe).not.toHaveBeenCalled();
    expect(lastObservation(owner)).toBeUndefined();
});

test.each([
    "copied review",
    "replaced signal",
    "closed sheet",
    "expired",
    "revoked limit",
    "disconnected",
    "wallet changed",
    "blurred",
    "new review",
])(
    "an interrupted purchase stays settled only at the swap (%s)",
    async (reason) => {
        const { session, review, wallet, active, eth } = fixture();
        const q = await review(MAX_CAP);
        const controller = new AbortController();
        await session.sign(q, controller.signal);
        await session.check(controller.signal);
        activation.isActive = false;
        if (reason === "closed sheet") controller.abort();
        if (reason === "expired") jest.advanceTimersByTime(45_000);
        if (reason === "revoked limit") session.clear();
        if (reason === "disconnected") active.mockReturnValue(false);
        if (reason === "wallet changed") wallet.address = other;
        if (reason === "blurred")
            jest.spyOn(document, "hasFocus").mockReturnValue(false);
        if (reason === "new review") {
            eth.mockReturnValue(topUp + gas);
            await review(MAX_CAP, another);
        }
        const purchase = await session.finishPurchase(
            reason === "copied review" ? Object.freeze({ ...q }) : q,
            reason === "replaced signal" ? signal : controller.signal
        );
        expect(purchase).toBeUndefined();
        expect(swapRecord(owner).status).toBe("delivered");
        expect(lastObservation(owner)).toBeUndefined();
        expect(wallet.observe).not.toHaveBeenCalled();
        expect(wallet.swap).toHaveBeenCalledTimes(1);
    }
);

test("reconciling a swap after reload never restores purchase consent", async () => {
    const { session, review, wallet } = fixture();
    const q = await review();
    await session.sign(q, signal);
    session.clear();
    const reload = fixture();
    expect(await reload.session.check(signal)).toMatchObject({
        step: "funding",
        record: { status: "delivered" },
    });
    expect(await reload.session.finishPurchase(q, signal)).toBeUndefined();
    expect(await session.finishPurchase(q, signal)).toBeUndefined();
    expect(reload.wallet.swap).not.toHaveBeenCalled();
    expect(reload.wallet.observe).not.toHaveBeenCalled();
    expect(wallet.swap).toHaveBeenCalledTimes(1);
    expect(wallet.observe).not.toHaveBeenCalled();
});

test.each(["lost response", "new lookup signal"])(
    "a recovered transfer is receipt-only after a %s",
    async (reason) => {
        const { session, review, wallet } = fixture();
        const q = await review();
        if (reason === "lost response")
            wallet.swap.mockImplementationOnce(async (_q, _signal, before) => {
                before();
                throw Error("network");
            });
        await session.sign(q, signal);
        const lookup =
            reason === "new lookup signal"
                ? new AbortController().signal
                : signal;
        expect(await session.check(lookup)).toMatchObject({
            step: "funding",
            record: { status: "delivered" },
        });
        expect(await session.finishPurchase(q, signal)).toBeUndefined();
        expect(wallet.swap).toHaveBeenCalledTimes(1);
        expect(wallet.observe).not.toHaveBeenCalled();
    }
);

test("an empty Ethereum wallet can use the full prepaid amount including the gas cushion after re-quoting", async () => {
    const { session, review, wallet, eth } = fixture(0n);
    const output = fee + gas + gas / 10n;
    const selected = 2_325_000n;
    (getPrivyFunding as jest.Mock).mockResolvedValueOnce(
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
    status.mockResolvedValueOnce({
        ...delivered,
        output,
        gas: MAX_DRINK_FEE,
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
    expect(getPrivyFunding).toHaveBeenCalledTimes(1);
    expect(wallet.observe).toHaveBeenCalledTimes(1);
});

test("a funded ETH wallet with no OUSD signs directly and cannot reuse a stale, copied, or in-flight review", async () => {
    const { session, review, wallet, balance } = fixture(fee + gas);
    balance.mockResolvedValue(0n);
    const stale = await review();
    const current = await review();
    expect(current.funding).toBeUndefined();
    await expect(session.sign(stale, signal)).rejects.toThrow("inactive");
    await expect(
        session.sign(Object.freeze({ ...current }), signal)
    ).rejects.toThrow("inactive");
    const pending = session.sign(current, signal);
    await expect(session.sign(current, signal)).rejects.toThrow("inactive");
    await pending;
    expect(getPrivyFunding).not.toHaveBeenCalled();
    expect(wallet.swap).not.toHaveBeenCalled();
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

test.each([
    "moved",
    "price",
    "rewound",
    "rename",
    "expired",
    "disconnected",
    "cleared",
    "blurred",
])(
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
            if (reason === "rewound")
                return [{ ...sighting, block: sighting.block - 1 }];
            if (reason === "rename") return [{ ...sighting, name: "Changed" }];
            if (reason === "price") return [{ ...sighting, fee: fee + 1n }];
            return [sighting];
        });
        await expect(session.sign(q, signal)).rejects.toThrow("expired");
        expect(wallet.swap).not.toHaveBeenCalled();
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
            (getPrivyFunding as jest.Mock).mockResolvedValueOnce(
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
        expect(wallet.swap).not.toHaveBeenCalled();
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
        (getPrivyFunding as jest.Mock).mockResolvedValueOnce(
            funding(fields as Partial<PrivyFunding>)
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
    expect(wallet.swap).not.toHaveBeenCalled();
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
        const method: jest.Mock = direct ? wallet.observe : wallet.swap;
        method.mockImplementationOnce(async (_q, _signal, before) => {
            if (direct) before(observed);
            else before();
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
        expect(reload.wallet.swap).not.toHaveBeenCalled();
        expect(reload.wallet.observe).not.toHaveBeenCalled();
    }
);

test.each(["rejected", "failed"])(
    "revokes local permission when settlement is unsuccessful (%s)",
    async (state) => {
        const { session, review } = fixture(
            state === "rejected" ? gas : fee + gas
        );
        await session.sign(await review(), signal);
        status.mockResolvedValueOnce({
            status: "rejected",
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
        status.mockImplementationOnce(async () => {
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

test("an interrupted swap stays pending until the wallet actually receives the ETH", async () => {
    const { wallet, session, review } = fixture();
    const first = await session.sign(await review(), signal);
    (hasDeliveredEth as jest.Mock).mockResolvedValueOnce(false);
    expect(await session.check(signal)).toEqual(first);
    expect(session.limit().remaining).toBe(180_000n);
    status.mockResolvedValueOnce({
        ...delivered,
        output: topUp - 500n,
        gas: 7000n,
    });
    expect((await session.check(signal)).record.status).toBe("delivered");
    expect(session.limit().remaining).toBe(178_000n);
    expect(wallet.swap).toHaveBeenCalledTimes(1);
    expect(wallet.observe).not.toHaveBeenCalled();
    expect(hasDeliveredEth).toHaveBeenLastCalledWith(
        owner,
        topUp - 500n,
        signal
    );
});

test("a pre-migration Relay deposit is reconciled read-only without a new Privy swap", async () => {
    const { wallet, session, review } = fixture();
    recordDeposit(
        {
            owner,
            recipient: owner,
            destination: 1,
            units: 2_120_000n,
            output: topUp,
            fee: MAX_DRINK_FEE,
            orderId: hash("aa"),
            requestId: hash("bb"),
            expires: start + 30,
        },
        source
    );
    expect(session.unresolved().step).toBe("legacy");
    await expect(review()).rejects.toThrow("pending");
    (checkRelayReceipt as jest.Mock).mockResolvedValue({
        status: "delivered",
        destinationTx: hash("55"),
        fee: 1500n,
    });
    expect((await session.check(signal)).record.status).toBe("delivered");
    expect(wallet.swap).not.toHaveBeenCalled();
    expect(session.limit()).toBeUndefined();
});
