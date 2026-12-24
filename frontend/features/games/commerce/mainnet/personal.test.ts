/** @jest-environment jsdom */
import { proofFields, type CashoutQuote, type PersonalWallet } from "./cashout";
import {
    beginTransfer,
    clearTransfer,
    readTransfer,
    submitted,
} from "./journal";
import { localScreen, screenTransfer, screenTransferDetails } from "./screen";
import { MAX_FEE, MIN_EXCESS, SWEEP_CAP } from "./sweep";
import { CAP, LIFETIME } from "./terms";
import { mainnetVisit, type State } from "./visit";

// Keep the controller, visit, storage and local policy real. No RPC, model,
// injected wallet or spending permissions are needed to run these tests.
jest.mock("./screen", () => ({
    ...jest.requireActual("./screen"),
    screeningEnabled: true,
    screenTransferDetails: jest.fn(),
    screenTransfer: jest.fn(),
}));
const screen = screenTransferDetails as jest.MockedFunction<
    typeof screenTransferDetails
>;
const screenGrant = screenTransfer as jest.MockedFunction<
    typeof screenTransfer
>;
const owner = "0x" + "12".repeat(20);
const to = "0x" + "34".repeat(20);
const payment = { address: owner, transaction: "0x" + "56".repeat(32) };
const amount = 200_000n,
    keep = 1_000_000n;
const now = () => Math.floor(Date.now() / 1000);
const dispose: (() => void)[] = [];

beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(document, "hasFocus").mockReturnValue(true);
    Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: { request: async (_name, _options, work) => work({}) },
    });
    screen.mockReset().mockImplementation(async (input) => ({
        decision: localScreen(input),
        source: "rules" as const,
    }));
    screenGrant.mockReset();
});
afterEach(() => {
    dispose.splice(0).forEach((close) => close());
    localStorage.clear();
    Reflect.deleteProperty(navigator, "locks");
    jest.restoreAllMocks();
    jest.useRealTimers();
});

async function advance(ms = 20000) {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 30; i++) await Promise.resolve();
}

function provider() {
    const wallet = {
        ...proofFields(owner, to, "0x" + "ab".repeat(32), now()),
        signature: "0x" + "cd".repeat(65),
    };
    let serial = 0;
    const cashout = {
        link: jest.fn(async () => wallet),
        validate: jest.fn(
            async (from: string, w: PersonalWallet) =>
                from === owner && w.signature === wallet.signature
        ),
        quote: jest.fn(
            async (
                from: string,
                w: PersonalWallet,
                units: bigint | "max"
            ): Promise<CashoutQuote> => ({
                owner: from,
                to: w.address,
                units: units === "max" ? keep - MAX_FEE : units,
                fee: MAX_FEE,
                expires: now() + 60,
                memo: "0x" + (++serial).toString(16).padStart(64, "0"),
            })
        ),
        consume: jest.fn(),
        send: jest.fn(async () => payment),
        verify: jest.fn(async () => true),
    };
    const sweep = {
        start: jest.fn(async (w: PersonalWallet, floor: bigint) => ({
            owner,
            to: w.address,
            keep: floor,
            remaining: SWEEP_CAP,
            expires: now() + LIFETIME,
        })),
        send: jest.fn(async (_quote: CashoutQuote) => payment),
        revoke: jest.fn(async () => {}),
        forget: jest.fn(),
    };
    return {
        cashout,
        sweep,
        balance: jest.fn(async () => keep),
        connect: jest.fn(async () => owner),
        once: jest.fn(),
        spend: jest.fn(),
        verify: jest.fn(),
        authorize: jest.fn(),
        remaining: jest.fn(),
        fund: jest.fn(),
        forget: jest.fn(),
        revoke: jest.fn(),
    };
}

async function connected(api = provider(), gameVisit = true) {
    let state: State = { open: false };
    const visit = mainnetVisit(
        async () => api,
        () => true,
        (s) => {
            state = s;
        },
        { gameVisit }
    );
    dispose.push(visit.dispose);
    await visit.init();
    visit.manage();
    await visit.connect(false);
    const order = () =>
        visit.suggest({
            request: "drink",
            action: "buy",
            product: "lemonade",
            finish: jest.fn(),
        });
    return { api, visit, personal: visit.personal, view: () => state, order };
}

async function linked(gameVisit = true) {
    const ctx = await connected(provider(), gameVisit);
    ctx.personal.start();
    await ctx.personal.link();
    expect(ctx.view().personal.stage).toBe("amount");
    return ctx;
}

test("reviewing a linked destination transfers nothing until a separate confirmation", async () => {
    const { api, personal, view } = await linked();
    await personal.review(amount);
    const { quote } = view().personal;
    expect(view().personal).toMatchObject({
        stage: "review",
        caution: true,
        screened: false,
    });
    expect(screen).toHaveBeenCalledWith(
        {
            action: "cashout",
            units: amount,
            fee: MAX_FEE,
            balance: keep,
            newDestination: true,
        },
        expect.anything()
    );
    expect(api.cashout.send).not.toHaveBeenCalled();
    expect(readTransfer(owner)).toBeUndefined();
    await Promise.all([personal.send(), personal.send()]);
    expect(api.cashout.send).toHaveBeenCalledTimes(1);
    expect(api.cashout.send).toHaveBeenCalledWith(quote, expect.anything());
    expect(api.cashout.verify).toHaveBeenCalledWith(
        quote,
        payment,
        expect.anything()
    );
    expect(view().personal.record).toMatchObject({
        status: "verified",
        payment,
        quote,
        auto: false,
    });
    expect(api.once).not.toHaveBeenCalled();
    expect(api.spend).not.toHaveBeenCalled();
});

test("reload validates the linked wallet, then checks a late receipt without replaying the payment", async () => {
    const { api, personal, visit, view } = await linked();
    api.cashout.verify.mockResolvedValueOnce(false);
    await personal.review(amount);
    await personal.send();
    expect(view().personal.record.status).toBe("pending");
    visit.dispose();
    await advance(61000);
    const next = await connected(api);
    expect(api.cashout.validate).toHaveBeenCalledWith(
        owner,
        expect.objectContaining({ address: to })
    );
    next.personal.start();
    expect(next.view().personal.stage).toBe("activity");
    await next.personal.send();
    await next.personal.check();
    expect(next.view().personal.record.status).toBe("verified");
    expect(api.cashout.link).toHaveBeenCalledTimes(1);
    expect(api.cashout.send).toHaveBeenCalledTimes(1);
    expect(api.cashout.verify).toHaveBeenCalledTimes(2);
    next.visit.back();
    expect(next.view().personal.stage).toBeUndefined();
    expect(next.view().personal.quote).toBeUndefined();
});

test("a rejected stored proof requires a new link before a quote", async () => {
    const { api, visit } = await linked();
    visit.dispose();
    api.cashout.validate.mockResolvedValueOnce(false);
    const next = await connected(api);
    next.personal.start();
    expect(next.view().personal.stage).toBe("link");
    await next.personal.review(amount);
    expect(api.cashout.quote).not.toHaveBeenCalled();
});

test("an expired review cannot send or leave a pre-send marker", async () => {
    const { api, personal, view } = await linked();
    await personal.review(amount);
    await advance(61000);
    await personal.send();
    expect(view().message).toMatch(/expired/i);
    expect(view().personal.stage).toBe("amount");
    expect(view().personal.quote).toBeUndefined();
    expect(api.cashout.send).not.toHaveBeenCalled();
    expect(readTransfer(owner)).toBeUndefined();
});

test("a lost provider response stays in activity until explicitly acknowledged", async () => {
    const { api, personal, view } = await linked();
    api.cashout.send.mockRejectedValueOnce(Error("offline"));
    await personal.review(amount);
    await personal.send();
    await personal.acknowledge();
    personal.start();
    expect(view().personal.stage).toBe("activity");
    expect(readTransfer(owner).status).toBe("sending");
    await personal.send();
    await personal.check();
    expect(api.cashout.send).toHaveBeenCalledTimes(1);
    expect(api.cashout.verify).not.toHaveBeenCalled();
    await advance(120001);
    expect(readTransfer(owner).status).toBe("sending");
    await personal.acknowledge();
    expect(readTransfer(owner)).toBeUndefined();
    expect(view().personal.stage).toBeUndefined();
    await personal.send();
    expect(api.cashout.send).toHaveBeenCalledTimes(1);
});

test("a game order cannot initiate wallet actions or an unscreened allowance", async () => {
    const { api, personal, visit, view, order } = await linked();
    visit.close();
    order();
    expect(view().buying).toBe(true);
    personal.start();
    personal.keep();
    await personal.review(amount);
    await personal.send();
    await personal.enable();
    expect(screen).not.toHaveBeenCalled();
    expect(api.cashout.quote).not.toHaveBeenCalled();
    expect(api.cashout.send).not.toHaveBeenCalled();
    expect(api.sweep.start).not.toHaveBeenCalled();
    await visit.confirm(true);
    screenGrant.mockResolvedValueOnce("block");
    await visit.checkAllowance();
    expect(screenGrant).toHaveBeenCalledWith(
        { action: "allowance", units: CAP, balance: keep },
        expect.anything()
    );
    await visit.confirm(true);
    expect(api.authorize).not.toHaveBeenCalled();
    expect(api.spend).not.toHaveBeenCalled();
});

test.each(["ai", "unavailable"] as const)(
    "a blocked screen (%s) prevents both direct and automatic sends",
    async (source) => {
        const { api, personal, view } = await linked();
        screen.mockResolvedValue({ decision: "block", source });
        await personal.review(amount);
        expect(view().message).toMatch(
            source === "ai" ? /blocked/i : /unavailable/i
        );
        await personal.send();
        personal.keep();
        await personal.review(keep);
        expect(view().personal.stage).not.toBe("consent");
        await personal.enable();
        expect(api.cashout.send).not.toHaveBeenCalled();
        expect(api.sweep.start).not.toHaveBeenCalled();
    }
);

async function consent() {
    const ctx = await linked();
    const { personal, api, view } = ctx;
    personal.keep();
    await personal.review(keep);
    expect(screen).toHaveBeenCalledWith(
        { action: "sweep", units: SWEEP_CAP, newDestination: true },
        expect.anything()
    );
    expect(view().personal).toMatchObject({
        stage: "consent",
        keep,
        caution: true,
    });
    expect(api.sweep.start).not.toHaveBeenCalled();
    return ctx;
}

test("an approved sweep honors the floor, minimum excess and total cap including fees", async () => {
    const { api, visit, personal, view } = await consent();
    await personal.enable();
    expect(api.sweep.start).toHaveBeenCalledWith(
        expect.objectContaining({ address: to }),
        keep,
        expect.anything()
    );
    expect(api.authorize).not.toHaveBeenCalled();
    visit.close();
    api.balance.mockResolvedValue(keep + MIN_EXCESS + MAX_FEE - 1n);
    await advance();
    expect(api.sweep.send).not.toHaveBeenCalled();
    api.balance.mockResolvedValue(keep + amount + MAX_FEE);
    await advance();
    expect(api.sweep.send.mock.calls[0][0]).toMatchObject({
        owner,
        to,
        units: amount,
    });
    const remaining = SWEEP_CAP - amount - MAX_FEE;
    expect(view().personal.sweep.remaining).toBe(remaining);
    api.balance.mockResolvedValue(keep + SWEEP_CAP * 2n);
    await advance();
    expect(api.sweep.send.mock.calls[1][0].units).toBe(remaining - MAX_FEE);
    expect(readTransfer(owner)).toMatchObject({
        status: "verified",
        auto: true,
    });
    expect(view().personal.sweep).toBeUndefined();
    await advance();
    expect(api.sweep.send).toHaveBeenCalledTimes(2);
    expect(api.cashout.send).not.toHaveBeenCalled();
});

test.each(["cap", "floor", "expiry"])(
    "a sweep grant with a mismatched %s is discarded",
    async (problem) => {
        const { api, personal, view } = await consent();
        api.sweep.start.mockResolvedValueOnce({
            owner,
            to,
            remaining: SWEEP_CAP + (problem === "cap" ? 1n : 0n),
            keep: keep - (problem === "floor" ? 1n : 0n),
            expires: now() + LIFETIME + (problem === "expiry" ? 1 : 0),
        });
        await personal.enable();
        expect(api.sweep.forget).toHaveBeenCalled();
        expect(view().personal.sweep).toBeUndefined();
        expect(api.sweep.send).not.toHaveBeenCalled();
    }
);

test("automatic transfers pause during an order and stop when the permission expires", async () => {
    const { api, personal, visit, view, order } = await consent();
    api.sweep.start.mockResolvedValueOnce({
        owner,
        to,
        remaining: SWEEP_CAP,
        keep,
        expires: now() + 39,
    });
    await personal.enable();
    visit.close();
    api.balance.mockResolvedValue(keep + SWEEP_CAP);
    order();
    await advance();
    expect(api.cashout.quote).not.toHaveBeenCalled();
    visit.close();
    await advance();
    expect(view().personal.sweep).toBeUndefined();
    expect(api.sweep.send).not.toHaveBeenCalled();
});

test("explicit stop revokes the separate permission and cancels future checks", async () => {
    const { api, personal, visit, view } = await consent();
    await personal.enable();
    await personal.disable();
    visit.close();
    api.balance.mockResolvedValue(keep + SWEEP_CAP);
    await advance();
    expect(api.sweep.revoke).toHaveBeenCalledTimes(1);
    expect(api.revoke).not.toHaveBeenCalled();
    expect(view().personal.sweep).toBeUndefined();
    expect(api.sweep.send).not.toHaveBeenCalled();
});

test("an unconfirmed automatic transfer stops the sweep without sending twice", async () => {
    const { api, personal, visit, view } = await consent();
    await personal.enable();
    api.balance.mockResolvedValue(keep + amount + MAX_FEE);
    api.cashout.verify.mockResolvedValueOnce(false);
    visit.close();
    await advance();
    expect(readTransfer(owner)).toMatchObject({
        status: "pending",
        auto: true,
    });
    expect(view().personal.sweep).toBeUndefined();
    await advance();
    expect(api.sweep.send).toHaveBeenCalledTimes(1);
});

test("a restored proof is still a new destination until a payment is verified", async () => {
    const { api, visit } = await linked();
    visit.dispose();
    const next = await connected(api);
    next.personal.start();
    screen.mockResolvedValueOnce({ decision: "review", source: "ai" });
    await next.personal.review(amount);
    expect(screen).toHaveBeenCalledWith(
        expect.objectContaining({ newDestination: true }),
        expect.anything()
    );
    expect(next.view().personal).toMatchObject({
        stage: "review",
        caution: true,
        screened: true,
    });
    expect(api.cashout.send).not.toHaveBeenCalled();
});

test("a hung popup cannot trap the sidebar, even when it ignores cancellation", async () => {
    const { api, personal, visit, view } = await linked();
    let finish: (value: typeof payment) => void;
    const stalled = new Promise<typeof payment>((resolve) => {
        finish = resolve;
    });
    api.cashout.send.mockReturnValueOnce(stalled);
    await personal.review(amount);
    const sending = personal.send();
    await advance(0);
    expect(readTransfer(owner).status).toBe("sending");
    await advance(120001);
    await sending;
    expect(personal.busy()).toBe(false);
    visit.close();
    expect(view().open).toBe(false);
    finish(payment);
    await advance(0);
    expect(readTransfer(owner)).toMatchObject({ status: "pending", payment });
    expect(view().open).toBe(false);
    expect(api.cashout.verify).not.toHaveBeenCalled();
    expect(api.cashout.send).toHaveBeenCalledTimes(1);
});

test.each(["outside a game", "without Web Locks"])(
    "the controller refuses automatic permission %s",
    async (mode) => {
        const { api, personal, view } = await linked(mode !== "outside a game");
        if (mode === "without Web Locks")
            Reflect.deleteProperty(navigator, "locks");
        personal.keep();
        await personal.review(keep);
        expect(view().personal.stage).not.toBe("consent");
        await personal.enable();
        expect(api.sweep.start).not.toHaveBeenCalled();
    }
);

test("closing a review before screening completes cannot populate a subsequent order", async () => {
    const { api, personal, visit, view, order } = await linked();
    let finish: () => void;
    screen.mockReturnValueOnce(
        new Promise((resolve) => {
            finish = () => resolve({ source: "ai", decision: "review" });
        })
    );
    const review = personal.review(amount);
    await advance(0);
    expect(screen).toHaveBeenCalledTimes(1);
    visit.close();
    order();
    finish();
    await review;
    await advance(0);
    expect(view().buying).toBe(true);
    expect(view().personal.quote).toBeUndefined();
    await personal.send();
    expect(api.cashout.send).not.toHaveBeenCalled();
});

test("refresh is available only after expiry and a new quote requires another confirmation", async () => {
    const { api, personal, view } = await linked();
    await personal.review(amount);
    const first = view().personal.quote;
    await personal.review("max");
    expect(api.cashout.quote).toHaveBeenCalledTimes(1);
    await advance(61000);
    await personal.review(amount);
    expect(screen).toHaveBeenCalledTimes(2);
    expect(view().personal.stage).toBe("review");
    const replacement = view().personal.quote;
    expect(replacement.memo).not.toBe(first.memo);
    expect(replacement.expires).toBeGreaterThan(first.expires);
    expect(api.cashout.send).not.toHaveBeenCalled();
    expect(readTransfer(owner)).toBeUndefined();
    await advance(61000);
    api.cashout.quote.mockRejectedValueOnce(Error("funds"));
    await personal.review(amount);
    expect(view().personal.stage).toBe("amount");
    expect(view().personal.quote).toBeUndefined();
    await personal.send();
    expect(api.cashout.send).not.toHaveBeenCalled();
});

test("an expired proof during review returns to link without creating a transfer", async () => {
    const { api, personal, view } = await linked();
    await personal.review(amount);
    await advance(30 * 86400 * 1000);
    await personal.send();
    expect(view().personal.stage).toBe("link");
    expect(view().personal.wallet).toBeUndefined();
    expect(view().personal.quote).toBeUndefined();
    expect(api.cashout.send).not.toHaveBeenCalled();
    expect(readTransfer(owner)).toBeUndefined();
});

test("a rejected quote proof can be relinked and a later unlink invalidates the review", async () => {
    const { api, personal, view } = await linked();
    api.cashout.quote.mockRejectedValueOnce(Error("proof"));
    await personal.review(amount);
    expect(view().personal.stage).toBe("link");
    await personal.link();
    await personal.review(amount);
    expect(view().personal.stage).toBe("review");
    localStorage.clear();
    await personal.send();
    expect(view().personal.stage).toBe("link");
    expect(api.cashout.send).not.toHaveBeenCalled();
});

test("a conflicting tab takes priority over a new send and a stale dismissal cannot erase it", async () => {
    const { api, personal, view } = await linked();
    await personal.review(amount);
    const first = { ...view().personal.quote, memo: "0x" + "cc".repeat(32) };
    beginTransfer(first, false);
    await personal.send();
    expect(view().personal.stage).toBe("activity");
    expect(api.cashout.send).not.toHaveBeenCalled();
    clearTransfer(first);
    const replacement = { ...first, memo: "0x" + "dd".repeat(32) };
    beginTransfer(replacement, false);
    await advance(120001);
    await personal.acknowledge();
    expect(readTransfer(owner).quote.memo).toBe(replacement.memo);
    expect(view().personal.record.quote.memo).toBe(replacement.memo);
    submitted(replacement, payment);
    await personal.acknowledge();
    expect(view().personal.record.status).toBe("pending");
    await personal.check();
    expect(view().personal.record.status).toBe("verified");
    expect(api.cashout.send).not.toHaveBeenCalled();
});

test("a cancelled or timed-out receipt check never holds a lock or resends", async () => {
    const { api, personal, view, visit } = await linked();
    let held = false;
    Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: {
            request: async (_name, _opts, work) => {
                if (held) throw Error("busy");
                held = true;
                try {
                    return await work({});
                } finally {
                    held = false;
                }
            },
        },
    });
    const hung = () => new Promise<boolean>(() => {});
    api.cashout.verify
        .mockImplementationOnce(hung)
        .mockImplementationOnce(hung);
    await personal.review(amount);
    const sending = personal.send();
    await advance(0);
    expect(view().personal.record.status).toBe("pending");
    expect(held).toBe(false);
    visit.stop();
    await sending;
    const checking = personal.check();
    await advance(30001);
    await checking;
    expect(view().busy).toBeUndefined();
    expect(view().personal.stage).toBe("activity");
    expect(view().personal.record.status).toBe("pending");
    visit.back();
    personal.start();
    await personal.check();
    expect(view().personal.record.status).toBe("verified");
    expect(api.cashout.send).toHaveBeenCalledTimes(1);
});

test("a hung automatic receipt stops the plan and leaves the transfer available to check", async () => {
    const { api, visit, personal, view } = await consent();
    await personal.enable();
    api.balance.mockResolvedValue(keep + amount + MAX_FEE);
    api.cashout.verify.mockReturnValueOnce(new Promise(() => {}));
    visit.close();
    await advance();
    await advance(35001);
    expect(view().personal.sweep).toBeUndefined();
    expect(personal.busy()).toBe(false);
    await advance();
    visit.manage();
    personal.start();
    expect(view().personal.stage).toBe("activity");
    await personal.check();
    expect(readTransfer(owner).status).toBe("verified");
    expect(api.sweep.send).toHaveBeenCalledTimes(1);
});

test("a late revoke after Stop waiting cannot remove a later plan", async () => {
    const { api, visit, personal, view } = await consent();
    await personal.enable();
    let finish: () => void;
    api.sweep.revoke.mockReturnValueOnce(
        new Promise((resolve) => {
            finish = resolve;
        })
    );
    const stopping = personal.disable();
    visit.stop();
    await stopping;
    expect(view().personal.sweep).toBeUndefined();
    personal.keep();
    await personal.review(keep + 1n);
    await personal.enable();
    const calls = api.sweep.forget.mock.calls.length;
    finish();
    await advance(0);
    expect(view().personal.sweep.keep).toBe(keep + 1n);
    expect(api.sweep.forget).toHaveBeenCalledTimes(calls);
});

test("a late permission from a reset visit cannot replace or remove the next plan", async () => {
    const { api, visit, personal, view } = await consent();
    let finish: () => void;
    api.sweep.start.mockReturnValueOnce(
        new Promise((resolve) => {
            finish = () =>
                resolve({
                    owner,
                    to,
                    keep,
                    remaining: SWEEP_CAP,
                    expires: now() + LIFETIME,
                });
        })
    );
    const enabling = personal.enable();
    visit.reset();
    await enabling;
    await visit.init();
    visit.manage();
    await visit.connect(false);
    personal.keep();
    await personal.review(keep + 1n);
    await personal.enable();
    const calls = api.sweep.forget.mock.calls.length;
    finish();
    await advance(0);
    expect(view().personal.sweep.keep).toBe(keep + 1n);
    expect(api.sweep.forget).toHaveBeenCalledTimes(calls);
    expect(api.sweep.send).not.toHaveBeenCalled();
});

test("Back edits a cash-out or keep amount and discards the old authorization", async () => {
    const { visit, personal, api, view } = await linked();
    await personal.review(amount);
    visit.back();
    expect(view().personal.stage).toBe("amount");
    expect(view().personal.quote).toBeUndefined();
    await personal.send();
    expect(api.cashout.send).not.toHaveBeenCalled();
    visit.back();
    personal.keep();
    await personal.review(keep);
    visit.back();
    expect(view().personal.stage).toBe("keep");
    expect(view().personal.keep).toBeUndefined();
    await personal.enable();
    expect(api.sweep.start).not.toHaveBeenCalled();
});

test("a blocked payment popup returns to the amount without a phantom transfer", async () => {
    const { personal, api, view } = await linked();
    await personal.review(amount);
    api.cashout.send.mockRejectedValueOnce(
        Object.assign(Error(), { name: "Actions.account.BlockedError" })
    );
    await personal.send();
    expect(view().personal.record).toBeUndefined();
    expect(view().personal.stage).toBe("amount");
    expect(view().message).toMatch(/pop-ups/);
    await personal.review(amount);
    expect(view().personal.stage).toBe("review");
    expect(api.cashout.send).toHaveBeenCalledTimes(1);
});
