/** @jest-environment node */
import { CAP, MIN_CAP, CAP_STEP } from "./terms";
import { localScreen, type ScreenInput } from "./screen";
import type { State } from "./visit";
import type { TempoProvider } from "./terms";

const ordinary: ScreenInput = {
    action: "cashout",
    units: 123456n,
    fee: 50n,
    balance: 2_000_000n,
    newDestination: false,
};
const allowance: ScreenInput = { action: "allowance", units: CAP };
const flag = process.env.NEXT_PUBLIC_GAME_TEMPO_SCREEN;
const previousFetch = globalThis.fetch;
const request = jest.fn();
function client(enabled = true): typeof import("./screen") {
    process.env.NEXT_PUBLIC_GAME_TEMPO_SCREEN = enabled ? "1" : "";
    let api: typeof import("./screen");
    jest.isolateModules(() => {
        api = require("./screen");
    });
    return api;
}
beforeEach(() => {
    globalThis.fetch = request;
});
afterEach(() => {
    request.mockReset();
    globalThis.fetch = previousFetch;
    if (flag === undefined) delete process.env.NEXT_PUBLIC_GAME_TEMPO_SCREEN;
    else process.env.NEXT_PUBLIC_GAME_TEMPO_SCREEN = flag;
    jest.useRealTimers();
});

test("rules block invalid amounts, overdrafts and changed grant terms", () => {
    expect(localScreen(ordinary)).toBe("standard");
    expect(localScreen(allowance)).toBe("standard");
    for (let units = MIN_CAP; units <= CAP; units += CAP_STEP)
        expect(localScreen({ ...allowance, units })).toBe("standard");
    for (const units of [MIN_CAP - CAP_STEP, MIN_CAP + 1n, CAP + CAP_STEP])
        expect(localScreen({ ...allowance, units })).toBe("block");
    expect(localScreen({ ...allowance, units: CAP + 1n })).toBe("block");
    expect(localScreen({ ...allowance, units: 1n })).toBe("block");
    for (const fields of [
        { units: 0n },
        { units: -1n },
        { fee: -1n },
        { units: 1n << 256n },
        { balance: ordinary.units },
    ]) {
        expect(localScreen({ ...ordinary, ...fields })).toBe("block");
    }
});
test("sweeps, uncertain quotes and unusual cashouts always need review", () => {
    expect(localScreen({ ...ordinary, action: "sweep" })).toBe("review");
    for (const extra of [
        { newDestination: true },
        { newDestination: undefined },
        { fee: undefined },
        { fee: 13_000n },
        { balance: 200_000n },
        { units: 100_000_000n, balance: 1_000_000_000n },
    ]) {
        expect(localScreen({ ...ordinary, ...extra })).toBe("review");
    }
});
test("a disabled screen and blocked inputs make no requests", async () => {
    const signal = new AbortController().signal;
    expect(await client(false).screenTransferDetails(ordinary, signal)).toEqual(
        { source: "rules", decision: "standard" }
    );
    expect(
        await client().screenTransfer({ ...ordinary, units: 0n }, signal)
    ).toBe("block");
    expect(request).not.toHaveBeenCalled();
});

test("rapid limit changes cancel earlier checks and only the latest verdict can authorize", async () => {
    process.env.NEXT_PUBLIC_GAME_TEMPO_SCREEN = "1";
    let controller: typeof import("./visit");
    jest.isolateModules(() => {
        controller = require("./visit");
    });
    let state: State;
    const authorize = jest.fn();
    const visit = controller.mainnetVisit(
        async () =>
            ({ authorize, forget: jest.fn() } as unknown as TempoProvider),
        () => true,
        (s) => {
            state = s;
        }
    );
    const response = (decision: string) => ({
        ok: true,
        json: async () => ({ source: "ai", decision }),
    });
    try {
        visit.suggest({
            action: "buy",
            product: "lemonade",
            request: "1",
            finish: jest.fn(),
        });
        for (let i = 0; i < 12; i++) await Promise.resolve();
        let finish: (result: unknown) => void;
        request.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                })
        );
        const first = visit.checkAllowance(MIN_CAP);
        expect(state.busy).toBeUndefined();
        expect(state.allowanceCap).toBe(MIN_CAP);
        expect(state.allowanceCheck).toBeUndefined();
        await visit.confirm(true, MIN_CAP);
        request.mockResolvedValueOnce(response("block"));
        await visit.checkAllowance(CAP);
        expect(request.mock.calls[0][1].signal.aborted).toBe(true);
        finish(response("standard"));
        await first;
        expect(state).toMatchObject({
            allowanceCap: CAP,
            allowanceCheck: "block",
        });
        await visit.confirm(true, CAP);
        await visit.confirm(true, MIN_CAP);
        request.mockImplementationOnce(() => new Promise(() => {}));
        const pending = visit.checkAllowance(MIN_CAP);
        visit.cancelAllowanceCheck();
        await pending;
        expect(request.mock.calls[2][1].signal.aborted).toBe(true);
        expect(state.allowanceCheck).toBeUndefined();
        expect(state.allowanceCap).toBeUndefined();
        request.mockResolvedValueOnce(response("standard"));
        await visit.checkAllowance(MIN_CAP);
        await visit.confirm(true, CAP);
        expect(authorize).not.toHaveBeenCalled();
        authorize.mockRejectedValueOnce(Error("cancelled"));
        await visit.confirm(true, MIN_CAP);
        expect(authorize).toHaveBeenCalledWith(
            expect.anything(),
            undefined,
            MIN_CAP
        );
        expect(state.allowanceCheck).toBeUndefined();
    } finally {
        visit.dispose();
    }
});
test("AI may raise but never lower the local risk level and only receives categorical facts", async () => {
    const { screenTransfer } = client();
    const signal = new AbortController().signal;
    const userFields = {
        ...ordinary,
        newDestination: true,
        address: "private",
        message: "private",
    };
    for (const decision of ["standard", "block"]) {
        request.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ source: "ai", decision }),
        });
        expect(await screenTransfer(userFields, signal)).toBe(
            decision === "block" ? "block" : "review"
        );
    }
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("/api/commerce/screen");
    expect(init).toMatchObject({
        credentials: "same-origin",
        mode: "same-origin",
        redirect: "error",
        method: "POST",
    });
    expect(JSON.parse(init.body)).toEqual({
        action: "cashout",
        large: false,
        newDestination: true,
        largeShare: false,
        highFee: false,
        missingQuote: false,
    });
});
test("guests use local checks, invalid or failed model responses fail closed", async () => {
    const { screenTransferDetails } = client();
    const signal = new AbortController().signal;
    request.mockResolvedValueOnce({ status: 401 });
    expect(await screenTransferDetails(ordinary, signal)).toEqual({
        source: "rules",
        decision: "standard",
    });
    request
        .mockResolvedValueOnce({
            ok: true,
            json: async () => ({ source: "ai", decision: "other" }),
        })
        .mockResolvedValueOnce({ status: 429 })
        .mockRejectedValueOnce(Error("network"));
    for (let i = 0; i < 3; i++)
        expect(await screenTransferDetails(ordinary, signal)).toEqual({
            source: "unavailable",
            decision: "block",
        });
});
test("timeout is distinct from the owner cancelling a request", async () => {
    jest.useFakeTimers();
    const { screenTransferDetails } = client(),
        controller = new AbortController();
    request.mockImplementation(() => new Promise(() => {}));
    const timed = screenTransferDetails(ordinary, controller.signal);
    jest.advanceTimersByTime(3501);
    expect(await timed).toEqual({ source: "unavailable", decision: "block" });
    expect(request.mock.calls[0][1].signal.aborted).toBe(true);
    const stopped = screenTransferDetails(ordinary, controller.signal);
    controller.abort();
    await expect(stopped).rejects.toMatchObject({ name: "AbortError" });
    expect(request.mock.calls[1][1].signal.aborted).toBe(true);
});
