/** @jest-environment node */
import { commerceTokens } from "@styles/tokens/commerce";
import { lastDevice } from "../../../../../games/runtime/src/pad";
import { rumble } from "../../../../../games/runtime/src/rumble";
import { mainnetVisit, type State } from "./visit";
import type { EmbeddedTempo } from "./embedded";
import * as consent from "./consent";
import {
    CAP,
    MAX_CAP,
    MIN_CAP,
    CAP_STEP,
    CHAIN,
    PHOTO_PRICE,
    PRICE,
    OUSD,
    RECIPIENT,
    LIFETIME,
    MAX_DRINK_FEE,
    type Grant,
    type Payment,
    type Sent,
    type TempoProvider,
    exactGrant,
    matchesPayment,
} from "./terms";

jest.mock("../../../../../games/runtime/src/pad", () => ({
    lastDevice: jest.fn(() => "keyboard"),
}));
jest.mock("../../../../../games/runtime/src/rumble", () => ({
    rumble: jest.fn(),
}));

const owner = "0x" + "12".repeat(20);
const transaction = "0x" + "34".repeat(32);
const payment: Payment = { address: owner, transaction };
const activation = { isActive: true };
const stalled = () => new Promise<never>(() => {});
const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
};
const clock = () => Math.floor(Date.now() / 1000);
const next = () => jest.advanceTimersByTime(6000);
const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const priorCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
let dispose: () => void;
beforeEach(() => {
    jest.useFakeTimers();
    activation.isActive = true;
    Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { userActivation: activation },
    });
    Object.defineProperty(globalThis, "crypto", {
        configurable: true,
        value: require("node:crypto").webcrypto,
    });
});
afterEach(() => {
    dispose?.();
    jest.useRealTimers();
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (priorCrypto) Object.defineProperty(globalThis, "crypto", priorCrypto);
    else Reflect.deleteProperty(globalThis, "crypto");
});

function checkout(options: Parameters<typeof mainnetVisit>[3] = {}) {
    let state: State = { open: false };
    const api = {
        once: jest.fn(async () => payment),
        spend: jest.fn(async () => payment),
        balance: jest.fn(async () => CAP),
        connect: jest.fn(async () => owner),
        fund: jest.fn(async () => {}),
        verify: jest.fn(
            async (..._args: Parameters<TempoProvider["verify"]>) => true
        ),
        authorize: jest.fn(
            async (): Promise<Grant> => ({
                address: owner,
                expires: clock() + LIFETIME,
                remaining: CAP,
            })
        ),
        remaining: jest.fn(async () => CAP - PRICE - BigInt(400)),
        revoke: jest.fn(async () => {}),
        forget: jest.fn(),
    };
    const load = jest.fn(async () => api),
        active = jest.fn(() => true);
    const visit = mainnetVisit(
        load,
        active,
        (s) => {
            state = s;
        },
        options
    );
    dispose = visit.dispose;
    let id = 0;
    function ask(product = "lemonade") {
        const finish = jest.fn();
        visit.suggest({
            request: String(++id),
            product,
            action: "buy",
            finish,
        });
        return finish;
    }
    return { api, ask, active, visit, load, view: () => state };
}

test("only a foreground lemonade order loads Tempo, then waits for host confirmation", async () => {
    const { ask, api, visit, active, load, view } = checkout();
    expect(ask("other")).toHaveBeenCalledWith({
        ok: false,
        reason: "unavailable",
    });
    active.mockReturnValueOnce(false);
    expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "unavailable" });
    expect(load).not.toHaveBeenCalled();
    const finish = ask();
    await flush();
    expect(view().open).toBe(true);
    expect(api.once).not.toHaveBeenCalled();
    expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "busy" });
    const paying = visit.confirm(false);
    visit.confirm(false);
    await paying;
    expect(api.once).toHaveBeenCalledTimes(1);
    const id = api.once.mock.calls[0] as unknown[];
    expect(id[0]).toMatch(/^0x[a-f0-9]{64}$/);
    expect(api.verify).toHaveBeenCalledWith(payment, id[0], expect.anything());
    expect(finish).toHaveBeenCalledWith({ ok: true });
    expect(view().purchase).toEqual({ automatic: false });
    expect(view().notice).toBeUndefined();
    expect(api.authorize).not.toHaveBeenCalled();
    expect(api.connect).not.toHaveBeenCalled();
    next();
    expect(view().purchase).toBeUndefined();
    ask();
    await flush();
    expect(view().open).toBe(true);
    expect(api.once).toHaveBeenCalledTimes(1);
});

test("a receipt that stays away blocks a second payment, and only the read is repeated", async () => {
    const { ask, api, visit, view } = checkout();
    api.verify.mockResolvedValue(false);
    const finish = ask();
    await flush();
    const paying = visit.confirm(false);
    await flush();
    for (let looks = 1; looks <= 4; looks++) {
        expect(api.verify).toHaveBeenCalledTimes(looks);
        expect(view()).toMatchObject({
            busy: "Verifying payment…",
            checking: false,
        });
        jest.advanceTimersByTime(2500);
        await flush();
    }
    jest.advanceTimersByTime(100_000);
    await paying;
    expect(view()).toMatchObject({
        open: true,
        checking: true,
        awaiting: true,
        busy: undefined,
        message: undefined,
    });
    await visit.confirm(false);
    expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "busy" });
    expect(finish).not.toHaveBeenCalled();
    visit.dismissUnconfirmed();
    expect(finish).toHaveBeenCalledWith({ ok: false, reason: "failed" });
    expect(view()).toMatchObject({ awaiting: false, needsReview: false });
    expect(api.once).toHaveBeenCalledTimes(1);
    const looked = api.verify.mock.calls.length;
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(api.verify).toHaveBeenCalledTimes(looked);
});

test("a drink is still handed over when its receipt comes after the sheet has said so", async () => {
    const { ask, api, visit, view } = checkout();
    api.verify.mockResolvedValue(false);
    const finish = ask();
    await flush();
    const paying = visit.confirm(false);
    await flush();
    jest.advanceTimersByTime(100_000);
    await paying;
    expect(view().awaiting).toBe(true);
    // Asking right away doesn't pay again either.
    const again = visit.checkAgain();
    expect(view().busy).toBe("Verifying payment…");
    await flush();
    visit.stop();
    await again;
    expect(view()).toMatchObject({ awaiting: true, busy: undefined });
    expect(finish).not.toHaveBeenCalled();
    await flush();
    api.verify.mockResolvedValue(true);
    jest.advanceTimersByTime(2500);
    await flush();
    expect(finish.mock.calls).toEqual([[{ ok: true }]]);
    expect(view()).toMatchObject({
        open: false,
        awaiting: false,
        needsReview: false,
        purchase: { automatic: false },
    });
    expect(api.once).toHaveBeenCalledTimes(1);
    ask();
    expect(view().checking).toBe(false);
});

async function embeddedVisit(
    account = "player",
    gameVisit = true,
    birdwatch = false
) {
    const signer = {
        address: owner,
        once: jest.fn(
            async (
                ..._args: Parameters<EmbeddedTempo["once"]>
            ): Promise<Sent> => payment
        ),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const focused = jest.fn(() => true);
    let disconnect: () => void;
    const context = checkout({
        gameVisit,
        birdwatch,
        account,
        autoPayFocused: focused,
        connectEmbedded: async (_signal, lost) => {
            disconnect = lost;
            return signer;
        },
    });
    const first = context.ask();
    await flush();
    await context.visit.chooseEmbedded();
    return { ...context, signer, focused, disconnect, first };
}

test("only the pinned park can borrow a connected drink wallet, with one checkout active at a time", async () => {
    const ordinary = await embeddedVisit();
    ordinary.visit.close();
    expect(ordinary.visit.openBirdReview()).toBeUndefined();
    ordinary.visit.dispose();
    const { visit, signer, ask, view, disconnect } = await embeddedVisit(
        "player",
        true,
        true
    );
    expect(visit.openBirdReview()).toBeUndefined();
    await visit.checkAllowance();
    await visit.confirm(true);
    const grant = view().grant;
    const session = visit.openBirdReview();
    expect(session).toBeDefined();
    const { wallet, balance } = await session.connect(
        new AbortController().signal
    );
    expect(wallet).toBe(signer);
    expect(await balance()).toBe(CAP);
    expect(session.current(wallet)).toBe(true);
    expect(visit.openBirdReview()).toBeUndefined();
    next();
    visit.manage();
    expect(view().open).toBe(false);
    expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "unavailable" });
    expect(signer.once).toHaveBeenCalledTimes(1);
    expect(view().grant).toBe(grant);
    session.release();
    expect(session.current(wallet)).toBe(false);
    const review = visit.openBirdReview();
    expect(review.current(signer)).toBe(true);
    disconnect();
    expect(review.current(signer)).toBe(false);
    review.release();
    await visit.manage();
    expect(view().open).toBe(true);
});

test("whoever borrows the wallet for a photo can look for its payment, at the photo's price", async () => {
    const { visit, api, ask } = await embeddedVisit("player", true, true);
    await visit.confirm(false);
    api.verify.mockClear();
    const review = visit.openBirdReview();
    const signal = new AbortController().signal;
    const { photoPaid } = await review.connect(signal);
    const order = "0x" + "ce".repeat(32);
    const receipt = { status: "success" };
    expect(await photoPaid(payment, order, signal, receipt)).toBe(true);
    expect(api.verify.mock.calls).toEqual([
        [payment, order, signal, undefined, receipt, PHOTO_PRICE],
    ]);
    // Drinks wait until the photo's sheet is closed.
    next();
    expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "unavailable" });
    review.release();
});

async function birdDeposit(persistent = true) {
    const wallet = {
        address: owner,
        addFunds: jest.fn(async (_signal: AbortSignal) => {}),
        fundFromWallet: jest.fn(async (_signal: AbortSignal) => transaction),
        once: jest.fn(),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const visit = checkout({
        account: "player",
        gameVisit: true,
        birdwatch: true,
        connectEmbedded: async () => wallet,
        luna: persistent
            ? {
                  exists: () => false,
                  changed: jest.fn(),
                  fresh: jest.fn(),
                  restore: jest.fn(),
              }
            : undefined,
    });
    const review = visit.visit.openBirdReview();
    expect(review.funding(wallet)).toBeUndefined();
    const signal = new AbortController().signal;
    await review.connect(signal);
    const access = review.funding(wallet);
    const direct = { owner, amount: "5.13", source: "0x" + "ab".repeat(20) };
    return { ...visit, review, access, wallet, direct, signal };
}

test("the bird picker allows only a reviewed inbound transfer to this verified wallet", async () => {
    const { review, access, wallet, direct, signal, view } =
        await birdDeposit();
    expect(access).toMatchObject({
        walletFunding: true,
        embeddedFunding: true,
    });
    expect(await access.readBalance()).toBe(CAP);
    expect(review.funding({ ...wallet })).toBeUndefined();
    for (const change of [
        { amount: "0" },
        { amount: "15.01" },
        { amount: "5.555" },
        { source: owner },
        { source: "bad" },
        { owner: direct.source },
    ]) {
        await expect(
            access.addEmbeddedFunds(signal, { ...direct, ...change })
        ).rejects.toThrow("invalid");
    }
    expect(wallet.fundFromWallet).not.toHaveBeenCalled();
    expect(await access.addEmbeddedFunds(signal, direct)).toBe(transaction);
    await expect(access.addEmbeddedFunds(signal, direct)).rejects.toThrow(
        "check-wallet"
    );
    expect(wallet.fundFromWallet).toHaveBeenCalledTimes(1);
    expect(wallet.fundFromWallet).toHaveBeenCalledWith(
        expect.any(AbortSignal),
        direct.amount,
        direct.source
    );
    expect(wallet.once).not.toHaveBeenCalled();
    expect(view().grant).toBeUndefined();
    expect(view().open).toBe(false);
});

test("bird funding without Luna storage supports provider funding only", async () => {
    const { access, wallet, direct, signal } = await birdDeposit(false);
    expect(access.walletFunding).toBe(false);
    await expect(access.addEmbeddedFunds(signal, direct)).rejects.toThrow(
        "invalid"
    );
    expect(wallet.fundFromWallet).not.toHaveBeenCalled();
    expect(await access.addEmbeddedFunds(signal)).toBeUndefined();
    expect(wallet.addFunds).toHaveBeenCalledTimes(1);
});

test("a bird transfer blocks competing actions and is aborted on release", async () => {
    const { review, access, wallet, direct, signal } = await birdDeposit();
    let finish: (value: string) => void;
    wallet.fundFromWallet.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                finish = resolve;
            })
    );
    const payment = access.addEmbeddedFunds(signal, direct);
    const issued = wallet.fundFromWallet.mock.calls[0][0];
    expect(issued.aborted).toBe(false);
    expect(review.funding(wallet)).toBeUndefined();
    expect(() => review.funds.start(CAP)).toThrow("inactive");
    await expect(access.addEmbeddedFunds(signal)).rejects.toThrow("busy");
    review.release();
    expect(issued.aborted).toBe(true);
    finish(transaction);
    await expect(payment).rejects.toThrow("inactive");
    await expect(access.readBalance()).rejects.toThrow("inactive");
    expect(wallet.addFunds).not.toHaveBeenCalled();
});

test("stale, background and aborted bird pickers cannot send or apply stale balance reads", async () => {
    const { review, access, wallet, direct, signal, active, api } =
        await birdDeposit(false);
    const read = access.readBalance();
    const next = review.funding(wallet);
    await expect(read).rejects.toThrow("inactive");
    await expect(access.addEmbeddedFunds(signal, direct)).rejects.toThrow(
        "inactive"
    );
    active.mockReturnValueOnce(false);
    await expect(next.addEmbeddedFunds(signal)).rejects.toThrow("inactive");
    const stopped = new AbortController();
    stopped.abort();
    await expect(next.addEmbeddedFunds(stopped.signal)).rejects.toThrow(
        "inactive"
    );
    api.balance.mockResolvedValueOnce(-1n);
    await expect(next.readBalance()).rejects.toThrow("balance");
    const grant = review.funds.start(CAP);
    await expect(next.addEmbeddedFunds(signal)).rejects.toThrow("inactive");
    const settle = grant.reserve(1n, clock());
    expect(review.funding(wallet)).toBeUndefined();
    expect(settle(0n)).toBe(true);
    const prior = review.funding(wallet);
    await review.pause(true);
    await expect(prior.addEmbeddedFunds(signal)).rejects.toThrow("inactive");
    expect(wallet.fundFromWallet).not.toHaveBeenCalled();
    expect(wallet.addFunds).not.toHaveBeenCalled();
});

test("an invalid transfer hash leaves the external wallet transfer unconfirmed", async () => {
    const { access, wallet, direct, signal } = await birdDeposit();
    wallet.fundFromWallet.mockResolvedValueOnce("invalid");
    await expect(access.addEmbeddedFunds(signal, direct)).rejects.toThrow(
        "check-wallet"
    );
    await expect(access.addEmbeddedFunds(signal, direct)).rejects.toThrow(
        "check-wallet"
    );
    expect(wallet.fundFromWallet).toHaveBeenCalledTimes(1);
    expect(wallet.once).not.toHaveBeenCalled();
});

test("only the active, idle bird review can pause or resume the shared grant", async () => {
    const { visit, active, signer, view } = await embeddedVisit(
        "player",
        true,
        true
    );
    await visit.checkAllowance();
    await visit.confirm(true);
    const grant = view().grant;
    const review = visit.openBirdReview();
    const funds = review.funds.current();
    active.mockReturnValueOnce(false);
    await review.pause(true);
    expect(review.paused()).toBe(false);
    const settle = funds.reserve(1n, clock());
    await review.pause(true);
    expect(review.paused()).toBe(false);
    expect(settle(0n)).toBe(true);
    await review.pause(true);
    expect(view().paused).toBe(true);
    expect(review.paused()).toBe(true);
    expect(review.inline()).toBe(false);
    expect(review.funds.current()).toBe(funds);
    review.release();
    expect(visit.openBirdReview(true)).toBeUndefined();
    const next = visit.openBirdReview();
    await review.pause(false);
    expect(next.paused()).toBe(true);
    await next.pause(false);
    expect(next.inline()).toBe(true);
    expect(view().grant).toEqual(grant);
    expect(signer.once).toHaveBeenCalledTimes(1);
    next.release();
});

test("a bird review can pause a newly created grant but never a replacement", async () => {
    const { visit, view } = await embeddedVisit("player", true, true);
    visit.close();
    const review = visit.openBirdReview();
    await review.connect(new AbortController().signal);
    const fresh = review.funds.start(CAP);
    await review.pause(true);
    expect(review.paused()).toBe(true);
    review.funds.remove(fresh);
    const replacement = review.funds.start(CAP);
    await review.pause(true);
    expect(view().paused).toBe(false);
    review.funds.remove(replacement);
    review.release();
});

test("bird-first review shares the same signer with lemonade and never auto-approves a drink", async () => {
    const signer = {
        address: owner,
        once: jest.fn(),
        dispose: jest.fn(),
        sendCashout: jest.fn(),
    };
    const connectEmbedded = jest.fn(async () => signer);
    const { visit, ask, view, load } = checkout({
        account: "player",
        gameVisit: true,
        birdwatch: true,
        connectEmbedded,
    });
    const session = visit.openBirdReview();
    expect(connectEmbedded).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
    await session.connect(new AbortController().signal);
    expect(session.current(signer)).toBe(true);
    session.release();
    ask();
    await flush();
    expect(view()).toMatchObject({
        open: true,
        embedded: true,
        owner,
        balance: CAP,
    });
    expect(view().grant).toBeUndefined();
    expect(signer.once).not.toHaveBeenCalled();
    expect(connectEmbedded).toHaveBeenCalledTimes(1);
    visit.reset();
    expect(signer.dispose).toHaveBeenCalledTimes(1);
});

const ziggy = { name: "Ziggy", price: "$1.93", image: "/ziggy.webp" };

test("a bird's receipt waits for a quiet header, and for somebody to see it", async () => {
    const { visit, view, active, signer } = await embeddedVisit(
        "player",
        true,
        true
    );
    const header = visit.followBird("Ziggy");
    header.status("Confirming Ziggy…");
    expect(view().birdStatus).toBe("Confirming Ziggy…");
    // The drink's sheet is open, then its receipt is up.
    header.tell(ziggy);
    await visit.confirm(false);
    expect(view().purchase).toEqual({ automatic: false });
    jest.advanceTimersByTime(commerceTokens.receiptMs - 1);
    expect(view().purchase).toEqual({ automatic: false });
    active.mockReturnValue(false);
    jest.advanceTimersByTime(60_000);
    expect(view().purchase).toBeUndefined();
    active.mockReturnValue(true);
    jest.advanceTimersByTime(300);
    expect(view().purchase).toEqual({ automatic: true, bird: ziggy });
    // Its status goes once Ethereum has written it down.
    expect(header.current(signer)).toBe(true);
    header.status(undefined);
    header.end();
    expect(header.current(signer)).toBe(false);
    expect(view().birdStatus).toBeUndefined();
    jest.advanceTimersByTime(commerceTokens.receiptMs);
    expect(view().purchase).toBeUndefined();
    expect(rumble).not.toHaveBeenCalled();
});

test("on a controller a bird's receipt can be felt, bad news only read", async () => {
    const { visit, view } = await embeddedVisit("player", true, true);
    visit.close();
    jest.mocked(lastDevice).mockReturnValue("gamepad");
    try {
        const header = visit.followBird("Ziggy");
        header.tell("Ziggy wasn’t collected. Nothing was spent.");
        expect(view().notice).toBe(
            "Ziggy wasn’t collected. Nothing was spent."
        );
        expect(rumble).not.toHaveBeenCalled();
        next();
        header.tell(ziggy);
        expect(rumble).toHaveBeenCalledTimes(1);
        expect(rumble).toHaveBeenCalledWith("select");
    } finally {
        jest.mocked(lastDevice).mockReturnValue("keyboard");
    }
});

test("a drink says which bird it is waiting for, and only while the balance is in use", async () => {
    const { visit, view, ask } = await embeddedVisit("player", true, true);
    visit.close();
    next();
    const header = visit.followBird("Ziggy");
    header.status("Paying for Ziggy…", true);
    expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "busy" });
    expect(view().open).toBe(false);
    expect(view().notice).toBe(
        "Still paying for Ziggy. Try again in a moment."
    );
    // Ethereum has the payment now, so the balance is free again.
    header.status("Confirming Ziggy…");
    next();
    const finish = ask();
    await flush();
    expect(view().open).toBe(true);
    expect(finish).not.toHaveBeenCalled();
});

test("a slow Ethereum is mentioned for three minutes, and its receipt still comes", async () => {
    const { visit, view } = await embeddedVisit("player", true, true);
    visit.close();
    const header = visit.followBird("Ziggy");
    header.status("Confirming Ziggy…");
    jest.advanceTimersByTime(180_000);
    expect(view().birdStatus).toBeUndefined();
    header.status("Confirming Ziggy…");
    expect(view().birdStatus).toBeUndefined();
    header.tell(ziggy);
    expect(view().purchase.bird).toBe(ziggy);
});

test.each(["disconnect", "reset", "dispose", "another bird"])(
    "what the header says of a bird ends with %s",
    async (reason) => {
        const { visit, view, signer, disconnect } = await embeddedVisit(
            "player",
            true,
            true
        );
        visit.close();
        const header = visit.followBird("Ziggy");
        header.status("Paying for Ziggy…", true);
        if (reason === "disconnect") disconnect();
        if (reason === "reset") visit.reset();
        if (reason === "dispose") visit.dispose();
        const other =
            reason === "another bird" ? visit.followBird("Pearl") : undefined;
        other?.status("Paying for Pearl…");
        expect(header.current(signer)).toBe(false);
        header.status("Confirming Ziggy…");
        header.end();
        if (reason !== "dispose")
            expect(view().birdStatus).toBe(
                other ? "Paying for Pearl…" : undefined
            );
        if (reason === "dispose") {
            const before = view();
            header.tell(ziggy);
            jest.advanceTimersByTime(60_000);
            expect(view()).toBe(before);
        }
    }
);

test("a shared limit below the drink reserve cannot auto-pay or block an explicit one-off purchase", async () => {
    const { visit, signer, view, ask } = await embeddedVisit(
        "player",
        true,
        true
    );
    await visit.checkAllowance();
    await visit.confirm(true);
    const review = visit.openBirdReview();
    const funds = review.funds.current();
    const cost = funds.remaining() - 1n;
    expect(funds.reserve(cost, clock())(cost)).toBe(true);
    review.release();
    next();
    ask();
    await flush();
    expect(view().open).toBe(true);
    expect(signer.once).toHaveBeenCalledTimes(1);
    await visit.confirm(false);
    expect(signer.once).toHaveBeenCalledTimes(2);
    expect(signer.once.mock.calls[1]).toHaveLength(3);
    expect(view().grant.remaining).toBe(1n);
    expect(view().open).toBe(false);
});

test.each(["reset", "dispose", "release"])(
    "cancels pending bird connections on %s",
    async (reason) => {
        const signer = {
            address: owner,
            once: jest.fn(),
            dispose: jest.fn(),
            sendCashout: jest.fn(),
        };
        let done: (wallet: EmbeddedTempo) => void;
        const { visit } = checkout({
            account: "player",
            gameVisit: true,
            birdwatch: true,
            connectEmbedded: () =>
                new Promise((resolve) => {
                    done = resolve;
                }),
        });
        const review = visit.openBirdReview();
        const promise = review.connect(new AbortController().signal);
        await flush();
        if (reason === "reset") visit.reset();
        if (reason === "dispose") visit.dispose();
        if (reason === "release") review.release();
        done(signer);
        await expect(promise).rejects.toThrow("account");
        expect(signer.dispose).toHaveBeenCalledTimes(1);
        expect(review.current(signer)).toBe(false);
    }
);

test.each([
    ["guest-1", true],
    ["", true],
    ["player", false],
] as const)(
    "embedded auto-pay needs a signed-in game visit (%s, %s)",
    async (account, game) => {
        const { visit, view, signer } = await embeddedVisit(account, game);
        expect(view().visitAllowanceAvailable).toBe(false);
        await visit.checkAllowance();
        await visit.confirm(true);
        expect(signer.once).not.toHaveBeenCalled();
        expect(view().grant).toBeUndefined();
    }
);

test("restoring a cached page never restores embedded auto-pay", async () => {
    const { visit, view, ask, signer } = await embeddedVisit();
    await visit.checkAllowance();
    await visit.confirm(true);
    expect(view().grant).toBeDefined();
    visit.leavePage();
    next();
    ask();
    await flush();
    expect(view().grant).toBeUndefined();
    expect(view().open).toBe(true);
    expect(signer.once).toHaveBeenCalledTimes(1);
});

test("a 5¢ game visit allows exactly two drinks including reserved fees", async () => {
    const { visit, ask, signer, view } = await embeddedVisit();
    await visit.checkAllowance(MIN_CAP);
    expect(view()).toMatchObject({
        allowanceCap: MIN_CAP,
        allowanceCheck: "standard",
    });
    await visit.confirm(true);
    expect(signer.once).not.toHaveBeenCalled();
    await visit.confirm(true, MIN_CAP);
    expect(view().grant).toMatchObject({
        cap: MIN_CAP,
        remaining: MIN_CAP - PRICE - MAX_DRINK_FEE,
    });
    expect(view().allowanceCap).toBeUndefined();
    visit.cancelAllowanceCheck();
    next();
    const second = ask();
    await flush();
    expect(second).toHaveBeenCalledWith({ ok: true });
    expect(view().grant).toBeUndefined();
    next();
    ask();
    await flush();
    expect(view().open).toBe(true);
    expect(signer.once).toHaveBeenCalledTimes(2);
});

test("the embedded 15 OUSD maximum requires an exact review and retains the original visit expiry", async () => {
    const { visit, ask, signer, api, view } = await embeddedVisit();
    await visit.confirm(true, MAX_CAP);
    await visit.checkAllowance(CAP);
    await visit.confirm(true, MAX_CAP);
    expect(signer.once).not.toHaveBeenCalled();
    await visit.checkAllowance(MAX_CAP);
    expect(view()).toMatchObject({
        allowanceCap: MAX_CAP,
        allowanceCheck: "review",
    });
    await visit.confirm(true, MAX_CAP - CAP_STEP);
    await visit.confirm(true);
    expect(signer.once).not.toHaveBeenCalled();
    const expires = clock() + LIFETIME;
    api.verify.mockImplementationOnce(
        async (_payment, _memo, _signal, onFee) => {
            onFee(411n);
            return true;
        }
    );
    await visit.confirm(true, MAX_CAP);
    const left = MAX_CAP - PRICE - 411n;
    expect(view().grant).toEqual({
        address: owner,
        cap: MAX_CAP,
        remaining: left,
        expires,
    });
    next();
    ask();
    await flush();
    expect(view().grant).toEqual({
        address: owner,
        cap: MAX_CAP,
        remaining: left - PRICE - MAX_DRINK_FEE,
        expires,
    });
    jest.advanceTimersByTime(LIFETIME * 1000);
    ask();
    await flush();
    expect(view().open).toBe(true);
    expect(view().grant).toBeUndefined();
    expect(signer.once).toHaveBeenCalledTimes(2);
    expect(api.authorize).not.toHaveBeenCalled();
});

test("a cancelled, superseded or invalid game limit cannot authorize a payment", async () => {
    const { visit, signer, view } = await embeddedVisit();
    const cap = MIN_CAP + CAP_STEP;
    await visit.checkAllowance(cap);
    await visit.checkAllowance(MIN_CAP);
    await visit.confirm(true, cap);
    visit.cancelAllowanceCheck();
    await visit.confirm(true, MIN_CAP);
    for (const invalid of [
        0n,
        MIN_CAP - CAP_STEP,
        cap + 1n,
        MAX_CAP + CAP_STEP,
    ]) {
        await visit.checkAllowance(invalid);
        expect(view().allowanceCheck).toBe("block");
        expect(view().message).toBeDefined();
        await visit.confirm(true, invalid);
        await visit.confirm(true, MIN_CAP);
    }
    visit.cancelAllowanceCheck();
    expect(view().message).toBeUndefined();
    expect(view().allowanceCap).toBeUndefined();
    expect(view().allowanceCheck).toBeUndefined();
    await visit.checkAllowance(cap);
    await visit.connect();
    expect(view().allowanceCap).toBeUndefined();
    visit.back();
    await visit.confirm(true, cap);
    expect(signer.once).not.toHaveBeenCalled();
    await visit.confirm(false);
    expect(signer.once).toHaveBeenCalledTimes(1);
});

test("the embedded visit limit needs an explicit review, reserves fees and never refills", async () => {
    const { visit, view, api, signer, ask, first } = await embeddedVisit();
    expect(view()).toMatchObject({
        visitAllowanceAvailable: true,
        rememberAvailable: false,
    });
    await visit.confirm(true);
    expect(signer.once).not.toHaveBeenCalled();
    await visit.checkAllowance();
    expect(view().allowanceCheck).toBe("standard");
    expect(view().grant).toBeUndefined();
    const expires = clock() + LIFETIME;
    api.verify.mockImplementationOnce(
        async (_payment, _memo, _signal, onFee) => {
            onFee(410n);
            return true;
        }
    );
    await visit.confirm(true);
    const firstLeft = CAP - PRICE - 410n;
    expect(first).toHaveBeenCalledWith({ ok: true });
    expect(view().grant).toEqual({
        address: owner,
        expires,
        cap: CAP,
        remaining: firstLeft,
    });
    expect(view().purchase).toEqual({ fee: 410n, automatic: false });
    expect(view().notice).toBeUndefined();
    expect(signer.once.mock.calls[0][3]()).toBe(false);
    for (let i = 1; i <= 3; i++) {
        next();
        expect(view().purchase).toBeUndefined();
        const paid = ask();
        expect(view().open).toBe(false);
        await flush();
        expect(paid).toHaveBeenCalledWith({ ok: true });
        expect(view().purchase).toEqual({ automatic: true });
        if (i < 3)
            expect(view().grant).toEqual({
                address: owner,
                expires,
                cap: CAP,
                remaining: firstLeft - BigInt(i) * (PRICE + MAX_DRINK_FEE),
            });
    }
    expect(view().grant).toBeUndefined();
    next();
    ask();
    await flush();
    expect(view().open).toBe(true);
    expect(signer.once).toHaveBeenCalledTimes(4);
    visit.dispose();
    for (const fn of [
        api.authorize,
        api.once,
        api.spend,
        api.remaining,
        api.revoke,
        api.forget,
    ])
        expect(fn).not.toHaveBeenCalled();
});

async function parkWithSevenDollars(receiptDelay = 0) {
    const context = await embeddedVisit("player", true, true);
    const cap = 7_000_000n;
    await context.visit.checkAllowance(cap);
    context.api.verify.mockImplementationOnce(async () => {
        jest.advanceTimersByTime(receiptDelay);
        return true;
    });
    await context.visit.confirm(true, cap);
    expect(context.first).toHaveBeenCalledWith({ ok: true });
    expect(context.view().grant.cap).toBe(cap);
    return context;
}

test.each([0, 1800, 3000])(
    "Luna auto-pays the next drink after a 2.6s sip with a $7 limit and %ims receipt delay",
    async (delay) => {
        const { view, signer, ask, visit } = await parkWithSevenDollars(delay);
        const left = view().grant.remaining;
        // Even a slow first transaction must not turn an immediate duplicate
        // into another drink. The original Pay gesture starts the safety window.
        expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "busy" });
        expect(view().open).toBe(false);
        jest.advanceTimersByTime(2600);
        const second = ask();
        expect(view().open).toBe(false);
        expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "busy" });
        const wait = 5500 - delay - 2600;
        if (wait > 0) {
            jest.advanceTimersByTime(wait - 1);
            await visit.confirm(false);
            expect(view().grant.remaining).toBe(left);
            expect(signer.once).toHaveBeenCalledTimes(1);
            jest.advanceTimersByTime(1);
        }
        await flush();
        expect(second).toHaveBeenCalledWith({ ok: true });
        expect(signer.once).toHaveBeenCalledTimes(2);
        expect(view().open).toBe(false);
        expect(view().purchase.automatic).toBe(true);
        expect(view().grant.remaining).toBe(left - PRICE - MAX_DRINK_FEE);
    }
);

test("the game hears at once that the limit covers an order, even when its payment has to wait", async () => {
    const { visit, signer } = await parkWithSevenDollars();
    jest.advanceTimersByTime(2600);
    const steps: string[] = [];
    const order = (request: string) =>
        visit.suggest({
            action: "buy",
            product: "lemonade",
            request,
            paying: () => steps.push("paying"),
            finish: ({ ok }) => steps.push(ok ? "paid" : "taken back"),
        });
    order("second");
    // The previous gesture is 2.6 seconds old, so nothing is signed yet.
    expect(steps).toEqual(["paying"]);
    expect(signer.once).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(2900);
    await flush();
    expect(steps).toEqual(["paying", "paid"]);
    next();
    signer.once.mockRejectedValueOnce(Error("signature"));
    order("third");
    await flush();
    expect(steps.slice(2)).toEqual(["paying"]);
    visit.close();
    expect(steps.slice(2)).toEqual(["paying", "taken back"]);
});

test("a prompt never tells the game that it is being paid for", async () => {
    const { visit, view } = await embeddedVisit("player", true, true);
    visit.close();
    const paying = jest.fn();
    visit.suggest({
        action: "buy",
        product: "lemonade",
        request: "asks",
        paying,
        finish: jest.fn(),
    });
    await flush();
    expect(view().open).toBe(true);
    await visit.confirm(false);
    expect(paying).not.toHaveBeenCalled();
});

test("standing at the counter wakes the wallet only for a visitor with a limit, once a minute", async () => {
    const { visit, signer, view } = await embeddedVisit("player", true, true);
    const prepare = jest.fn().mockRejectedValue(Error("offline"));
    Object.assign(signer, { prepare });
    visit.prepare();
    await visit.checkAllowance();
    visit.prepare();
    expect(prepare).not.toHaveBeenCalled();
    await visit.confirm(true);
    const before = view();
    visit.prepare();
    visit.prepare();
    expect(prepare).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(59_000);
    visit.prepare();
    expect(prepare).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(2_000);
    visit.prepare();
    expect(prepare).toHaveBeenCalledTimes(2);
    await flush();
    expect(view().grant).toBe(before.grant);
    expect(view().open).toBe(false);
    expect(view().message).toBeUndefined();
    expect(signer.once).toHaveBeenCalledTimes(1);
});

describe("before a first purchase", () => {
    function newcomer() {
        const preload = jest.fn(),
            connectEmbedded = jest.fn();
        const context = checkout({
            gameVisit: true,
            birdwatch: true,
            account: "player",
            connectEmbedded,
            preload,
        });
        return { ...context, preload, connectEmbedded };
    }
    test("coming to the counter fetches what it needs, once a minute, and opens nothing", async () => {
        const { visit, view, preload, connectEmbedded } = newcomer();
        visit.prepare();
        visit.prepare();
        expect(preload).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(61_000);
        visit.prepare();
        expect(preload).toHaveBeenCalledTimes(2);
        await flush();
        expect(view().open).toBeFalsy();
        expect(connectEmbedded).not.toHaveBeenCalled();
    });
    test("a fresh item press opens the wallet without paying or blocking the sheet", async () => {
        const { visit, view, ask, preload, connectEmbedded } = newcomer();
        const once = jest.fn();
        connectEmbedded.mockResolvedValue({
            address: owner,
            once,
            dispose() {},
        });
        ask();
        expect(preload).toHaveBeenCalledTimes(1);
        expect(view()).toMatchObject({
            open: true,
            opening: true,
            busy: undefined,
        });
        await flush();
        expect(view()).toMatchObject({ open: true, owner, balance: CAP });
        visit.prepare();
        expect(preload).toHaveBeenCalledTimes(1);
        expect(connectEmbedded).toHaveBeenCalledTimes(1);
        expect(once).not.toHaveBeenCalled();
    });
    test("without a recent interaction a suggestion cannot connect the wallet", async () => {
        const { ask, connectEmbedded } = newcomer();
        activation.isActive = false;
        ask();
        await flush();
        expect(connectEmbedded).not.toHaveBeenCalled();
    });
    test.each([true, false])(
        "a press before the SDK loads buys once with the selected limit (%s)",
        async (allow) => {
            const { api, ask, connectEmbedded, visit, view } = newcomer();
            const once = jest.fn(async () => payment);
            connectEmbedded.mockResolvedValue({
                address: owner,
                once,
                dispose() {},
            });
            const done = ask();
            visit.confirm(allow, MAX_CAP);
            visit.confirm(!allow, MIN_CAP);
            expect(view().busy).toBe("Paying 2¢…");
            await flush();
            await flush();
            expect(done.mock.calls).toEqual([[{ ok: true }]]);
            expect(once).toHaveBeenCalledTimes(1);
            expect(api.balance).toHaveBeenCalledWith(owner);
            expect(view().grant?.cap).toBe(allow ? MAX_CAP : undefined);
            expect(api.once).not.toHaveBeenCalled();
        }
    );
    test.each([
        "close",
        "stop",
        "leavePage",
        "reset",
        "expired",
        "inactive",
        "hidden",
    ])("%s while connecting withdraws an early approval", async (reason) => {
        const { ask, connectEmbedded, visit, view, active } = newcomer();
        const once = jest.fn(async () => payment);
        let finish;
        connectEmbedded.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                })
        );
        ask();
        await flush();
        visit.confirm(true, CAP);
        if (reason === "expired") jest.advanceTimersByTime(5001);
        else if (reason === "inactive") activation.isActive = false;
        else if (reason === "hidden") active.mockReturnValue(false);
        else visit[reason]();
        finish({ address: owner, once, dispose() {} });
        await flush();
        await flush();
        expect(once).not.toHaveBeenCalled();
        expect(view().grant).toBeUndefined();
        expect(view().pressed).toBeFalsy();
        if (reason === "expired" || reason === "inactive")
            expect(view().message).toContain("Nothing was spent");
    });
    test("a slow connection releases the controls and only honors a new press", async () => {
        const { ask, connectEmbedded, visit, view } = newcomer();
        const once = jest.fn(async () => payment);
        let connect;
        connectEmbedded.mockImplementation(
            () =>
                new Promise((resolve) => {
                    connect = resolve;
                })
        );
        ask();
        await flush();
        visit.confirm(true, MAX_CAP);
        jest.advanceTimersByTime(5000);
        expect(view()).toMatchObject({
            opening: true,
            pressed: false,
            busy: undefined,
        });
        expect(view().message).toContain("Nothing was spent");
        visit.confirm(false);
        expect(view().message).toBeUndefined();
        connect({ address: owner, once, dispose() {} });
        await flush();
        await flush();
        expect(once).toHaveBeenCalledTimes(1);
        expect(view().grant).toBeUndefined();
    });
    test("Pay can retry an unavailable wallet without falling back to a direct payment", async () => {
        const { api, ask, connectEmbedded, visit, view } = newcomer();
        const once = jest.fn(async () => payment);
        connectEmbedded
            .mockRejectedValueOnce(Error("unavailable"))
            .mockResolvedValue({ address: owner, once, dispose() {} });
        ask();
        await flush();
        expect(view().message).toContain("Couldn’t open");
        await visit.confirm(false);
        expect(connectEmbedded).toHaveBeenCalledTimes(2);
        expect(once).toHaveBeenCalledTimes(1);
        expect(api.once).not.toHaveBeenCalled();
    });
    test("requesting funds while connecting does not also approve a payment", async () => {
        const { ask, connectEmbedded, visit, view } = newcomer();
        const once = jest.fn();
        connectEmbedded.mockResolvedValue({
            address: owner,
            once,
            dispose() {},
        });
        ask();
        visit.chooseEmbedded(true);
        visit.confirm(false);
        await flush();
        await flush();
        expect(view()).toMatchObject({ funding: true, pressed: false });
        expect(connectEmbedded).toHaveBeenCalledTimes(1);
        expect(once).not.toHaveBeenCalled();
    });
    test("a late low balance opens funding and forgets the press", async () => {
        const { api, ask, connectEmbedded, visit, view } = newcomer();
        const once = jest.fn(async () => payment);
        connectEmbedded.mockResolvedValue({
            address: owner,
            once,
            dispose() {},
        });
        let answer;
        api.balance.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    answer = resolve;
                })
        );
        ask();
        await flush();
        visit.confirm(true, CAP);
        answer(PRICE);
        await flush();
        expect(view()).toMatchObject({
            funding: true,
            pressed: false,
            balance: PRICE,
        });
        await visit.refresh();
        visit.back();
        expect(once).not.toHaveBeenCalled();
        expect(view().grant).toBeUndefined();
    });
    test.each([true, false])(
        "the account check remains required when Pay comes first (%s)",
        async (early) => {
            const { ask, connectEmbedded, visit, view } = newcomer();
            const once = jest.fn(async () => payment);
            const startCheck = jest.fn();
            connectEmbedded
                .mockRejectedValueOnce(Error("preview-login"))
                .mockResolvedValue({ address: owner, once, dispose() {} });
            ask();
            if (!early) await flush();
            visit.confirm(true, MIN_CAP, startCheck);
            await flush();
            expect(startCheck).toHaveBeenCalledTimes(early ? 0 : 1);
            expect(once).not.toHaveBeenCalled();
            expect(view()).toMatchObject({
                confirming: "wallet",
                pressed: true,
            });
            await visit.confirmed();
            expect(once).toHaveBeenCalledTimes(1);
            expect(view().grant.cap).toBe(MIN_CAP);
            expect(connectEmbedded).toHaveBeenCalledTimes(2);
        }
    );
    test.each(["expired", "closed"])(
        "an account check that returns after the press %s cannot authorize or pay",
        async (cause) => {
            const { ask, connectEmbedded, visit, view } = newcomer();
            const once = jest.fn();
            connectEmbedded
                .mockRejectedValueOnce(Error("preview-login"))
                .mockResolvedValue({ address: owner, once, dispose() {} });
            ask();
            visit.confirm(true, MAX_CAP);
            await flush();
            expect(view().confirming).toBe("wallet");
            if (cause === "expired") jest.advanceTimersByTime(5001);
            else visit.close();
            await visit.confirmed();
            expect(once).not.toHaveBeenCalled();
            expect(view().grant).toBeUndefined();
            if (cause === "expired")
                expect(view().message).toContain("Nothing was spent");
            else expect(connectEmbedded).toHaveBeenCalledTimes(1);
        }
    );
    test("failure to verify the payer's balance cannot use the account estimate", async () => {
        const { api, ask, connectEmbedded, visit, view } = newcomer();
        const once = jest.fn();
        connectEmbedded.mockResolvedValue({
            address: owner,
            once,
            dispose() {},
        });
        api.balance.mockRejectedValueOnce(Error("unavailable"));
        ask();
        visit.confirm(false);
        await flush();
        await flush();
        expect(once).not.toHaveBeenCalled();
        expect(view().balanceStatus).toBe("failed");
        expect(view().pressed).toBe(false);
    });
    test("does nothing once the wallet is open or the visit is over", async () => {
        const { visit, ask, preload, connectEmbedded } = newcomer();
        connectEmbedded.mockResolvedValue({ address: owner, dispose() {} });
        ask();
        await flush();
        await visit.chooseEmbedded();
        visit.close();
        jest.advanceTimersByTime(61_000);
        visit.prepare();
        expect(connectEmbedded).toHaveBeenCalledTimes(1);
        expect(preload).toHaveBeenCalledTimes(1);
        const other = newcomer();
        other.visit.dispose();
        other.visit.prepare();
        expect(other.preload).not.toHaveBeenCalled();
    });
});

test("a receipt that came with the payment is checked first, then looked up", async () => {
    const { visit, api, signer, first } = await embeddedVisit();
    const receipt = { status: "success" };
    signer.once.mockResolvedValueOnce({ ...payment, receipt });
    api.verify.mockResolvedValueOnce(false);
    const paying = visit.confirm(false);
    await flush();
    jest.advanceTimersByTime(2600);
    await paying;
    expect(first).toHaveBeenCalledWith({ ok: true });
    const [known, looked] = api.verify.mock.calls;
    expect(known).toHaveLength(5);
    expect(known[4]).toBe(receipt);
    expect(looked).toHaveLength(4);
    expect(looked.slice(0, 2)).toEqual(known.slice(0, 2));
    expect(signer.once).toHaveBeenCalledTimes(1);
});

test("a third drink uses the second gesture's time even when its payment waited", async () => {
    const { ask, signer, view } = await parkWithSevenDollars();
    jest.advanceTimersByTime(2600);
    const second = ask();
    jest.advanceTimersByTime(2900);
    await flush();
    expect(second).toHaveBeenCalledWith({ ok: true });
    // The prior user gesture is now 5.5 seconds old, the receipt only 2.6.
    jest.advanceTimersByTime(2600);
    const third = ask();
    await flush();
    expect(third).toHaveBeenCalledWith({ ok: true });
    expect(view().open).toBe(false);
    expect(signer.once).toHaveBeenCalledTimes(3);
});

test("a repeat without a focused gesture does not touch the visit limit or open checkout", async () => {
    const { ask, view, focused, signer } = await parkWithSevenDollars();
    const grant = view().grant;
    jest.advanceTimersByTime(2600);
    focused.mockReturnValueOnce(false);
    expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "busy" });
    activation.isActive = false;
    expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "busy" });
    next();
    expect(view().grant).toBe(grant);
    expect(view().open).toBe(false);
    expect(signer.once).toHaveBeenCalledTimes(1);
});

test.each(["blur", "activation", "focus", "hidden", "cancel", "stop"])(
    "a stale repeat during the gesture guard stays in-game and preserves the limit (%s)",
    async (reason) => {
        const { view, ask, signer, visit, active, focused } =
            await parkWithSevenDollars();
        const grant = view().grant;
        jest.advanceTimersByTime(2600);
        const second = ask();
        if (reason === "blur") visit.invalidateAuto();
        if (reason === "activation") activation.isActive = false;
        if (reason === "focus") focused.mockReturnValue(false);
        if (reason === "hidden") active.mockReturnValue(false);
        if (reason === "cancel") visit.cancel("2");
        if (reason === "stop") visit.stop();
        next();
        await flush();
        expect(second).toHaveBeenCalledWith({ ok: false, reason: "cancelled" });
        expect(view().open).toBe(false);
        expect(view().grant).toBe(grant);
        expect(signer.once).toHaveBeenCalledTimes(1);
    }
);

test("waiting for the prior activation never extends the next signing window", async () => {
    const { ask, signer, visit } = await parkWithSevenDollars();
    signer.once.mockImplementationOnce(stalled);
    jest.advanceTimersByTime(2600);
    ask();
    jest.advanceTimersByTime(2900);
    const allow = signer.once.mock.calls[1][3];
    expect(allow()).toBe(true);
    jest.advanceTimersByTime(2100);
    expect(allow()).toBe(false);
    visit.cancel("2");
});

test("an embedded visit can pause, pay once, resume, and remove its limit locally", async () => {
    const { visit, view, api, signer, ask } = await embeddedVisit();
    await visit.checkAllowance();
    await visit.confirm(true);
    const limit = view().grant;
    await visit.manage();
    expect(view().purchase).toBeUndefined();
    visit.pause(true);
    visit.close();
    next();
    ask();
    await flush();
    expect(view().open).toBe(true);
    await visit.confirm(false);
    expect(signer.once.mock.calls[1]).toHaveLength(3);
    expect(view().grant).toBe(limit);
    await visit.manage();
    visit.pause(false);
    visit.close();
    next();
    ask();
    await flush();
    expect(signer.once.mock.calls[2][3]).toEqual(expect.any(Function));
    await visit.manage();
    await visit.revoke();
    expect(view().grant).toBeUndefined();
    expect(api.revoke).not.toHaveBeenCalled();
    expect(api.forget).not.toHaveBeenCalled();
});

test.each(["expiry", "disconnect", "reset", "inactive", "focus", "too soon"])(
    "an embedded order needs review after %s",
    async (reason) => {
        const { visit, ask, signer, focused, view, disconnect } =
            await embeddedVisit();
        await visit.checkAllowance();
        await visit.confirm(true);
        if (reason === "expiry") jest.advanceTimersByTime(LIFETIME * 1000);
        if (reason === "disconnect") disconnect();
        if (reason === "reset") visit.reset();
        if (reason === "inactive") activation.isActive = false;
        if (reason === "focus") focused.mockReturnValue(false);
        if (reason !== "too soon") next();
        ask();
        await flush();
        expect(view().open).toBe(true);
        expect(signer.once).toHaveBeenCalledTimes(1);
    }
);

test.each([
    "blur",
    "cancel",
    "owner",
    "timeout",
    "focus",
    "activation",
    "disconnect",
])(
    "the embedded signer rechecks the same live interaction before sending (%s)",
    async (reason) => {
        const { visit, ask, api, signer, view, disconnect, focused } =
            await embeddedVisit();
        await visit.checkAllowance();
        await visit.confirm(true);
        const { grant } = view();
        next();
        let reject: (error: Error) => void;
        signer.once.mockImplementationOnce(
            () =>
                new Promise<never>((_, fail) => {
                    reject = fail;
                })
        );
        const paid = ask();
        const allowed = signer.once.mock.calls[1][3];
        expect(allowed()).toBe(true);
        expect(ask()).toHaveBeenCalledWith({ ok: false, reason: "busy" });
        if (reason === "blur") visit.invalidateAuto();
        if (reason === "cancel") visit.cancel("2");
        if (reason === "owner") signer.address = RECIPIENT;
        if (reason === "timeout") jest.advanceTimersByTime(5001);
        if (reason === "focus") focused.mockReturnValue(false);
        if (reason === "activation") activation.isActive = false;
        if (reason === "disconnect") disconnect();
        expect(allowed()).toBe(false);
        const beforeBroadcast = signer.once.mock.calls[1][2];
        expect(() => beforeBroadcast(payment)).toThrow("inactive");
        reject(Object.assign(Error("inactive"), { notSubmitted: true }));
        await flush();
        // It never left the wallet, so it costs nothing of the limit. One
        // that is for another wallet, or for none, is gone.
        if (["owner", "disconnect"].includes(reason))
            expect(view().grant).toBeUndefined();
        else expect(view().grant).toEqual(grant);
        expect(view().purchase).toBeUndefined();
        expect(view().needsReview).toBe(false);
        expect(paid).not.toHaveBeenCalledWith({ ok: true });
        expect(api.verify).toHaveBeenCalledTimes(1);
        expect(api.forget).not.toHaveBeenCalled();
    }
);

test("a wallet that stalls lets go of the press after five seconds, and the next one pays", async () => {
    const { visit, ask, signer, view } = await embeddedVisit();
    await visit.checkAllowance();
    await visit.confirm(true);
    const { grant } = view();
    next();
    signer.once.mockImplementationOnce(stalled);
    const order = ask();
    await flush();
    jest.advanceTimersByTime(4999);
    await flush();
    expect(view()).toMatchObject({ open: false, busy: "Paying 2¢…" });
    jest.advanceTimersByTime(1);
    await flush();
    expect(signer.once.mock.calls[1][1].aborted).toBe(true);
    expect(view()).toMatchObject({
        open: true,
        checking: false,
        message: "Couldn’t complete this payment. Nothing was spent.",
    });
    expect(view().busy).toBeUndefined();
    expect(view().grant).toEqual(grant);
    await visit.confirm(false);
    expect(order.mock.calls).toEqual([[{ ok: true }]]);
    expect(view().grant.remaining).toBeLessThan(grant.remaining);
});

test("the sheet that says a payment stopped shows the balance, or that it can't", async () => {
    const { visit, ask, api, signer, view } = await embeddedVisit();
    await visit.checkAllowance();
    await visit.confirm(true);
    next();
    // The connection drops before anything is sent.
    signer.once.mockRejectedValueOnce(
        Object.assign(Error("network"), { notSubmitted: true })
    );
    api.balance.mockRejectedValueOnce(Error("network"));
    ask();
    await flush();
    expect(view()).toMatchObject({ open: true, balanceStatus: "failed" });
    expect(view().balance).toBeUndefined();
    const reads = api.balance.mock.calls.length;
    visit.online();
    expect(view().balanceStatus).toBe("loading");
    await flush();
    expect(view().balance).toEqual(expect.any(BigInt));
    expect(view().balanceStatus).toBeUndefined();
    // Nothing more to ask once it is known.
    visit.online();
    await flush();
    expect(api.balance).toHaveBeenCalledTimes(reads + 1);
});

test("five seconds are for sending. A payment that was sent is waited for", async () => {
    const { visit, ask, api, signer, view } = await embeddedVisit();
    await visit.checkAllowance();
    await visit.confirm(true);
    next();
    signer.once.mockImplementationOnce(async (_memo, _signal, submitted) => {
        submitted(payment);
        return stalled();
    });
    const order = ask();
    await flush();
    jest.advanceTimersByTime(20_000);
    await flush();
    expect(view()).toMatchObject({ open: false, busy: "Verifying payment…" });
    expect(signer.once.mock.calls[1][1].aborted).toBe(false);
    expect(api.verify).toHaveBeenCalledTimes(1);
    expect(order).not.toHaveBeenCalled();
});

test("a failed embedded signature leaves a one-off retry, without an active limit", async () => {
    const { visit, api, signer, view, first } = await embeddedVisit();
    await visit.checkAllowance();
    signer.once.mockRejectedValueOnce(Error("signature"));
    await visit.confirm(true);
    expect(view()).toMatchObject({
        open: true,
        balance: CAP,
        needsReview: false,
    });
    expect(view().grant).toBeUndefined();
    expect(view().allowanceCheck).toBeUndefined();
    expect(view().purchase).toBeUndefined();
    await visit.confirm(true);
    expect(signer.once).toHaveBeenCalledTimes(1);
    await visit.confirm(false);
    expect(signer.once.mock.calls[1]).toHaveLength(3);
    expect(api.verify).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledWith({ ok: true });
    expect(view().grant).toBeUndefined();
    expect(view().purchase).toEqual({ automatic: false });
});

test("the local allowance expires even while the embedded signer is awaiting approval", async () => {
    const { visit, signer, ask, view, api } = await embeddedVisit();
    await visit.checkAllowance();
    await visit.confirm(true);
    jest.advanceTimersByTime(LIFETIME * 1000 - 4000);
    let finish: () => void;
    signer.once.mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => {
            finish = resolve;
        });
        return payment;
    });
    const order = ask();
    const allowed = signer.once.mock.calls[1][3];
    expect(allowed()).toBe(true);
    jest.advanceTimersByTime(4000);
    expect(allowed()).toBe(false);
    finish();
    await flush();
    expect(signer.once).toHaveBeenCalledTimes(2);
    expect(api.verify).toHaveBeenCalledTimes(1);
    expect(view().grant).toBeUndefined();
    expect(view().open).toBe(true);
    expect(order).not.toHaveBeenCalledWith({ ok: true });
});

describe("a payment that was sent, and what it takes from the limit", () => {
    /** Pays from the limit, and nobody knows the payment yet. */
    async function sent() {
        const context = await embeddedVisit();
        const { visit, ask, api, signer, view } = context;
        await visit.checkAllowance();
        await visit.confirm(true);
        const before = view().grant.remaining;
        next();
        api.verify.mockResolvedValue(false);
        const order = ask();
        await flush();
        expect(view()).toMatchObject({ open: false, awaiting: true });
        expect(signer.once).toHaveBeenCalledTimes(2);
        return { ...context, order, before };
    }
    async function late(context: { view: () => State }) {
        jest.advanceTimersByTime(35_000);
        await flush();
        expect(context.view()).toMatchObject({
            open: true,
            checking: true,
            awaiting: true,
        });
    }
    const most = PRICE + MAX_DRINK_FEE;

    test("it can't be sent again, and counts for the most it can cost once the order ends", async () => {
        const context = await sent();
        const { visit, signer, view, order, before } = context;
        const [, , submit, allowed] = signer.once.mock.calls[1];
        expect(allowed()).toBe(false);
        expect(() => submit(payment)).toThrow("inactive");
        await late(context);
        // It is set aside until somebody can tell.
        expect(view().grant.remaining).toBe(before);
        await visit.confirm(false);
        visit.close();
        expect(order).toHaveBeenCalledWith({ ok: false, reason: "cancelled" });
        expect(view().grant.remaining).toBe(before - most);
        expect(view().needsReview).toBe(true);
        expect(signer.once).toHaveBeenCalledTimes(2);
    });

    test("closing the sheet still finds out how it ended, so the next press just pays", async () => {
        const context = await sent();
        const { visit, ask, api, signer, view, order } = context;
        await late(context);
        api.verify.mockRejectedValueOnce(Error("lapsed"));
        visit.close();
        expect(order).toHaveBeenCalledWith({ ok: false, reason: "cancelled" });
        await flush();
        expect(view()).toMatchObject({ open: false, needsReview: false });
        api.verify.mockResolvedValue(true);
        next();
        const second = ask();
        await flush();
        expect(view().open).toBe(false);
        expect(second).toHaveBeenCalledWith({ ok: true });
        expect(signer.once).toHaveBeenCalledTimes(3);
    });

    test("dismissing it counts the same", async () => {
        const context = await sent();
        const { visit, view, order, before } = context;
        await late(context);
        visit.dismissUnconfirmed();
        expect(order).toHaveBeenCalledWith({ ok: false, reason: "failed" });
        expect(view().grant.remaining).toBe(before - most);
        expect(view().needsReview).toBe(false);
    });

    test("a late receipt counts for exactly what it cost", async () => {
        const context = await sent();
        const { api, view, order, before } = context;
        await late(context);
        api.verify.mockImplementation(
            async (_payment, _memo, _signal, onFee) => {
                onFee(30n);
                return true;
            }
        );
        jest.advanceTimersByTime(2500);
        await flush();
        expect(order).toHaveBeenCalledWith({ ok: true });
        expect(view().grant.remaining).toBe(before - PRICE - 30n);
    });

    test.each([
        ["while it is being paid", false],
        ["after the sheet has said that it is late", true],
    ])("one that ran out of time cost nothing (%s)", async (_when, waiting) => {
        const context = await sent();
        const { visit, api, signer, view, order, before } = context;
        if (waiting) await late(context);
        api.verify.mockRejectedValue(Error("lapsed"));
        jest.advanceTimersByTime(2500);
        await flush();
        expect(view()).toMatchObject({
            open: true,
            checking: false,
            awaiting: false,
            needsReview: false,
            receipt: undefined,
            message: "Couldn’t complete this payment. Nothing was spent.",
        });
        expect(view().grant.remaining).toBe(before);
        expect(order).not.toHaveBeenCalled();
        // The same button pays for it now.
        api.verify.mockResolvedValue(true);
        await visit.confirm(false);
        expect(order).toHaveBeenCalledWith({ ok: true });
        expect(signer.once).toHaveBeenCalledTimes(3);
        expect(view().grant.remaining).toBeLessThan(before);
    });

    test("one that was turned down cost its fee", async () => {
        const { api, view, order, before } = await sent();
        api.verify.mockRejectedValue(Error("reverted"));
        jest.advanceTimersByTime(2500);
        await flush();
        expect(view()).toMatchObject({
            open: true,
            checking: false,
            needsReview: false,
            message:
                "This payment was turned down. Only the network fee was charged.",
        });
        expect(view().grant.remaining).toBe(before - most);
        expect(order).not.toHaveBeenCalled();
    });

    test("a limit that the same press was setting up goes with it", async () => {
        const { visit, api, view, first } = await embeddedVisit();
        api.verify.mockRejectedValue(Error("lapsed"));
        await visit.checkAllowance();
        await visit.confirm(true);
        expect(view()).toMatchObject({
            open: true,
            checking: false,
            message: "Couldn’t complete this payment. Nothing was spent.",
        });
        expect(view().grant).toBeUndefined();
        expect(first).not.toHaveBeenCalled();
    });
});

function hostedOrder() {
    return {
        action: "buy" as const,
        request: "popup",
        product: "lemonade",
        finish: jest.fn(),
        keepOpen: jest.fn(),
    };
}

test("a hosted order uses a single confirmed embedded payment, with no access to saved grants", async () => {
    const signer = {
        address: owner,
        once: jest.fn(async () => payment),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const connectEmbedded = jest.fn(async () => signer);
    const hostedOffer = hostedOrder();
    const storage = jest.spyOn(consent, "consentStore");
    try {
        const { api, visit, view, load } = checkout({
            gameVisit: true,
            hostedOffer,
            account: "player",
            connectEmbedded,
        });
        Object.assign(api, {
            sweep: { forget: jest.fn() },
            restoreGrant: jest.fn(),
        });
        visit.manage();
        await visit.resume();
        expect(load).not.toHaveBeenCalled();
        const other = hostedOrder();
        visit.suggest(other);
        expect(other.finish).toHaveBeenCalledWith({
            ok: false,
            reason: "unavailable",
        });
        visit.suggest(hostedOffer);
        await flush();
        expect(view()).toMatchObject({
            open: true,
            buying: true,
            embeddedAvailable: true,
            rememberAvailable: false,
            automaticAvailable: false,
        });
        expect(connectEmbedded).not.toHaveBeenCalled();
        expect(storage).not.toHaveBeenCalled();
        visit.personal.keep();
        expect(view().proposedLimit).toBeUndefined();
        await visit.checkAllowance();
        expect(view().allowanceCheck).toBeUndefined();
        await visit.confirm(true);
        expect(signer.once).not.toHaveBeenCalled();
        expect(connectEmbedded).not.toHaveBeenCalled();
        expect(view().personal?.stage).toBeUndefined();
        api.verify.mockResolvedValueOnce(false);
        const paying = visit.confirm(false);
        await flush();
        expect(view().visitAllowanceAvailable).toBe(false);
        expect(connectEmbedded).toHaveBeenCalledTimes(1);
        expect(signer.once).toHaveBeenCalledTimes(1);
        expect(hostedOffer.finish).not.toHaveBeenCalled();
        expect(hostedOffer.keepOpen).toHaveBeenCalled();
        jest.advanceTimersByTime(2500);
        await paying;
        expect(api.verify).toHaveBeenCalledTimes(2);
        expect(hostedOffer.finish).toHaveBeenCalledWith({ ok: true });
        visit.suggest(hostedOffer);
        await visit.confirm(false);
        expect(hostedOffer.finish).toHaveBeenCalledTimes(1);
        expect(signer.once).toHaveBeenCalledTimes(1);
        expect(signer.sendCashout).not.toHaveBeenCalled();
        for (const fn of [
            api.authorize,
            api.spend,
            api.once,
            api.connect,
            api.fund,
        ])
            expect(fn).not.toHaveBeenCalled();
    } finally {
        storage.mockRestore();
    }
});

test.each([
    { account: undefined, connectEmbedded: jest.fn() },
    { account: "guest-1", connectEmbedded: jest.fn() },
    { account: "player", connectEmbedded: undefined },
])(
    "a hosted order without signed-in embedded access fails closed",
    async (options) => {
        const hostedOffer = hostedOrder();
        const { visit, load } = checkout({ ...options, hostedOffer });
        visit.suggest(hostedOffer);
        await visit.confirm(false);
        expect(hostedOffer.finish).toHaveBeenCalledWith({
            ok: false,
            reason: "unavailable",
        });
        expect(load).not.toHaveBeenCalled();
    }
);

test("a funding popup can stall or be stopped without submitting the order", async () => {
    const { ask, api, visit, view } = checkout();
    const finish = ask();
    await flush();
    await visit.connect();
    expect(view().balance).toBe(CAP);
    api.fund.mockImplementation(stalled);
    const attempt = visit.fund();
    jest.advanceTimersByTime(90001);
    await attempt;
    expect(view().busy).toBeUndefined();
    expect(view().message).toMatch(/too long/);
    const retry = visit.fund();
    visit.stop();
    await retry;
    expect(view().busy).toBeUndefined();
    await visit.refresh();
    expect(view().message).toBeUndefined();
    expect(api.once).not.toHaveBeenCalled();
    expect(api.spend).not.toHaveBeenCalled();
    expect(api.authorize).not.toHaveBeenCalled();
    visit.close();
    expect(finish).toHaveBeenCalledWith({ ok: false, reason: "cancelled" });
});

test("a blocked connection or RPC does not trap the panel", async () => {
    const { visit, api, view } = checkout();
    visit.manage();
    await flush();
    api.connect.mockImplementationOnce(stalled);
    const connect = visit.connect();
    jest.advanceTimersByTime(65000);
    await connect;
    expect(view().busy).toBeUndefined();
    await visit.connect();
    api.balance.mockImplementationOnce(stalled);
    const refresh = visit.refresh();
    jest.advanceTimersByTime(10000);
    await refresh;
    expect(view().busy).toBeUndefined();
    expect(view().message).toMatch(/too long/);
});

test("limited purchases track actual fees and cannot enlarge the budget", async () => {
    const { visit, ask, api, view } = checkout();
    ask();
    await flush();
    await visit.confirm(true);
    expect(view().grant.remaining).toBe(CAP - PRICE - BigInt(400));
    expect(api.spend).toHaveBeenCalledTimes(1);
    expect(api.once).not.toHaveBeenCalled();
    next();
    // Even a valid receipt cannot restore an old, larger chain balance.
    const paid = ask();
    await flush();
    expect(paid).toHaveBeenCalledWith({ ok: true });
    expect(api.spend).toHaveBeenCalledTimes(2);
    expect(view().grant).toBeUndefined();
    next();
    ask();
    await flush();
    expect(view().open).toBe(true);
    expect(api.authorize).toHaveBeenCalledTimes(1);
    expect(api.spend).toHaveBeenCalledTimes(2);
});

test.each([
    "missing cap",
    "different cap",
    "invalid cap",
    "different remaining",
    "review changed",
    "review cancelled",
])("direct authorization refuses %s before spending", async (reason) => {
    const { visit, ask, view, api } = checkout();
    ask();
    await flush();
    const cap = MIN_CAP + CAP_STEP;
    await visit.checkAllowance(cap);
    await visit.confirm(true, MIN_CAP);
    expect(api.authorize).not.toHaveBeenCalled();
    api.authorize.mockResolvedValueOnce({
        address: owner,
        expires: clock() + LIFETIME,
        cap:
            reason === "missing cap"
                ? undefined
                : reason === "different cap"
                ? CAP
                : reason === "invalid cap"
                ? null
                : cap,
        remaining: reason === "different remaining" ? CAP : cap,
    });
    const paying = visit.confirm(true, cap);
    if (reason === "review changed") {
        await visit.checkAllowance(MIN_CAP);
    } else if (reason === "review cancelled") visit.cancelAllowanceCheck();
    await paying;
    expect(api.authorize).toHaveBeenCalledWith(
        expect.anything(),
        undefined,
        cap
    );
    expect(api.forget).toHaveBeenCalled();
    expect(api.spend).not.toHaveBeenCalled();
    expect(view().grant).toBeUndefined();
    expect(view().allowanceCheck).toBeUndefined();
    visit.cancelAllowanceCheck();
    expect(view().message).toMatch(/permission/);
    await visit.confirm(true, cap);
    expect(api.authorize).toHaveBeenCalledTimes(1);
});

test("a local direct check cannot be bypassed after cancellation", async () => {
    const { visit, ask, api } = checkout();
    ask();
    await flush();
    await visit.confirm(true, CAP + 1n);
    await visit.confirm(true, CAP + CAP_STEP);
    await visit.confirm(true, MAX_CAP);
    await visit.confirm(true, MAX_CAP + CAP_STEP);
    await visit.checkAllowance(MIN_CAP);
    visit.cancelAllowanceCheck();
    await visit.confirm(true, MIN_CAP);
    await visit.confirm(true);
    expect(api.authorize).not.toHaveBeenCalled();
    await visit.confirm(false);
    expect(api.once).toHaveBeenCalledTimes(1);
});

test("a signed 15 OUSD maximum cannot replace a smaller reviewed permission", async () => {
    const { visit, ask, view, api } = checkout();
    ask();
    await flush();
    const cap = MAX_CAP - CAP_STEP;
    await visit.checkAllowance(cap);
    expect(view().allowanceCheck).toBe("review");
    api.authorize.mockResolvedValueOnce({
        address: owner,
        expires: clock() + LIFETIME,
        cap: MAX_CAP,
        remaining: MAX_CAP,
    });
    await visit.confirm(true, cap);
    expect(api.forget).toHaveBeenCalled();
    expect(api.spend).not.toHaveBeenCalled();
    expect(view().grant).toBeUndefined();
});

test.each(["close", "revoke", "expire", "inactive", "too soon"])(
    "no automatic order after %s",
    async (reason) => {
        const { visit, api, ask, view } = checkout();
        ask();
        await flush();
        await visit.confirm(true);
        if (reason === "close") visit.reset();
        if (reason === "revoke") {
            visit.manage();
            await visit.revoke();
            visit.close();
        }
        if (reason === "expire") jest.advanceTimersByTime(LIFETIME * 1000);
        if (reason === "inactive") activation.isActive = false;
        if (reason !== "too soon") next();
        ask();
        await flush();
        expect(view().open).toBe(true);
        expect(api.spend).toHaveBeenCalledTimes(1);
        expect(api.once).not.toHaveBeenCalled();
    }
);
test("a different account cannot spend after a funding connection", async () => {
    const { visit, api, ask, view } = checkout();
    ask();
    await flush();
    await visit.connect();
    api.authorize.mockResolvedValueOnce({
        address: "0x" + "22".repeat(20),
        remaining: CAP,
        expires: clock() + 100,
    });
    await visit.confirm(true);
    expect(view().grant).toBeUndefined();
    expect(api.spend).not.toHaveBeenCalled();
    expect(api.forget).toHaveBeenCalled();
});
test("a lost or aborted payment response does not serve or retry the drink", async () => {
    const { visit, api, ask, view } = checkout();
    const finish = ask();
    await flush();
    api.spend.mockImplementationOnce(stalled);
    const payment = visit.confirm(true);
    await flush();
    visit.stop();
    await payment;
    expect(finish).toHaveBeenCalledWith({ ok: false, reason: "failed" });
    expect(view().grant).toBeUndefined();
    expect(view().message).toMatch(/unconfirmed/);
    expect(view().open).toBe(false);
    const nextOrder = ask();
    expect(view().checking).toBe(true);
    await visit.confirm(false);
    visit.dismissUnconfirmed();
    expect(view()).toMatchObject({ open: true, buying: true, checking: false });
    expect(nextOrder).not.toHaveBeenCalled();
    expect(api.spend).toHaveBeenCalledTimes(1);
    expect(api.once).not.toHaveBeenCalled();
});
test("scope is one cumulative 10¢ OUSD transfer-with-memo grant to the shop", () => {
    const limits = [{ token: OUSD, limit: CAP }];
    const call = {
        address: OUSD,
        selector: "0x95777d59",
        recipients: [RECIPIENT],
    };
    const signed = { chainId: CHAIN, limits, scopes: [call] };
    const check = (
        fields: Partial<Parameters<typeof exactGrant>[0]>,
        seconds = LIFETIME
    ) => exactGrant({ ...signed, ...fields }, clock() + seconds, clock());
    expect(check({})).toBe(true);
    expect(check({}, 0)).toBe(false);
    expect(check({}, LIFETIME + 1)).toBe(false);
    expect(check({ chainId: 42431 })).toBe(false);
    expect(check({ limits: [] })).toBe(false);
    expect(check({ limits: [...limits, ...limits] })).toBe(false);
    expect(check({ limits: [{ ...limits[0], period: 60 }] })).toBe(false);
    expect(check({ limits: [{ token: owner, limit: CAP }] })).toBe(false);
    expect(check({ limits: [{ token: OUSD, limit: CAP + BigInt(1) }] })).toBe(
        false
    );
    expect(check({ scopes: "any" })).toBe(false);
    expect(check({ scopes: [call, call] })).toBe(false);
    expect(check({ scopes: [{ ...call, recipients: [] }] })).toBe(false);
    expect(
        check({ scopes: [{ ...call, recipients: [RECIPIENT, owner] }] })
    ).toBe(false);
    expect(check({ scopes: [{ ...call, selector: "0x095ea7b3" }] })).toBe(
        false
    );
});

test("an OUSD transfer has to match the buyer, order, merchant and exact price once", () => {
    const memo = "0x" + "56".repeat(32);
    const args = { from: owner, to: RECIPIENT, amount: PRICE, memo };
    const row = { args };
    const accepts = (overrides: Partial<typeof args>) =>
        matchesPayment([{ args: { ...args, ...overrides } }], owner, memo);
    expect(accepts({})).toBe(true);
    expect(accepts({ amount: PRICE + BigInt(1) })).toBe(false);
    expect(accepts({ from: RECIPIENT })).toBe(false);
    expect(accepts({ to: owner })).toBe(false);
    expect(accepts({ memo: transaction })).toBe(false);
    expect(matchesPayment([], owner, memo)).toBe(false);
    expect(matchesPayment([row, row], owner, memo)).toBe(false);
    expect(
        matchesPayment(
            [row, { args: { ...args, memo: transaction } }],
            owner,
            memo
        )
    ).toBe(true);
});

test("Manage opens the game wallet once and refreshes an existing wallet without funding or charging", async () => {
    const signer = {
        address: owner,
        once: jest.fn(),
        addFunds: jest.fn(),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const connectEmbedded = jest.fn(async () => signer);
    const { visit, api, view } = checkout({ connectEmbedded });
    api.balance.mockResolvedValueOnce(0n);
    const opening = visit.manage();
    visit.manage();
    await opening;
    expect(view()).toMatchObject({
        open: true,
        owner,
        embedded: true,
        balance: 0n,
    });
    expect(view().funding).toBeFalsy();
    visit.close();
    await visit.manage();
    await flush();
    expect(view().balance).toBe(CAP);
    expect(connectEmbedded).toHaveBeenCalledTimes(1);
    expect(api.balance).toHaveBeenCalledTimes(2);
    for (const action of [
        signer.once,
        signer.sendCashout,
        signer.addFunds,
        api.connect,
        api.fund,
        api.once,
    ])
        expect(action).not.toHaveBeenCalled();
});

test("a slow returning payer gets a retry and a late read cannot replace the newer balance", async () => {
    const { api, visit, ask, signer, view } = await embeddedVisit();
    visit.close();
    let done: (balance: bigint) => void;
    api.balance.mockImplementationOnce(
        () => new Promise((resolve) => (done = resolve))
    );
    ask();
    await flush();
    expect(view().balanceStatus).toBe("loading");
    expect(view().balance).toBeUndefined();
    jest.advanceTimersByTime(10_000);
    expect(view().balanceStatus).toBe("failed");
    await visit.checkAllowance(CAP);
    expect(view().allowanceCheck).toBeUndefined();
    api.balance.mockResolvedValueOnce(0n);
    await visit.refresh();
    expect(view().balanceStatus).toBeUndefined();
    expect(view().balance).toBe(0n);
    done(CAP);
    await flush();
    expect(view().balance).toBe(0n);
    expect(signer.once).not.toHaveBeenCalled();
    expect(api.connect).not.toHaveBeenCalled();
});

test("a previously submitted drink never leaves its pre-payment balance in the next checkout", async () => {
    const { api, visit, ask, signer, view } = await embeddedVisit();
    api.verify.mockImplementationOnce(stalled);
    const payment = visit.confirm(false);
    await flush();
    expect(view().balance).toBeUndefined();
    visit.stop();
    await payment;
    visit.close();
    api.balance.mockResolvedValueOnce(19_000n);
    ask();
    await flush();
    expect(view()).toMatchObject({
        open: true,
        checking: false,
        balance: 19_000n,
    });
    expect(signer.once).toHaveBeenCalledTimes(1);
});

test("a failed or malformed balance can be retried without changing the signer or granting a limit", async () => {
    const { api, visit, ask, signer, view } = await embeddedVisit();
    visit.close();
    api.balance
        .mockRejectedValueOnce(Error("offline"))
        .mockResolvedValueOnce(-1n);
    ask();
    await flush();
    expect(view().balanceStatus).toBe("failed");
    expect(view().balance).toBeUndefined();
    await visit.refresh();
    expect(view().balanceStatus).toBe("failed");
    expect(view().balance).toBeUndefined();
    await visit.refresh();
    expect(view()).toMatchObject({ owner, balance: CAP, embedded: true });
    expect(view().balanceStatus).toBeUndefined();
    expect(view().grant).toBeUndefined();
    expect(signer.once).not.toHaveBeenCalled();
});

test("only explicit Manage or retry can start a wallet session, even if a game loaded the checkout", async () => {
    const connectEmbedded = jest.fn().mockRejectedValue(Error("account"));
    const { visit, ask, view } = checkout({ connectEmbedded });
    await visit.resume();
    ask();
    await flush();
    expect(connectEmbedded).not.toHaveBeenCalled();
    visit.close();
    await visit.manage();
    expect(view().message).toMatch(/game wallet/);
    await visit.resume();
    visit.manage();
    expect(connectEmbedded).toHaveBeenCalledTimes(1);
    await visit.init();
    expect(connectEmbedded).toHaveBeenCalledTimes(2);
});

test("closing Manage before checkout loads cancels the wallet request", async () => {
    const connectEmbedded = jest.fn();
    const { visit, ask, view } = checkout({ connectEmbedded });
    const opening = visit.manage();
    visit.close();
    ask();
    await opening;
    await flush();
    expect(view()).toMatchObject({ buying: true, ready: true });
    expect(connectEmbedded).not.toHaveBeenCalled();
});

test("closing embedded sign-in clears the portal and a cancelled balance read drops the signer", async () => {
    const signer = {
        address: owner,
        once: jest.fn(),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const connectEmbedded = jest
        .fn(async () => signer)
        .mockImplementationOnce(stalled);
    const { api, view, visit } = checkout({ connectEmbedded });
    const login = visit.manage();
    await flush();
    expect(connectEmbedded).toHaveBeenCalledTimes(1);
    expect(view().connectingEmbedded).toBe(true);
    visit.close();
    await login;
    expect(view().connectingEmbedded).toBe(false);
    api.balance.mockImplementationOnce(stalled);
    const balance = visit.manage();
    await flush();
    expect(view().embedded).toBe(true);
    visit.stop();
    await balance;
    expect(signer.dispose).toHaveBeenCalledTimes(1);
    expect(view().owner).toBeUndefined();
    expect(view().embedded).toBe(false);
    expect(api.once).not.toHaveBeenCalled();
});

test("reload after an interrupted payment requires an activity check before another order", async () => {
    const storage = new Map();
    const fallback = Object.getOwnPropertyDescriptor(
        globalThis,
        "sessionStorage"
    );
    Object.defineProperty(globalThis, "sessionStorage", {
        configurable: true,
        value: {
            setItem: (key, value) => storage.set(key, value),
            removeItem: (key) => storage.delete(key),
            getItem: (key) => storage.get(key),
        },
    });
    try {
        const first = checkout();
        first.ask();
        await flush();
        first.api.once.mockImplementationOnce(stalled);
        const payment = first.visit.confirm(false);
        first.visit.dispose();
        await payment;
        const second = checkout();
        const order = second.ask();
        await flush();
        expect(second.view().checking).toBe(true);
        expect(second.api.once).not.toHaveBeenCalled();
        second.visit.dismissUnconfirmed();
        expect(storage.size).toBe(0);
        expect(order).not.toHaveBeenCalled();
        expect(second.view().buying).toBe(true);
        expect(second.api.once).not.toHaveBeenCalled();
    } finally {
        if (fallback)
            Object.defineProperty(globalThis, "sessionStorage", fallback);
        else Reflect.deleteProperty(globalThis, "sessionStorage");
    }
});

test("a slow deposit outlives the idle timer, returns to a fresh review and never buys", async () => {
    const { visit, api, view } = checkout();
    const finish = jest.fn(),
        keepOpen = jest.fn();
    visit.suggest({
        action: "buy",
        product: "lemonade",
        request: "order",
        finish,
        keepOpen,
    });
    await flush();
    await visit.connect();
    jest.advanceTimersByTime(110000);
    const count = keepOpen.mock.calls.length;
    let done: () => void;
    api.fund.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                done = resolve;
            })
    );
    const opening = visit.fund();
    jest.advanceTimersByTime(60000);
    expect(finish).not.toHaveBeenCalled();
    expect(view().open).toBe(true);
    expect(keepOpen.mock.calls.length).toBeGreaterThan(count);
    done();
    await opening;
    visit.back();
    expect(view()).toMatchObject({ buying: true, funding: false, open: true });
    jest.advanceTimersByTime(120001);
    expect(finish).toHaveBeenCalledWith({ ok: false, reason: "cancelled" });
    expect(api.once).not.toHaveBeenCalled();
});

test("background refresh cannot change a later screen, compete with a manual read or touch the game", async () => {
    const { ask, visit, api, view } = checkout();
    const finish = ask();
    await flush();
    await visit.connect();
    let done: (balance: bigint) => void;
    api.balance.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                done = resolve;
            })
    );
    visit.peekBalance();
    visit.peekBalance();
    expect(api.balance).toHaveBeenCalledTimes(2);
    expect(view().busy).toBeUndefined();
    visit.back();
    done(CAP * 2n);
    await flush();
    expect(view().balance).toBe(CAP);
    visit.peekBalance();
    expect(api.balance).toHaveBeenCalledTimes(2);
    expect(finish).not.toHaveBeenCalled();
    expect(api.once).not.toHaveBeenCalled();
});

test("a Privy game wallet receives at its own address and never opens a Tempo account deposit", async () => {
    const signer = {
        address: owner,
        once: jest.fn(),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const { visit, view, api } = checkout({
        connectEmbedded: async () => signer,
    });
    await visit.manage();
    await visit.connect();
    expect(view()).toMatchObject({ owner, funding: true, embedded: true });
    await visit.fund();
    expect(api.fund).not.toHaveBeenCalled();
    expect(api.connect).not.toHaveBeenCalled();
});

test.each(["blur", "cancelled", "slow", "focus", "activation"])(
    "automatic requests cannot sign after the original interaction goes stale (%s)",
    async (reason) => {
        const focused = jest.fn(() => true);
        const { visit, ask, api, view } = checkout({ autoPayFocused: focused });
        ask();
        await flush();
        await visit.confirm(true);
        next();
        let check: () => boolean;
        let reject: (error: Error) => void;
        api.spend.mockImplementationOnce((...args: unknown[]) => {
            check = args[2] as () => boolean;
            return new Promise<never>((_, fail) => {
                reject = fail;
            });
        });
        const result = ask();
        expect(check()).toBe(true);
        if (reason === "blur") visit.invalidateAuto();
        if (reason === "cancelled") visit.cancel("2");
        if (reason === "slow") jest.advanceTimersByTime(5001);
        if (reason === "focus") focused.mockReturnValue(false);
        if (reason === "activation") activation.isActive = false;
        expect(check()).toBe(false);
        reject(Object.assign(Error("expired"), { notSubmitted: true }));
        await flush();
        expect(view().needsReview).toBe(false);
        expect(view().grant.remaining).toBe(CAP - PRICE - 400n);
        expect(api.verify).toHaveBeenCalledTimes(1);
        expect(result).not.toHaveBeenCalledWith({ ok: true });
    }
);

test("explicit reviews still work after a focus loss and high fees do not burn an allowance", async () => {
    const { visit, ask, api, view } = checkout({ autoPayFocused: () => false });
    ask();
    await flush();
    await visit.confirm(true);
    next();
    ask();
    expect(view().open).toBe(true);
    api.spend.mockRejectedValueOnce(
        Object.assign(Error("fee"), { notSubmitted: true })
    );
    await visit.confirm(false);
    expect(view().message).toContain("0.5¢");
    expect(view().grant.remaining).toBe(CAP - PRICE - 400n);
    expect(view().checking).toBe(false);
    expect(api.once).not.toHaveBeenCalled();
    expect(api.verify).toHaveBeenCalledTimes(1);
});

test("a signed-in player can look up an interrupted receipt after reload without reordering", async () => {
    const prior = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    const memory = new Map<string, string>();
    Object.defineProperty(globalThis, "sessionStorage", {
        configurable: true,
        value: {
            getItem: (key: string) => memory.get(key) ?? null,
            setItem: (key: string, value: string) => memory.set(key, value),
            removeItem: (key: string) => memory.delete(key),
        },
    });
    try {
        const account = "player-1";
        const initial = checkout({ account });
        initial.ask();
        await flush();
        initial.api.verify.mockImplementationOnce(stalled);
        const paying = initial.visit.confirm(false);
        await flush();
        const [original, originalMemo] = initial.api.verify.mock
            .calls[0] as unknown[];
        expect(original).toEqual(payment);
        initial.visit.dispose();
        await paying;
        expect(memory.size).toBe(1);
        const other = checkout({ account: "player-2" });
        other.visit.manage();
        await flush();
        expect(other.view().checking).toBe(false);
        expect(other.view().receipt).toBeUndefined();
        other.visit.dispose();
        const { visit, ask, api, view } = checkout({ account });
        expect(view().needsReview).toBe(true);
        api.verify.mockResolvedValueOnce(false);
        await visit.resume();
        expect(view().open).toBe(false);
        expect(view().needsReview).toBe(true);
        expect(memory.size).toBe(1);
        const newOrder = ask();
        expect(view()).toMatchObject({ checking: true, receipt: transaction });
        await flush();
        expect(api.verify).toHaveBeenLastCalledWith(
            payment,
            originalMemo,
            expect.anything()
        );
        expect(view()).toMatchObject({
            open: true,
            buying: true,
            checking: false,
            needsReview: false,
        });
        expect(view().owner).toBeUndefined();
        expect(newOrder).not.toHaveBeenCalled();
        expect(memory.size).toBe(0);
        expect(api.spend).not.toHaveBeenCalled();
        expect(api.once).not.toHaveBeenCalled();
        visit.close();
        ask();
        expect(view().buying).toBe(true);
        expect(view().checking).toBe(false);
    } finally {
        if (prior) Object.defineProperty(globalThis, "sessionStorage", prior);
        else Reflect.deleteProperty(globalThis, "sessionStorage");
    }
});

test.each(["lapsed", "reverted"])(
    "a payment from before the page was reloaded that never happened (%s) needs no review",
    async (never) => {
        const prior = Object.getOwnPropertyDescriptor(
            globalThis,
            "sessionStorage"
        );
        const memory = new Map<string, string>();
        Object.defineProperty(globalThis, "sessionStorage", {
            configurable: true,
            value: {
                getItem: (key: string) => memory.get(key) ?? null,
                setItem: (key: string, value: string) => memory.set(key, value),
                removeItem: (key: string) => memory.delete(key),
            },
        });
        try {
            const first = checkout({ account: "player" });
            first.ask();
            await flush();
            const expires = clock() + 30;
            first.api.once.mockResolvedValueOnce({ ...payment, expires });
            first.api.verify.mockImplementationOnce(stalled);
            const paying = first.visit.confirm(false);
            await flush();
            first.visit.dispose();
            await paying;
            const { visit, ask, api, view } = checkout({ account: "player" });
            expect(view().needsReview).toBe(true);
            // A look that doesn't get through settles nothing.
            api.verify.mockRejectedValueOnce(Error("network"));
            await visit.resume();
            expect(view().needsReview).toBe(true);
            api.verify.mockRejectedValueOnce(Error(never));
            await visit.resume();
            expect(api.verify).toHaveBeenLastCalledWith(
                { ...payment, expires },
                expect.stringMatching(/^0x[0-9a-f]{64}$/),
                expect.anything()
            );
            expect(view()).toMatchObject({ open: false, needsReview: false });
            expect(memory.size).toBe(0);
            ask();
            expect(view().checking).toBe(false);
        } finally {
            if (prior)
                Object.defineProperty(globalThis, "sessionStorage", prior);
            else Reflect.deleteProperty(globalThis, "sessionStorage");
        }
    }
);

test.each([
    { code: "invalid_client" },
    { code: "invalid_request", reason: "invalid_redirect_uri" },
])(
    "a definite registration rejection never leaves a payment guard (%j)",
    async (error) => {
        const { api, visit, ask, view } = checkout();
        api.once.mockRejectedValueOnce(error);
        ask();
        await flush();
        await visit.confirm(false);
        expect(view()).toMatchObject({
            needsReview: false,
            checking: false,
            buying: true,
            open: true,
        });
        expect(view().message).toContain("No payment was submitted");
        expect(api.verify).not.toHaveBeenCalled();
        visit.close();
        ask();
        expect(view().checking).toBe(false);
    }
);
test("one automatic receipt retry serves only the live request and never repays", async () => {
    const { api, visit, ask, view } = checkout();
    api.verify.mockResolvedValueOnce(false);
    const order = ask();
    await flush();
    const paying = visit.confirm(false);
    await flush();
    expect(view().checking).toBe(false);
    jest.advanceTimersByTime(2600);
    await paying;
    expect(api.verify).toHaveBeenCalledTimes(2);
    expect(api.once).toHaveBeenCalledTimes(1);
    expect(order).toHaveBeenCalledWith({ ok: true });
    expect(view().open).toBe(false);
});
test("Privy runs on intent only, funds the verified signer, and never falls back to a Tempo popup", async () => {
    const signer = {
        address: owner,
        addFunds: jest.fn(async () => {}),
        once: jest.fn(async () => payment),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const connectEmbedded = jest.fn(async () => signer);
    const { api, visit, ask, view } = checkout({ connectEmbedded });
    api.balance.mockResolvedValueOnce(0n).mockResolvedValueOnce(0n);
    const order = ask();
    await flush();
    expect(connectEmbedded).not.toHaveBeenCalled();
    await visit.chooseEmbedded();
    expect(view()).toMatchObject({
        owner,
        embedded: true,
        funding: true,
        embeddedFunding: true,
        balance: 0n,
    });
    expect(signer.addFunds).not.toHaveBeenCalled();
    await visit.addEmbeddedFunds();
    await visit.addEmbeddedFunds();
    expect(signer.addFunds).toHaveBeenCalledTimes(1);
    expect(view()).toMatchObject({ balance: 0n, deposit: "received" });
    await visit.refresh();
    expect(view().balance).toBe(CAP);
    visit.back();
    expect(signer.once).not.toHaveBeenCalled();
    signer.once.mockRejectedValueOnce(
        Object.assign(Error("fee"), { notSubmitted: true })
    );
    await visit.confirm(false);
    expect(view().message).toMatch(/network fee is too high/);
    expect(view().needsReview).toBe(false);
    await visit.confirm(false);
    expect(api.verify).toHaveBeenCalledTimes(1);
    expect(order).toHaveBeenCalledWith({ ok: true });
    for (const fn of [
        api.connect,
        api.fund,
        api.once,
        api.authorize,
        api.spend,
    ])
        expect(fn).not.toHaveBeenCalled();
});

test("Privy distinguishes a failed signature from a lost broadcast response and refreshes on the next drink", async () => {
    const signer = {
        address: owner,
        once: jest
            .fn()
            .mockRejectedValueOnce(Error("signature"))
            .mockImplementationOnce(async (_memo, _signal, beforeBroadcast) => {
                beforeBroadcast(payment);
                throw Error("unreachable");
            }),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const { api, visit, ask, view } = checkout({
        connectEmbedded: async () => signer,
    });
    const order = ask();
    await flush();
    await visit.chooseEmbedded();
    await visit.confirm(false);
    expect(view().needsReview).toBe(false);
    expect(api.verify).not.toHaveBeenCalled();
    await visit.confirm(false);
    expect(order).toHaveBeenCalledWith({ ok: true });
    expect(api.verify).toHaveBeenCalledWith(
        payment,
        signer.once.mock.calls[1][0],
        expect.anything(),
        expect.any(Function)
    );
    api.balance.mockResolvedValueOnce(0n);
    ask();
    await flush();
    expect(view().balance).toBe(0n);
    expect(signer.once).toHaveBeenCalledTimes(2);
    expect(api.once).not.toHaveBeenCalled();
});

test.each(["wallet-setup", "wallet-link"])(
    "%s cannot fall back to a wallet picker, funding or payment",
    async (issue) => {
        const connectEmbedded = jest.fn().mockRejectedValue(Error(issue));
        const { visit, view, ask, api } = checkout({ connectEmbedded });
        const finish = ask();
        await flush();
        await visit.chooseEmbedded(true);
        expect(view()).toMatchObject({
            open: true,
            connectingEmbedded: false,
            walletIssue: issue,
            busy: undefined,
        });
        await visit.connect();
        await visit.confirm(false);
        await visit.confirm(true);
        expect(connectEmbedded).toHaveBeenCalledTimes(1);
        for (const fn of [
            api.connect,
            api.once,
            api.fund,
            api.authorize,
            api.spend,
        ])
            expect(fn).not.toHaveBeenCalled();
        visit.close();
        expect(finish).toHaveBeenCalledWith({ ok: false, reason: "cancelled" });
        expect(view().walletIssue).toBeUndefined();
    }
);

test.each([false, true])(
    "an older sign-in is asked to confirm, then carries on (funding: %s)",
    async (funding) => {
        const signer = {
            address: owner,
            addFunds: jest.fn(),
            once: jest.fn(async () => payment),
            sendCashout: jest.fn(),
            dispose: jest.fn(),
        };
        const connectEmbedded = jest
            .fn(async () => signer)
            .mockRejectedValueOnce(Error("preview-login"));
        const { visit, view, ask, api } = checkout({ connectEmbedded });
        api.balance.mockResolvedValue(BigInt(1_000_000));
        visit.confirmed();
        expect(connectEmbedded).not.toHaveBeenCalled();
        if (funding) {
            ask();
            await flush();
            await visit.chooseEmbedded(true);
        } else {
            visit.manage();
            await flush();
        }
        expect(view()).toMatchObject({
            open: true,
            confirming: funding ? "funding" : "wallet",
            connectingEmbedded: false,
            message: undefined,
            busy: undefined,
        });
        await visit.confirmed();
        expect(view()).toMatchObject({
            owner,
            embedded: true,
            confirming: undefined,
        });
        expect(!!view().funding).toBe(funding);
        expect(connectEmbedded).toHaveBeenCalledTimes(2);
    }
);

test("a signed-in visit cannot switch to direct Tempo while waiting for its game wallet or after a failed connection", async () => {
    const signer = {
        address: owner,
        once: jest.fn(async () => payment),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const connectEmbedded = jest
        .fn(async () => signer)
        .mockRejectedValueOnce(Error("account"));
    const { visit, view, ask, api } = checkout({ connectEmbedded });
    ask();
    expect(view().embeddedAvailable).toBe(true);
    await flush();
    await visit.confirm(false);
    await visit.chooseEmbedded();
    expect(view().owner).toBeUndefined();
    await visit.checkAllowance();
    await visit.confirm(true);
    await visit.confirm(false);
    expect(view().allowanceCheck).toBeUndefined();
    await visit.connect();
    expect(connectEmbedded).toHaveBeenCalledTimes(2);
    expect(view()).toMatchObject({ embedded: true, owner, funding: true });
    visit.close();
    visit.manage();
    await flush();
    visit.disconnect();
    expect(view()).toMatchObject({ embedded: true, owner });
    expect(signer.dispose).not.toHaveBeenCalled();
    for (const fn of [
        api.connect,
        api.fund,
        api.authorize,
        api.spend,
        api.once,
        signer.once,
    ])
        expect(fn).not.toHaveBeenCalled();
});
