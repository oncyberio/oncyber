import {
    FundingIssue,
    checkout,
    isPurchaseMessage,
    type CheckoutView,
} from "./checkout";
import { setImmediate as nextTurn } from "timers/promises";
import { randomUUID } from "crypto";
import type { Funds } from "./tempo";

const shop = {
    recipient: "0x" + "1".repeat(40),
    products: { lemonade: { name: "Lemonade", cents: 2 } },
};

function visit(balance = 100) {
    let remaining = 0;
    let changed: () => void;
    let active = true;
    let view: CheckoutView;
    const read = async (): Promise<Funds> => ({ balance, remaining });
    const wallet = {
        address: "alice",
        spender: "this-visit",
        external: false,
        read: jest.fn(read),
        fund: jest.fn(async () => {
            balance += 100;
            return read();
        }),
        allow: jest.fn(async (cents) => {
            remaining = cents;
            return read();
        }),
        buyOnce: jest.fn(async () => {
            balance -= 2;
        }),
        charge: jest.fn(async () => {
            balance -= 2;
            remaining -= 2;
        }),
        dispose: jest.fn(),
    };
    const connect = jest.fn(async (_shop, _external, _signal, reset) => {
        changed = reset;
        return wallet;
    });
    const session = checkout(
        shop,
        (next) => (view = next),
        connect,
        () => active
    );
    const ask = (request = randomUUID(), product = "lemonade", cents = 2) => {
        const reply = jest.fn();
        session.request({ request, product, reply }, cents);
        return reply;
    };
    return {
        wallet,
        connect,
        session,
        ask,
        view: () => view,
        changed: () => changed(),
        hide: () => {
            active = false;
        },
    };
}

beforeEach(() => {
    jest.useFakeTimers();
});
afterEach(() => {
    jest.useRealTimers();
});

test("only a wallet choice creates a wallet, five bottles consume one allowance", async () => {
    const { session, ask, view, connect, wallet } = visit();
    const first = ask();
    expect(view().open).toBe(true);
    expect(connect).not.toHaveBeenCalled();
    expect(ask()).toHaveBeenCalledWith("busy");
    await session.connect(false);
    expect(wallet.allow).not.toHaveBeenCalled();
    session.setLimitMode(true);
    const paying = session.approve(10);
    await session.approve(10);
    await paying;
    expect(first).toHaveBeenCalledWith("paid");
    expect(view().funds).toEqual({ balance: 98, remaining: 8 });
    for (let i = 2; i <= 5; i++) {
        jest.advanceTimersByTime(800);
        const reply = ask();
        await nextTurn();
        expect(reply).toHaveBeenCalledWith("paid");
        expect(view().open).toBe(false);
        expect(view().funds.remaining).toBe(10 - 2 * i);
    }
    jest.advanceTimersByTime(800);
    const last = ask();
    expect(view().open).toBe(true);
    expect(wallet.allow).toHaveBeenCalledTimes(1);
    expect(wallet.charge).toHaveBeenCalledTimes(5);
    session.close();
    expect(last).toHaveBeenCalledWith("cancelled");
    session.dispose();
});

test.each([100, 500, 1000, 2000, 10000])(
    "a deliberately selected %i cent limit includes the first 2¢ purchase",
    async (cap) => {
        const { wallet, session, ask, view } = visit(15000);
        const reply = ask();
        await session.connect(false);
        session.setLimitMode(true);
        for (const invalid of [2, 101, 9999, 10001])
            await session.approve(invalid);
        expect(wallet.allow).not.toHaveBeenCalled();
        await session.approve(cap);
        expect(wallet.allow).toHaveBeenCalledWith(cap, expect.any(AbortSignal));
        expect(wallet.charge).toHaveBeenCalledTimes(1);
        expect(reply).toHaveBeenCalledWith("paid");
        expect(view().funds.remaining).toBe(cap - 2);
        session.dispose();
    }
);

test("funding trouble identifies the payer and blocks resubmission until a fresh balance check", async () => {
    const { wallet, session, ask, view } = visit();
    ask();
    await session.connect(false);
    wallet.fund.mockRejectedValueOnce(
        new FundingIssue(wallet.address, false, "Check balance")
    );
    await session.fund();
    await session.fund();
    session.setLimitMode(true);
    await session.approve(10);
    expect(view().funding).toEqual({ address: wallet.address, fees: false });
    expect(wallet.fund).toHaveBeenCalledTimes(1);
    wallet.spender = "new-spender";
    await session.refresh();
    expect(view().funding).toBeUndefined();
    expect(view().wallet.spender).toBe("new-spender");
    expect(wallet.allow).not.toHaveBeenCalled();
    expect(wallet.charge).not.toHaveBeenCalled();
    session.dispose();
});

test("cancel during initial funding blocks the approval and first purchase", async () => {
    const { session, wallet, ask } = visit();
    const id = randomUUID();
    const reply = ask(id);
    await session.connect(false);
    const buying = session.fund();
    session.cancel(id);
    await buying;
    expect(reply).toHaveBeenCalledWith("cancelled");
    expect(wallet.allow).not.toHaveBeenCalled();
    expect(wallet.charge).not.toHaveBeenCalled();
    session.dispose();
});

test("failed first funding never approves or charges, even on a double click", async () => {
    const { session, wallet, ask, view } = visit();
    ask();
    await session.connect(false);
    wallet.fund.mockRejectedValueOnce(new Error("offline"));
    const first = session.fund();
    await session.fund();
    await first;
    expect(wallet.fund).toHaveBeenCalledTimes(1);
    expect(wallet.allow).not.toHaveBeenCalled();
    expect(wallet.charge).not.toHaveBeenCalled();
    expect(view().error).toBeTruthy();
    session.dispose();
});

test("rejects price changes, unknown items, repeats and inactive visits", () => {
    const { session, ask, hide, connect } = visit();
    const id = randomUUID();
    expect(ask(id, "lemonade", 1)).toHaveBeenCalledWith("unavailable");
    expect(ask(id, "constructor")).toHaveBeenCalledWith("unavailable");
    const order = ask(id);
    session.close();
    expect(order).toHaveBeenCalledWith("cancelled");
    expect(ask(id)).toHaveBeenCalledWith("unavailable");
    hide();
    expect(ask()).toHaveBeenCalledWith("unavailable");
    expect(connect).not.toHaveBeenCalled();
    session.dispose();
});

test("another world, a changed wallet and a revoked allowance all need approval", async () => {
    const a = visit(),
        b = visit();
    a.ask();
    await a.session.connect(false);
    a.session.setLimitMode(true);
    await a.session.approve(10);
    b.ask();
    expect(b.view().open).toBe(true);
    expect(b.connect).not.toHaveBeenCalled();
    a.session.manage();
    await a.session.revoke();
    a.session.close();
    jest.advanceTimersByTime(1000);
    const order = a.ask();
    expect(a.view().open).toBe(true);
    expect(a.view().funds.remaining).toBe(0);
    a.changed();
    expect(order).toHaveBeenCalledWith("cancelled");
    expect(a.view().wallet).toBeUndefined();
    expect(a.wallet.charge).toHaveBeenCalledTimes(1);
    a.session.dispose();
    b.session.dispose();
});

test("a late approval cannot spend after the document or account changes", async () => {
    const { session, wallet, ask } = visit();
    const reply = ask();
    await session.connect(false);
    session.setLimitMode(true);
    const pending = session.approve(10);
    session.dispose();
    await pending;
    expect(wallet.charge).not.toHaveBeenCalled();
    expect(reply.mock.calls).toEqual([["cancelled"]]);
});

test("an unconfirmed transfer never grants a bottle or retries", async () => {
    const { session, ask, wallet, view } = visit();
    const reply = ask();
    await session.connect(false);
    wallet.charge.mockRejectedValueOnce(new Error("timeout"));
    session.setLimitMode(true);
    await session.approve(10);
    expect(reply.mock.calls).toEqual([["failed"]]);
    expect(view().stopped).toBe(true);
    session.close();
    jest.advanceTimersByTime(1000);
    expect(ask()).toHaveBeenCalledWith("unavailable");
    expect(wallet.charge).toHaveBeenCalledTimes(1);
    session.dispose();
});

test("a purchase cannot carry a signing request, payout override or wallet permission", () => {
    const item = {
        type: "oncyber:game:purchase",
        request: randomUUID(),
        product: "lemonade",
        cents: 2,
    };
    expect(isPurchaseMessage(item)).toBe(true);
    for (const field of [
        "method",
        "params",
        "to",
        "data",
        "value",
        "chainId",
        "token",
        "spender",
        "recipient",
        "limit",
        "signature",
    ]) {
        expect(isPurchaseMessage({ ...item, [field]: "ignored" })).toBe(false);
    }
    expect(isPurchaseMessage({ ...item, type: "personal_sign" })).toBe(false);
    expect(isPurchaseMessage({ ...item, cents: "2" })).toBe(false);
});

test("an oversized approval blocks the first order and refresh cannot reopen spending", async () => {
    const { session, wallet, ask, view } = visit();
    const reply = ask();
    await session.connect(true);
    await session.fund();
    const unsafe = { balance: 100, remaining: 0, unexpectedApproval: true };
    wallet.allow.mockResolvedValueOnce(unsafe);
    wallet.read.mockResolvedValue(unsafe);
    session.setLimitMode(true);
    await session.approve(10);
    await session.refresh();
    await session.resume();
    session.setLimitMode(true);
    await session.approve(25);
    expect(wallet.allow).toHaveBeenCalledTimes(1);
    expect(wallet.charge).not.toHaveBeenCalled();
    expect(view().funds.unexpectedApproval).toBe(true);
    await session.revoke();
    expect(wallet.allow).toHaveBeenLastCalledWith(0);
    session.close();
    expect(reply).toHaveBeenCalledWith("cancelled");
    session.dispose();
});

test("a late grant after cancellation is blocked until reviewed and revoked", async () => {
    const { session, ask, wallet, view } = visit();
    const id = randomUUID();
    const reply = ask(id);
    await session.connect(false);
    session.setLimitMode(true);
    const pending = session.approve(10);
    session.cancel(id);
    await pending;
    expect(wallet.charge).not.toHaveBeenCalled();
    expect(reply.mock.calls).toEqual([["cancelled"]]);
    expect(view().funds).toMatchObject({
        remaining: 0,
        unexpectedApproval: true,
    });
    await session.revoke();
    expect(view().funds.remaining).toBe(0);
    session.dispose();
});

test("switching accounts during confirmation settles the original order once", async () => {
    const { session, ask, wallet, changed, view } = visit();
    const reply = ask();
    await session.connect(false);
    let confirm: () => void;
    wallet.charge.mockReturnValueOnce(
        new Promise<void>((done) => (confirm = done))
    );
    session.setLimitMode(true);
    const pending = session.approve(10);
    await nextTurn();
    expect(wallet.charge).toHaveBeenCalledTimes(1);
    changed();
    expect(reply).not.toHaveBeenCalled();
    confirm();
    await pending;
    expect(reply.mock.calls).toEqual([["paid"]]);
    expect(view().wallet).toBeUndefined();
    session.dispose();
});

test("an idle order expires without removing the funded wallet", async () => {
    const { session, ask, wallet, view } = visit();
    ask();
    await session.connect(false);
    session.setLimitMode(true);
    await session.approve(10);
    jest.advanceTimersByTime(800);
    wallet.read.mockResolvedValueOnce({ remaining: 8, balance: 0 });
    const reply = ask();
    await nextTurn();
    jest.advanceTimersByTime(120000);
    expect(reply.mock.calls).toEqual([["cancelled"]]);
    expect(view().funds.remaining).toBe(8);
    expect(view().wallet.spender).toBe("this-visit");
    await session.revoke();
    expect(view().funds.remaining).toBe(0);
    session.dispose();
});

test.each([false, true])(
    "a stuck funding step recovers without retry or charge (fees=%s)",
    async (fees) => {
        const { session, wallet, ask, view } = visit(0);
        const reply = ask();
        await session.connect(false);
        let release: () => void;
        if (fees) session.setLimitMode(true);
        if (fees)
            wallet.fund.mockResolvedValueOnce({
                balance: 100,
                remaining: 0,
                needsFees: true,
            });
        wallet.fund.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    release = () =>
                        resolve({
                            balance: 100,
                            remaining: 0,
                            needsFees: true,
                        });
                })
        );
        const attempt = session.fund();
        await nextTurn();
        jest.advanceTimersByTime(4500);
        expect(view().progress).toMatch(/checking|waiting/i);
        jest.advanceTimersByTime(26000);
        await nextTurn();
        expect(view().progress).toBeUndefined();
        await attempt;
        expect(view().funding).toEqual({
            address: fees ? wallet.spender : wallet.address,
            fees,
        });
        expect(view().error).toMatch(/balance/i);
        await session.fund();
        release();
        await nextTurn();
        expect(wallet.fund).toHaveBeenCalledTimes(fees ? 2 : 1);
        expect(view().funds.balance).toBe(fees ? 100 : 0);
        wallet.read.mockImplementationOnce(() => new Promise(() => {}));
        const refresh = session.refresh();
        jest.advanceTimersByTime(12500);
        await nextTurn();
        expect(view().progress).toBeUndefined();
        await refresh;
        expect(view().funding).toBeDefined();
        wallet.read.mockResolvedValueOnce({ balance: 100, remaining: 0 });
        await session.refresh();
        expect(view().funding).toBeUndefined();
        expect(view().funds.balance).toBe(100);
        expect(wallet.allow).not.toHaveBeenCalled();
        expect(wallet.charge).not.toHaveBeenCalled();
        expect(reply).not.toHaveBeenCalled();
        session.dispose();
    }
);

test("stopping a funding wait never starts gas funding or overwrites a successful balance check", async () => {
    const { session, wallet, ask, view } = visit(0);
    ask();
    await session.connect(false);
    let release: () => void;
    wallet.fund.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                release = () =>
                    resolve({ balance: 100, remaining: 0, needsFees: true });
            })
    );
    const pending = session.fund();
    session.stopWaiting();
    await pending;
    expect(view().progress).toBeUndefined();
    expect(view().funding?.fees).toBe(false);
    wallet.read.mockResolvedValueOnce({ balance: 250, remaining: 0 });
    await session.refresh();
    release();
    await nextTurn();
    expect(wallet.fund).toHaveBeenCalledTimes(1);
    expect(view().funds.balance).toBe(250);
    expect(wallet.allow).not.toHaveBeenCalled();
    expect(wallet.charge).not.toHaveBeenCalled();
    session.dispose();
});

test("a one-off confirmation makes one direct payment and the next order asks again", async () => {
    const { session, wallet, ask, view } = visit(2);
    const id = randomUUID();
    const reply = ask(id);
    await session.connect(false);
    await session.approve(10);
    expect(wallet.allow).not.toHaveBeenCalled();
    await Promise.all([session.buyOnce(), session.buyOnce()]);
    expect(reply.mock.calls).toEqual([["paid"]]);
    expect(wallet.buyOnce).toHaveBeenCalledTimes(1);
    expect(wallet.buyOnce).toHaveBeenCalledWith("lemonade", id);
    expect(wallet.charge).not.toHaveBeenCalled();
    expect(wallet.allow).not.toHaveBeenCalled();
    expect(view().funds).toMatchObject({ remaining: 0, balance: 0 });
    jest.advanceTimersByTime(800);
    expect(ask(id)).toHaveBeenCalledWith("unavailable");
    const next = ask();
    expect(view().open).toBe(true);
    expect(view().settingLimit).toBe(false);
    session.close();
    expect(next.mock.calls).toEqual([["cancelled"]]);
    session.dispose();
});

test.each([false, true])(
    "closing the confirmation (limit %s) cannot pay or grant",
    async (grant) => {
        const { session, wallet, ask, view } = visit();
        const reply = ask();
        await session.connect(false);
        await session.approve(10);
        session.setLimitMode(grant);
        if (grant) await session.buyOnce();
        session.close();
        await session.buyOnce();
        await session.approve(10);
        expect(reply.mock.calls).toEqual([["cancelled"]]);
        expect(wallet.buyOnce).not.toHaveBeenCalled();
        expect(wallet.allow).not.toHaveBeenCalled();
        expect(wallet.charge).not.toHaveBeenCalled();
        jest.advanceTimersByTime(800);
        ask();
        expect(view().settingLimit).toBe(false);
        session.dispose();
    }
);

test("a failed one-off confirmation never fulfills or falls back to an approval", async () => {
    const { session, wallet, ask, view } = visit();
    const reply = ask();
    await session.connect(false);
    wallet.buyOnce.mockRejectedValueOnce(new Error("uncertain"));
    await session.buyOnce();
    expect(view().stopped).toBe(true);
    expect(reply.mock.calls).toEqual([["failed"]]);
    expect(wallet.allow).not.toHaveBeenCalled();
    expect(wallet.charge).not.toHaveBeenCalled();
    session.dispose();
});

test("a changed cap between approval and transfer blocks fulfillment", async () => {
    const { session, wallet, ask, view } = visit();
    const reply = ask();
    await session.connect(false);
    session.setLimitMode(true);
    wallet.allow.mockResolvedValueOnce({ balance: 100, remaining: 25 });
    await session.approve(10);
    expect(view().funds).toMatchObject({
        unexpectedApproval: true,
        remaining: 0,
    });
    expect(wallet.charge).not.toHaveBeenCalled();
    session.close();
    expect(reply.mock.calls).toEqual([["cancelled"]]);
    session.dispose();
});

test("a submitted top-up only refreshes the observed balance and waits for a separate confirmation", async () => {
    const { session, ask, wallet, view } = visit(0);
    const addFunds = jest.fn(async () => {});
    Object.assign(wallet, { privy: true, addFunds });
    const reply = ask();
    await session.connect(false);
    expect(view().onramp).toBe(true);
    await session.addFunds();
    await session.buyOnce();
    expect(view().funds.balance).toBe(0);
    expect(wallet.buyOnce).not.toHaveBeenCalled();
    wallet.read.mockResolvedValueOnce({ balance: 100, remaining: 0 });
    await session.refresh();
    expect(view().funds.balance).toBe(100);
    expect(addFunds).toHaveBeenCalledTimes(1);
    expect(wallet.allow).not.toHaveBeenCalled();
    expect(wallet.charge).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
    await session.buyOnce();
    expect(wallet.buyOnce).toHaveBeenCalledTimes(1);
    expect(reply.mock.calls).toEqual([["paid"]]);
    session.dispose();
});

test("a closed game cannot fulfill a late one-off payment in the next session", async () => {
    const { wallet, session, ask } = visit();
    const reply = ask();
    await session.connect(false);
    let settle: () => void;
    wallet.buyOnce.mockReturnValueOnce(
        new Promise<void>((done) => {
            settle = done;
        })
    );
    const pending = session.buyOnce();
    expect(wallet.buyOnce).toHaveBeenCalledTimes(1);
    session.dispose();
    settle();
    await pending;
    expect(reply.mock.calls).toEqual([["cancelled"]]);
    expect(wallet.allow).not.toHaveBeenCalled();
});
