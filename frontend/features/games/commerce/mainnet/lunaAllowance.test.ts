/** @jest-environment node */
import { lunaStorage } from "./lunaAllowance";
import { mainnetVisit, type State } from "./visit";
import { UNTIL_REMOVED } from "./visitFunds";
import type { EmbeddedTempo } from "./embedded";
import { ORIGIN, type TempoProvider } from "./terms";

const account = "player";
const owner = "0x" + "12".repeat(20);
const cap = 7_000_000n;
const saved = { remaining: 6_979_978n, credit: 137n, paused: false };
const local = new Map<string, string>();
const server = new Map<string, string>();
const activation = { isActive: true };
const post = jest.fn();
const keys = [
    "window",
    "crypto",
    "navigator",
    "location",
    "localStorage",
    "fetch",
];
const original = keys.map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key)
);
const dispose: Array<() => void> = [];

beforeEach(() => {
    local.clear();
    server.clear();
    let queued = 0;
    let tail = Promise.resolve();
    const locks = {
        request: (_key, options, fn) => {
            if (options.ifAvailable && queued) return fn(null);
            queued++;
            const task = tail
                .then(() => (fn || options)({}))
                .finally(() => queued--);
            tail = task.catch(() => {});
            return task;
        },
    };
    post.mockReset().mockImplementation(async (url, init) => {
        expect(url).toBe("/api/commerce/luna-allowance");
        const body = JSON.parse(init.body);
        expect(Object.keys(body).sort()).toEqual([
            "account",
            "device",
            "next",
            "previous",
        ]);
        const key = body.account + ":" + body.device;
        if ((server.get(key) ?? null) !== body.previous) return { status: 409 };
        if (body.next) server.set(key, body.next);
        else server.delete(key);
        return { status: 204 };
    });
    for (const [key, value] of Object.entries({
        window: { isSecureContext: true },
        crypto: require("node:crypto").webcrypto,
        navigator: { locks, userActivation: activation },
        location: { origin: ORIGIN },
        localStorage: {
            getItem: (k: string) => local.get(k) ?? null,
            setItem: (k: string, v: string) => local.set(k, v),
            removeItem: (k: string) => local.delete(k),
        },
        fetch: post,
    }))
        Object.defineProperty(globalThis, key, { value, configurable: true });
});

afterEach(() => {
    dispose.splice(0).forEach((close) => close());
    keys.forEach((k, i) =>
        original[i]
            ? Object.defineProperty(globalThis, k, original[i])
            : Reflect.deleteProperty(globalThis, k)
    );
    jest.restoreAllMocks();
});

/** The server can't be reached until the returned function is called. */
function offline() {
    const online = post.getMockImplementation();
    post.mockImplementation(async () => ({ status: 503 }));
    return () => post.mockImplementation(online);
}

async function seed() {
    const store = lunaStorage(account);
    const initial = store.fresh(owner, cap);
    await initial.replace("hold");
    await initial.replace(saved);
    return store;
}

function open(address = owner, birdwatch = true) {
    // The wallet sets the limit aside before it signs.
    const signed = jest.fn();
    const once = jest.fn(async (...args: Parameters<EmbeddedTempo["once"]>) => {
        await args[4]?.();
        signed();
        return { address, transaction: "0x" + "ab".repeat(32) };
    });
    const fundFromWallet = jest.fn(async () => "0x" + "bb".repeat(32));
    const connect = jest.fn(
        async (
            _signal: AbortSignal,
            _lost: () => void,
            _expected?: string
        ) => ({
            address,
            fundFromWallet,
            once,
            sendCashout: jest.fn(),
            dispose: jest.fn(),
        })
    );
    const api = {
        once: jest.fn(),
        spend: jest.fn(),
        forget: jest.fn(),
        verify: jest.fn(
            async (...args: Parameters<TempoProvider["verify"]>) => {
                args[3]?.(22n);
                return true;
            }
        ),
        balance: jest.fn(async () => cap),
    };
    let state: State = { open: false };
    const visit = mainnetVisit(
        async () => api as unknown as TempoProvider,
        () => true,
        (s) => (state = s),
        {
            gameVisit: true,
            birdwatch,
            account,
            connectEmbedded: connect,
            luna: lunaStorage(account),
        }
    );
    dispose.push(visit.dispose);
    const order = (finish = jest.fn()) => {
        visit.suggest({
            action: "buy",
            product: "lemonade",
            request: "one",
            finish,
        });
        return finish;
    };
    return {
        visit,
        connect,
        fundFromWallet,
        once,
        signed,
        order,
        view: () => state,
        balance: api.balance,
    };
}

test("a verified purchase saves only the remainder and refresh restores it even months later", async () => {
    const first = open();
    await first.visit.resume();
    expect(first.connect).not.toHaveBeenCalled();
    const result = first.order();
    await new Promise((resolve) => setImmediate(resolve));
    await first.visit.chooseEmbedded();
    await first.visit.checkAllowance(cap);
    await first.visit.confirm(true, cap);
    expect(result).toHaveBeenCalledWith({ ok: true });
    expect(first.view().grant).toMatchObject({
        remaining: saved.remaining,
        cap,
        expires: UNTIL_REMOVED,
    });
    first.visit.leavePage();
    first.visit.dispose();
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 365 * 86400000);
    const second = open();
    await second.visit.resume();
    expect(second.connect).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        owner
    );
    expect(second.view().grant).toMatchObject({
        remaining: saved.remaining,
        cap,
    });
    expect(second.once).not.toHaveBeenCalled();
    const birds = second.visit.openBirdReview(true);
    expect(birds.inline()).toBe(true);
    expect(birds.funds.current().remaining()).toBe(saved.remaining);
    birds.release();
    const done = await new Promise((resolve) => second.order(jest.fn(resolve)));
    expect(done).toEqual({ ok: true });
    expect(second.view().open).toBe(false);
    expect(second.once).toHaveBeenCalledTimes(1);
    expect((await lunaStorage(account).restore()).remaining).toBe(6_959_956n);
});

test("a passive bird invitation cannot cancel restore and the first drink waits for it", async () => {
    await seed();
    const { visit, order, view, once } = open();
    const pending = visit.resume();
    expect(visit.openBirdReview(true)).toBeUndefined();
    const result = await new Promise((resolve) => order(jest.fn(resolve)));
    await pending;
    expect(result).toEqual({ ok: true });
    expect(view().purchase.automatic).toBe(true);
    expect(once).toHaveBeenCalledTimes(1);
});

test("a payment can't go out before its limit has been set aside", async () => {
    await seed();
    const { visit, order, once } = open();
    await visit.resume();
    const tried: unknown[] = [];
    once.mockImplementationOnce(
        async (_memo, _signal, submitted, _allow, hold) => {
            const payment = {
                address: owner,
                transaction: "0x" + "ab".repeat(32),
            };
            for (const ready of [undefined, hold]) {
                await ready?.();
                try {
                    submitted(payment);
                    tried.push("sent");
                } catch (error) {
                    tried.push(error.message);
                }
            }
            return payment;
        }
    );
    const result = await new Promise((resolve) => order(jest.fn(resolve)));
    expect(tried).toEqual(["inactive", "sent"]);
    expect(result).toEqual({ ok: true });
});

test("cancelling an order during restore never pays it", async () => {
    await seed();
    const { visit, order, once } = open();
    const pending = visit.resume();
    const finish = order();
    visit.cancel("one");
    await pending;
    expect(finish).toHaveBeenCalledWith({ ok: false, reason: "cancelled" });
    expect(once).not.toHaveBeenCalled();
});

test("a different account, wallet, or unrelated game cannot restore the limit", async () => {
    await seed();
    expect(await lunaStorage("other").restore()).toBeUndefined();
    for (const ctx of [open("0x" + "34".repeat(20)), open(owner, false)]) {
        await ctx.visit.resume();
        expect(ctx.view().grant).toBeUndefined();
        expect(ctx.once).not.toHaveBeenCalled();
    }
});

test("the next revision rejects both a modified amount and an older valid copy", async () => {
    const store = await seed();
    const [key, prior] = [...local][0];
    const grant = await store.restore();
    await grant.checkpoint.replace("hold");
    await grant.checkpoint.replace({ ...saved, remaining: 5000000n });
    for (const raw of [
        prior,
        JSON.stringify({ ...JSON.parse(prior), remaining: cap.toString() }),
    ]) {
        local.set(key, raw);
        expect(await store.restore()).toBeUndefined();
    }
});

test("a held amount is never recoverable and a second tab cannot start a second grant", async () => {
    const store = await seed();
    const grant = await store.restore();
    const second = await store.restore();
    const [key, prior] = [...local][0];
    await grant.checkpoint.replace("hold");
    await expect(second.checkpoint.replace("hold")).rejects.toThrow();
    expect(await store.restore()).toBeUndefined();
    await expect(store.fresh(owner, cap).replace("hold")).rejects.toThrow();
    grant.checkpoint.detach();
    local.set(key, prior);
    expect(await store.restore()).toBeUndefined();
});

test("pausing survives refresh and removal is immediate", async () => {
    const store = await seed();
    const grant = await store.restore();
    await grant.checkpoint.replace({ ...saved, paused: true });
    const { visit, view } = open();
    await visit.resume();
    expect(view().paused).toBe(true);
    expect(visit.openBirdReview(true)).toBeUndefined();
    await visit.manage();
    await visit.revoke();
    expect(await store.restore()).toBeUndefined();
    expect(view().grant).toBeUndefined();
});

test("the first checkout reads the owner restored while it was opening", async () => {
    const store = await seed();
    const grant = await store.restore();
    await grant.checkpoint.replace({ ...saved, paused: true });
    const { order, view, once, balance } = open();
    const read = new Promise<void>((resolve) =>
        balance.mockImplementationOnce(async () => {
            resolve();
            return cap;
        })
    );
    activation.isActive = false;
    try {
        order();
        await read;
        await new Promise((resolve) => setImmediate(resolve));
        expect(balance).toHaveBeenCalledWith(owner);
        expect(view()).toMatchObject({
            owner,
            open: true,
            balance: cap,
            paused: true,
        });
        expect(view().balanceStatus).toBeUndefined();
        expect(once).not.toHaveBeenCalled();
    } finally {
        activation.isActive = true;
    }
});

test("a failed pause cannot resume the old enabled state", async () => {
    const store = await seed();
    const grant = await store.restore();
    const reconnect = offline();
    const pause = grant.checkpoint.replace({ ...saved, paused: true });
    expect(JSON.parse([...local.values()][0]).paused).toBe(true);
    await expect(pause).rejects.toThrow();
    reconnect();
    expect(await store.restore()).toBeUndefined();
});

test.each(["pause", "remove"])(
    "a delayed Resume cannot undo a later %s",
    async (action) => {
        const store = await seed();
        const grant = await store.restore();
        await grant.checkpoint.replace({ ...saved, paused: true });
        let complete: () => void;
        const started = new Promise<void>((resolve) => {
            post.mockImplementationOnce(
                () =>
                    new Promise((done) => {
                        complete = () => done({ status: 204 });
                        resolve();
                    })
            );
        });
        const resume = grant.checkpoint.replace(saved);
        await started;
        const later = grant.checkpoint.replace(
            action === "pause" ? { ...saved, paused: true } : "remove"
        );
        complete();
        const [first] = await Promise.allSettled([resume, later]);
        expect(first.status).toBe("rejected");
        const next = await store.restore();
        expect(!next || next.paused).toBe(true);
    }
);

test("check again recovers after a pause failed offline without reinstating the allowance", async () => {
    await seed();
    const { visit, view, once } = open();
    await visit.resume();
    await visit.manage();
    const reconnect = offline();
    visit.pause(true);
    for (let tries = 0; !view().restoreProblem && tries < 30; tries++)
        await new Promise((resolve) => setTimeout(resolve, 2));
    expect(view().restoreProblem).toBe(true);
    reconnect();
    await visit.init();
    expect(view().restoreProblem).toBe(false);
    expect(view().grant).toBeUndefined();
    expect(once).not.toHaveBeenCalled();
});

test("explicit bird review reconnects to an existing saved wallet during a cold reload", async () => {
    await seed();
    const { visit, once, connect } = open();
    const pending = visit.resume();
    const birds = visit.openBirdReview();
    await birds.restore(new AbortController().signal);
    await pending;
    expect(connect).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        owner
    );
    expect(birds.funds.current().remaining()).toBe(saved.remaining);
    expect(once).not.toHaveBeenCalled();
    birds.release();
});

test("pausing and resuming from Birds survives reload and preserves both remaining funds and prepaid ETH", async () => {
    const store = await seed();
    const first = open();
    const birds = first.visit.openBirdReview();
    await birds.restore(new AbortController().signal);
    await birds.pause(true);
    expect(first.view().paused).toBe(true);
    expect(birds.funds.current().credit()).toBe(saved.credit);
    birds.release();
    first.visit.dispose();
    expect(await store.restore()).toMatchObject({ ...saved, paused: true });
    const second = open();
    await second.visit.resume();
    expect(second.visit.openBirdReview(true)).toBeUndefined();
    const next = second.visit.openBirdReview();
    expect(next.paused()).toBe(true);
    await next.pause(false);
    expect(next.inline()).toBe(true);
    expect(await store.restore()).toMatchObject(saved);
    expect(second.once).not.toHaveBeenCalled();
    next.release();
});

test("a settled last drink does not restore a spent allowance", async () => {
    const store = await seed();
    const prior = await store.restore();
    await prior.checkpoint.replace({ ...saved, remaining: 30000n, credit: 0n });
    const { visit, view, order } = open();
    await visit.resume();
    const result = await new Promise((resolve) => order(jest.fn(resolve)));
    expect(result).toEqual({ ok: true });
    expect(view().grant).toBeUndefined();
    expect(await store.restore()).toBeUndefined();
});

test("losing a simultaneous drink request cannot erase the other tab's receipt", async () => {
    const store = await seed();
    const first = open(),
        second = open();
    await first.visit.resume();
    await second.visit.resume();
    const result = await new Promise((resolve) => {
        first.order(jest.fn(resolve));
        second.order();
    });
    expect(result).toEqual({ ok: true });
    expect(first.signed).toHaveBeenCalledTimes(1);
    expect(second.signed).not.toHaveBeenCalled();
    expect((await store.restore()).remaining).toBe(6_959_956n);
});

test("a changed wallet can discard the old limit without inheriting or spending it", async () => {
    const store = await seed();
    const { visit, view, once } = open("0x" + "34".repeat(20));
    await visit.resume();
    await visit.manage();
    expect(view().canDiscardLimit).toBe(true);
    expect(view().grant).toBeUndefined();
    await visit.revoke();
    expect(view().restoreProblem).toBe(false);
    expect(await store.restore()).toBeUndefined();
    expect(once).not.toHaveBeenCalled();
});

test("a direct deposit needs a reviewed source and does not spend or refill an existing limit", async () => {
    const store = await seed();
    const { visit, view, fundFromWallet, once } = open();
    const source = "0x" + "ab".repeat(20);
    const deposit = { amount: "5.13", source, owner };
    await visit.resume();
    await visit.manage();
    await visit.addEmbeddedFunds(deposit);
    expect(fundFromWallet).not.toHaveBeenCalled();
    await visit.connect();
    expect(view().walletFunding).toBe(true);
    for (const change of [
        { amount: "0" },
        { amount: "15.01" },
        { amount: "5.555" },
        { source: owner },
        { owner: source },
    ]) {
        await visit.addEmbeddedFunds({ ...deposit, ...change });
    }
    expect(fundFromWallet).not.toHaveBeenCalled();
    await visit.addEmbeddedFunds(deposit);
    await visit.addEmbeddedFunds(deposit);
    expect(fundFromWallet).toHaveBeenCalledTimes(1);
    expect(fundFromWallet).toHaveBeenCalledWith(
        expect.any(AbortSignal),
        "5.13",
        source
    );
    expect(view().fundingHash).toBe("0x" + "bb".repeat(32));
    expect(view().grant.remaining).toBe(saved.remaining);
    expect((await store.restore()).remaining).toBe(saved.remaining);
    expect(once).not.toHaveBeenCalled();
    visit.back();
    expect(view().fundingHash).toBeUndefined();
});

test("an unrelated game does not enable direct wallet transfers", async () => {
    const { visit, view, fundFromWallet } = open(owner, false);
    await visit.manage();
    await visit.connect();
    expect(view().walletFunding).toBeFalsy();
    await visit.addEmbeddedFunds({
        owner,
        source: "0x" + "ab".repeat(20),
        amount: "1",
    });
    expect(fundFromWallet).not.toHaveBeenCalled();
});

describe("a drink is handed over on its receipt, not on what is saved after it", () => {
    type Reply = { status: number };
    const later = { ...saved, remaining: 6_959_956n };

    /** Holds back the server's next reply. It has done its work by then. */
    function slowReply() {
        const online = post.getMockImplementation();
        let answer: () => void;
        const asked = new Promise<void>((resolve) => {
            post.mockImplementationOnce(async (url, init) => {
                const reply: Reply = await online(url, init);
                resolve();
                await new Promise<void>((go) => (answer = go));
                return reply;
            });
        });
        return { asked, answer: () => answer() };
    }
    const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
    /** For what has to happen: a busy machine can take longer than that. */
    async function until(done: () => boolean) {
        for (let i = 0; !done() && i < 400; i++) await settled();
    }

    async function buying<T>(after: () => T) {
        const store = await seed();
        const page = open();
        await page.visit.resume();
        const hold = slowReply();
        const bought = new Promise((resolve) => page.order(jest.fn(resolve)));
        await hold.asked;
        const save = after();
        hold.answer();
        return { ...page, store, bought, save };
    }

    test("the next page finds what is left, even when this one closed before the reply", async () => {
        const { visit, view, store, bought, save } = await buying(slowReply);
        expect(await bought).toEqual({ ok: true });
        expect(view().grant.remaining).toBe(later.remaining);
        await save.asked;
        expect(store.exists()).toBe(true);
        visit.leavePage();
        visit.dispose();
        save.answer();
        expect(await store.restore()).toMatchObject(later);
    });

    test("the next drink waits for it before the wallet signs", async () => {
        const { view, once, order, bought, save } = await buying(slowReply);
        await bought;
        await save.asked;
        const clock = jest
            .spyOn(performance, "now")
            .mockReturnValue(performance.now() + 60_000);
        const second = new Promise((resolve) => order(jest.fn(resolve)));
        await settled();
        expect(once).toHaveBeenCalledTimes(2);
        expect(view().purchase).toBeUndefined();
        const holds = post.mock.calls.length;
        save.answer();
        expect(await second).toEqual({ ok: true });
        expect(post.mock.calls.length).toBeGreaterThan(holds);
        clock.mockRestore();
    });

    test("a pause right after it keeps what is left, paused", async () => {
        const { visit, view, store, bought, save } = await buying(slowReply);
        await bought;
        await save.asked;
        await visit.manage();
        visit.pause(true);
        expect(view().paused).toBe(true);
        save.answer();
        await settled();
        expect(view().paused).toBe(true);
        expect(view().grant.remaining).toBe(later.remaining);
        expect(view().restoreProblem).toBeFalsy();
        expect(await store.restore()).toMatchObject({ ...later, paused: true });
    });

    test("removing it right after leaves nothing behind", async () => {
        const { visit, view, store, bought, save } = await buying(slowReply);
        await bought;
        await save.asked;
        await visit.manage();
        visit.revoke();
        expect(view().grant).toBeUndefined();
        expect(store.exists()).toBe(false);
        save.answer();
        await settled();
        expect(await store.restore()).toBeUndefined();
        expect(server.size).toBe(0);
    });

    test("a save that fails stops auto-pay, never the drink", async () => {
        const { view, store, bought, save } = await buying(offline);
        expect(await bought).toEqual({ ok: true });
        await settled();
        save();
        await until(() => !view().grant);
        expect(view().grant).toBeUndefined();
        expect(view().restoreProblem).toBe(true);
        expect(await store.restore()).toBeUndefined();
    });
});

test("asking about a saved limit changes nothing, and never holds up a purchase", async () => {
    const store = await seed();
    const { checkpoint } = await store.restore();
    const before = [[...local], [...server]];
    await checkpoint.prepare();
    expect([[...local], [...server]]).toEqual(before);
    const online = post.getMockImplementation();
    let answer: () => void;
    post.mockImplementationOnce(async (url, init) => {
        await new Promise<void>((go) => (answer = go));
        return online(url, init);
    });
    const asking = checkpoint.prepare();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await checkpoint.replace("hold");
    answer();
    await asking;
    await checkpoint.replace(saved);
    expect(await store.restore()).toMatchObject(saved);
});

/** The server does its part, and nobody hears back. */
function lose(times: number, error = Error("network")) {
    const online = post.getMockImplementation();
    for (let i = 0; i < times; i++)
        post.mockImplementationOnce(async (url, init) => {
            await online(url, init);
            throw error;
        });
}
const timeout = () => Object.assign(Error("timeout"), { name: "TimeoutError" });

describe("a hold that nobody answers", () => {
    const next = { ...saved, remaining: 6_000_000n };
    async function restored() {
        const store = await seed();
        const { checkpoint } = await store.restore();
        post.mockClear();
        return { store, checkpoint };
    }
    const asked = () =>
        post.mock.calls.map(([, init]) => {
            const { previous, next } = JSON.parse(init.body);
            return [previous, next];
        });

    test("is asked about once more, and held once", async () => {
        const { store, checkpoint } = await restored();
        lose(1);
        await checkpoint.replace("hold");
        const [[before, hold], ...more] = asked();
        expect(hold).not.toBe(before);
        expect(more).toEqual([[hold, hold]]);
        expect(store.exists()).toBe(false);
        await checkpoint.replace(next);
        expect(await store.restore()).toMatchObject(next);
    });

    test("is sent again when it never arrived", async () => {
        const { checkpoint } = await restored();
        post.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        await checkpoint.replace("hold");
        const [[before, hold], ...more] = asked();
        expect(more).toEqual([
            [hold, hold],
            [before, hold],
        ]);
        checkpoint.detach();
    });

    test("isn't asked for twice of a server that is slow", async () => {
        const { checkpoint } = await restored();
        post.mockRejectedValueOnce(timeout());
        await expect(checkpoint.replace("hold")).rejects.toThrow("timeout");
        expect(post).toHaveBeenCalledTimes(1);
    });

    // Whether the server has it or not, nothing was signed for it.
    describe.each([
        ["that arrived", () => lose(1, timeout())],
        [
            "that never arrived",
            () => void post.mockRejectedValueOnce(timeout()),
        ],
    ])("%s", (_name, lost) => {
        async function unanswered() {
            const context = await restored();
            lost();
            await expect(context.checkpoint.replace("hold")).rejects.toThrow();
            return context;
        }

        test("leaves the limit as it was", async () => {
            const { store, checkpoint } = await unanswered();
            await checkpoint.replace(saved);
            expect(await store.restore()).toMatchObject(saved);
        });

        test("can be followed by another, even when nothing got through in between", async () => {
            const { store, checkpoint } = await unanswered();
            const reconnect = offline();
            await expect(checkpoint.replace(saved)).rejects.toThrow("storage");
            reconnect();
            await checkpoint.replace("hold");
            await checkpoint.replace(next);
            expect(await store.restore()).toMatchObject(next);
        });

        test("leaves nothing behind when the limit is removed", async () => {
            const { store, checkpoint } = await unanswered();
            await checkpoint.replace("remove");
            expect(server.size).toBe(0);
            expect(store.exists()).toBe(false);
        });
    });

    test("can be the very first one of a limit", async () => {
        const store = lunaStorage(account);
        const checkpoint = store.fresh(owner, cap);
        post.mockRejectedValueOnce(timeout());
        await expect(checkpoint.replace("hold")).rejects.toThrow();
        const reconnect = offline();
        await expect(checkpoint.replace(saved)).rejects.toThrow();
        reconnect();
        await checkpoint.replace("hold");
        await checkpoint.replace(next);
        expect(await store.restore()).toMatchObject(next);
    });

    test("costs a drink, not the limit, and the next press pays", async () => {
        const store = await seed();
        const { visit, view, signed, order } = open();
        await visit.resume();
        const reconnect = offline();
        const finish = order();
        for (let tries = 0; !view().open && tries < 50; tries++)
            await new Promise((resolve) => setTimeout(resolve, 2));
        expect(view()).toMatchObject({
            open: true,
            checking: false,
            message: "Couldn’t complete this payment. Nothing was spent.",
        });
        expect(view().restoreProblem).toBeFalsy();
        expect(view().grant.remaining).toBe(saved.remaining);
        expect(signed).not.toHaveBeenCalled();
        reconnect();
        await visit.confirm(false);
        expect(finish.mock.calls).toEqual([[{ ok: true }]]);
        expect(signed).toHaveBeenCalledTimes(1);
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect((await store.restore()).remaining).toBe(6_959_956n);
    });

    test("is waited for by the next press for as long as that one is good, and keeps the limit", async () => {
        await seed();
        const { visit, view, signed, order } = open();
        await visit.resume();
        // The first press is called off before the server has answered.
        const online = post.getMockImplementation();
        let answer: () => void;
        const asked = new Promise<void>((resolve) =>
            post.mockImplementationOnce(async (url, init) => {
                resolve();
                await new Promise<void>((go) => (answer = go));
                return online(url, init);
            })
        );
        order();
        await asked;
        visit.cancel("one");
        const { grant } = view();
        expect(grant.remaining).toBe(saved.remaining);
        // The second gives up on it after its own five seconds.
        const clock = jest
            .spyOn(performance, "now")
            .mockReturnValue(performance.now() + 60_000);
        const timers = jest.spyOn(globalThis, "setTimeout");
        order();
        const [giveUp] = timers.mock.calls.find(
            ([, ms]) => Math.round(ms) === 5000
        );
        timers.mockRestore();
        (giveUp as () => void)();
        for (let tries = 0; !view().open && tries < 50; tries++)
            await new Promise((resolve) => setTimeout(resolve, 2));
        expect(view()).toMatchObject({
            open: true,
            message: "Couldn’t complete this payment. Nothing was spent.",
        });
        expect(view().grant.remaining).toBe(saved.remaining);
        expect(signed).not.toHaveBeenCalled();
        answer();
        await visit.confirm(false);
        expect(signed).toHaveBeenCalledTimes(1);
        expect(view().grant.remaining).toBe(6_959_956n);
        clock.mockRestore();
    });

    test("is no reason to set the limit again after a reload", async () => {
        const store = await seed();
        const first = open();
        await first.visit.resume();
        const reconnect = offline();
        first.order();
        for (let tries = 0; !first.view().open && tries < 50; tries++)
            await new Promise((resolve) => setTimeout(resolve, 2));
        first.visit.leavePage();
        first.visit.dispose();
        reconnect();
        await new Promise((resolve) => setTimeout(resolve, 5));
        const second = open();
        await second.visit.resume();
        expect(second.view().grant).toMatchObject({
            remaining: saved.remaining,
            cap,
        });
        expect(store.exists()).toBe(true);
    });
});

describe("a reply that gets lost", () => {
    const next = { ...saved, remaining: 6_000_000n };
    async function held() {
        const store = await seed();
        const { checkpoint } = await store.restore();
        await checkpoint.replace("hold");
        post.mockClear();
        return { store, checkpoint };
    }

    test("is asked about once more, and the balance is not saved twice", async () => {
        const { store, checkpoint } = await held();
        lose(1);
        await checkpoint.replace(next);
        const [first, second, ...more] = post.mock.calls.map(([, init]) =>
            JSON.parse(init.body)
        );
        expect(more).toEqual([]);
        expect(second).toEqual({ ...first, previous: first.next });
        expect(await store.restore()).toMatchObject(next);
    });

    test("leaves a copy the next visit can still confirm", async () => {
        const { store, checkpoint } = await held();
        lose(2);
        await expect(checkpoint.replace(next)).rejects.toThrow("network");
        checkpoint.detach();
        expect(await store.restore()).toMatchObject(next);
    });

    test("leaves a copy that is worth nothing when the server never had it", async () => {
        const { store, checkpoint } = await held();
        const reconnect = offline();
        await expect(checkpoint.replace(next)).rejects.toThrow("storage");
        checkpoint.detach();
        expect(store.exists()).toBe(true);
        reconnect();
        expect(await store.restore()).toBeUndefined();
        expect(store.exists()).toBe(false);
    });
});
