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

test("a hold still on its way to the server can't be taken back", async () => {
    const { funds, checkpoint } = remembered();
    let answer: () => void;
    checkpoint.replace.mockImplementationOnce(
        () => new Promise<void>((done) => (answer = done))
    );
    const hold = funds.reserve(25_000n, now);
    const holding = funds.beforeSign();
    await Promise.resolve();
    expect(hold.cancel()).toBe(false);
    expect(funds.pending()).toBe(true);
    answer();
    await holding;
    expect(hold.cancel()).toBe(true);
    expect(funds.remaining()).toBe(cap);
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
