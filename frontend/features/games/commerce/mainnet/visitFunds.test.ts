/** @jest-environment node */
import { UNTIL_REMOVED, visitFunds } from "./visitFunds";

const owner = "0x" + "11".repeat(20);
const cap = 3_000_000n;
const now = 1_900_000_000;
type State = { remaining: bigint; credit: bigint; paused: boolean };

function remembered(saved: Partial<State> = {}) {
    const checkpoint = {
        current: jest.fn(() => true),
        replace: jest.fn(async (_state: State | "hold" | "remove") => {}),
        detach: jest.fn(),
    };
    const failed = jest.fn();
    const changed = jest.fn();
    const funds = visitFunds(owner, cap, UNTIL_REMOVED, changed, {
        checkpoint,
        remaining: cap,
        credit: 0n,
        paused: false,
        ...saved,
        failed,
    });
    return { funds, checkpoint, failed, changed };
}

test("a limit kept in this page only takes back what never left the wallet", () => {
    const changed = jest.fn();
    const funds = visitFunds(owner, cap, now + 900, changed);
    const hold = funds.reserve(25_000n, now);
    expect(funds.remaining()).toBe(cap - 25_000n);
    expect(hold.cancel()).toBe(true);
    expect(hold.cancel()).toBe(false);
    expect(hold(0n)).toBe(false);
    expect(funds.pending()).toBe(false);
    expect(funds.remaining()).toBe(cap);
    expect(changed.mock.calls).toEqual([[cap - 25_000n], [cap]]);
    const spent = funds.reserve(25_000n, now);
    expect(spent(20_410n)).toBe(true);
    expect(spent.cancel()).toBe(false);
    expect(funds.remaining()).toBe(cap - 20_410n);
});

test("taking back a payment saves the limit as it was, prepaid ETH included", async () => {
    const { funds, checkpoint, failed } = remembered({ credit: 500n });
    const hold = funds.reserve(25_000n, now, 400n);
    expect(funds.credit()).toBe(100n);
    await funds.beforeSign();
    expect(hold.cancel()).toBe(true);
    await funds.flush();
    expect(checkpoint.replace.mock.calls).toEqual([
        ["hold"],
        [{ remaining: cap, credit: 500n, paused: false }],
    ]);
    expect(failed).not.toHaveBeenCalled();
    // The next payment takes its own hold.
    funds.reserve(25_000n, now);
    await funds.beforeSign();
    expect(checkpoint.replace).toHaveBeenLastCalledWith("hold");
});

test("a payment given up before its hold was asked for has nothing to save", async () => {
    const { funds, checkpoint } = remembered();
    expect(funds.reserve(25_000n, now).cancel()).toBe(true);
    await funds.flush();
    expect(checkpoint.replace).not.toHaveBeenCalled();
    expect(funds.remaining()).toBe(cap);
});

/** The server's next answer comes when the test gives it. */
function asking({ checkpoint }: ReturnType<typeof remembered>) {
    let reply: { ok(): void; no(reason: string): void };
    checkpoint.replace.mockImplementationOnce(
        () =>
            new Promise<void>((ok, fail) => {
                reply = { ok, no: (reason) => fail(Error(reason)) };
            })
    );
    return { ok: () => reply.ok(), no: (reason: string) => reply.no(reason) };
}

test("a payment called off while its hold is on its way goes back once that is answered", async () => {
    const limit = remembered({ credit: 500n });
    const { funds, checkpoint, failed, changed } = limit;
    const server = asking(limit);
    const hold = funds.reserve(25_000n, now, 400n);
    const holding = funds.beforeSign();
    await Promise.resolve();
    expect(hold.cancel()).toBe(true);
    expect(hold.cancel()).toBe(false);
    expect(hold(0n)).toBe(false);
    // Nothing else is paid from the limit until the server has answered.
    expect(funds.pending()).toBe(true);
    expect(funds.returning()).toBe(true);
    expect(funds.reserve(25_000n, now)).toBeUndefined();
    const quiet = jest.fn();
    const flushed = funds.flush().then(quiet);
    await new Promise((resolve) => setImmediate(resolve));
    expect(quiet).not.toHaveBeenCalled();
    server.ok();
    // The payment it was for can't be signed any more.
    await expect(holding).rejects.toThrow("limit");
    await flushed;
    expect(funds.pending()).toBe(false);
    expect(funds.returning()).toBe(false);
    expect(funds.remaining()).toBe(cap);
    expect(checkpoint.replace.mock.calls).toEqual([
        ["hold"],
        [{ remaining: cap, credit: 500n, paused: false }],
    ]);
    expect(changed).toHaveBeenLastCalledWith(cap);
    expect(failed).not.toHaveBeenCalled();
});

test("a hold that nobody answered signs nothing and keeps the limit", async () => {
    const { funds, checkpoint, failed } = remembered();
    checkpoint.replace.mockRejectedValueOnce(Error("storage"));
    const hold = funds.reserve(25_000n, now);
    await expect(funds.beforeSign()).rejects.toThrow("unavailable");
    expect(checkpoint.detach).not.toHaveBeenCalled();
    // The server may have taken it all the same, so what is left is saved.
    expect(hold.cancel()).toBe(true);
    await funds.flush();
    expect(checkpoint.replace).toHaveBeenLastCalledWith({
        remaining: cap,
        credit: 0n,
        paused: false,
    });
    expect(funds.remaining()).toBe(cap);
    expect(failed).not.toHaveBeenCalled();
    funds.reserve(25_000n, now);
    await funds.beforeSign();
    expect(checkpoint.replace).toHaveBeenLastCalledWith("hold");
});

test("the limit outlives a hold and a save that nobody answered, not a save after a purchase", async () => {
    const { funds, checkpoint, failed } = remembered();
    checkpoint.replace
        .mockRejectedValueOnce(Error("storage"))
        .mockRejectedValueOnce(Error("storage"));
    const hold = funds.reserve(25_000n, now);
    await expect(funds.beforeSign()).rejects.toThrow("unavailable");
    hold.cancel();
    await funds.flush();
    expect(failed).not.toHaveBeenCalled();
    expect(funds.active(now)).toBe(true);
    const spent = funds.reserve(25_000n, now);
    await funds.beforeSign();
    checkpoint.replace.mockRejectedValueOnce(Error("storage"));
    expect(spent(20_410n)).toBe(true);
    await funds.flush();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(funds.active(now)).toBe(false);
});

test("a payment called off before its hold leaves never asks for one", async () => {
    const limit = remembered();
    const { funds, checkpoint } = limit;
    const server = asking(limit);
    // The limit's last save is still on its way, and the hold waits for it.
    funds.pause(false);
    const hold = funds.reserve(25_000n, now);
    const holding = funds.beforeSign();
    expect(hold.cancel()).toBe(true);
    expect(funds.pending()).toBe(true);
    server.ok();
    await expect(holding).rejects.toThrow("limit");
    expect(funds.remaining()).toBe(cap);
    expect(funds.pending()).toBe(false);
    expect(checkpoint.replace).not.toHaveBeenCalledWith("hold");
});

test("a refused hold or a removed limit leaves nothing to take back", async () => {
    const refused = remembered();
    refused.checkpoint.replace.mockRejectedValueOnce(Error("stale"));
    const first = refused.funds.reserve(25_000n, now);
    await expect(refused.funds.beforeSign()).rejects.toThrow("stale");
    expect(first.cancel()).toBe(false);
    expect(refused.checkpoint.detach).toHaveBeenCalledTimes(1);
    const removed = remembered();
    const second = removed.funds.reserve(25_000n, now);
    removed.funds.revoke();
    expect(second.cancel()).toBe(false);
    expect(removed.checkpoint.replace.mock.calls).toEqual([["remove"]]);
});

test("a hold refused after its payment was called off ends the limit", async () => {
    const limit = remembered();
    const { funds, checkpoint, failed } = limit;
    const server = asking(limit);
    const hold = funds.reserve(25_000n, now);
    const holding = funds.beforeSign();
    await Promise.resolve();
    expect(hold.cancel()).toBe(true);
    expect(failed).not.toHaveBeenCalled();
    server.no("busy");
    await expect(holding).rejects.toThrow("busy");
    expect(failed).toHaveBeenCalledTimes(1);
    expect(checkpoint.detach).toHaveBeenCalledTimes(1);
    expect(checkpoint.replace.mock.calls).toEqual([["hold"]]);
    expect(funds.active(now)).toBe(false);
});
