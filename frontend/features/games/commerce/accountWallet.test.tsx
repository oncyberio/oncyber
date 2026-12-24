/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { balanceChanged, useAccountWallet } from "./accountWallet";

jest.mock("@env", () => ({
    nodeEnv: { GAME_COMMERCE: true, TEMPO_MAINNET: true },
}));
jest.mock("./mainnet/terms", () => ({
    ...jest.requireActual("./mainnet/terms"),
    ORIGIN: globalThis.location.origin,
}));

const host = document.createElement("div");
const request = jest.fn();
const original = globalThis.fetch;
const previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
const response = (units: string, account = "player") => ({
    ok: true,
    json: async () => ({ account, units }),
});
let root: ReturnType<typeof createRoot>;
function Preview({ account }: { account?: string }) {
    const preview = useAccountWallet(account, false);
    if (!preview) return null;
    return (
        <button onClick={preview.refresh}>
            {preview.failed ? "Retry" : preview.amount ?? "Loading"}
        </button>
    );
}
async function render(header?: string, checkout?: string) {
    await act(async () => {
        root.render(
            <>
                <Preview account={header} />
                <Preview account={checkout} />
            </>
        );
    });
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(host);
    globalThis.fetch = request.mockReset();
});
afterEach(() => {
    act(() => root.unmount());
    jest.useRealTimers();
    globalThis.fetch = original;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
});

test("checkout reuses the signed-in header read, including in-flight refreshes and exact zero", async () => {
    let resolve;
    request.mockReturnValueOnce(new Promise((done) => (resolve = done)));
    await render("player");
    await render("player", "player");
    expect(host.textContent).toBe("LoadingLoading");
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => resolve(response("4080000")));
    expect(host.textContent).toBe("$4.08$4.08");
    await render("player");
    await render("player", "player");
    expect(request).toHaveBeenCalledTimes(1);
    request.mockResolvedValueOnce(response("0"));
    await act(async () => balanceChanged());
    expect(host.textContent).toBe("$0.00$0.00");
    expect(request).toHaveBeenCalledTimes(2);
});

test("losing the last subscriber clears the profile read, and other users get independent results", async () => {
    request
        .mockResolvedValueOnce(response("4080000"))
        .mockResolvedValueOnce(response("30000", "other"));
    await render("player", "other");
    expect(host.textContent).toBe("$4.08$0.03");
    await render(undefined, "other");
    request.mockResolvedValueOnce(response("1230000"));
    await render("player", "other");
    expect(host.textContent).toBe("$1.23$0.03");
    expect(request).toHaveBeenCalledTimes(3);
});

test("a shared read times out and retries without reviving an old balance", async () => {
    jest.useFakeTimers();
    let resolve;
    request.mockReturnValueOnce(new Promise((done) => (resolve = done)));
    await render("player", "player");
    act(() => jest.advanceTimersByTime(12000));
    expect(host.textContent).toBe("RetryRetry");
    let next;
    request.mockReturnValueOnce(new Promise((done) => (next = done)));
    await act(async () => host.querySelector("button").click());
    expect(host.textContent).toBe("LoadingLoading");
    await act(async () => next(response("250000")));
    expect(host.textContent).toBe("$0.25$0.25");
    await act(async () => resolve(response("4080000")));
    expect(host.textContent).toBe("$0.25$0.25");
    expect(request).toHaveBeenCalledTimes(2);
});
