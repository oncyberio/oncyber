/** @jest-environment node */
import origins from "../commerce/mainnet/origins.json";
import { OUSD, MAX_CAP, RECIPIENT } from "../commerce/mainnet/terms";
import { getPrivyFunding, isPrivyFunding, swapTerms } from "./privySwap";
const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
const raw = globalThis.fetch;
const page = Object.getOwnPropertyDescriptor(globalThis, "window");
const url = Object.getOwnPropertyDescriptor(globalThis, "location");
const owner = "0x" + "11".repeat(20);
const account = "primary";
const at = 1_900_000_000;
const need = 500_000_000_000_000n;
const spot = 1_000_000n;
const call = jest.fn();
const signal = new AbortController().signal;
const ask = (max = 3_000_000n) =>
    getPrivyFunding(account, owner, need, spot, max, signal);
const data = {
    owner,
    units: "1020000",
    estimated: String(need + 10n),
    minimum: String(need),
    gas: "751",
    gasAsset: "OUSD",
    expires: at + 45,
};
function reply(changes = {}, status = 200) {
    call.mockResolvedValueOnce({
        status,
        ok: status === 200,
        json: async () => ({ ...data, ...changes }),
    });
}
beforeEach(() => {
    Object.defineProperty(globalThis, "crypto", {
        value: { randomUUID: () => "0aab77c2-2634-4d69-b4d4-b7e3a38fd35e" },
        configurable: true,
    });
    jest.useFakeTimers();
    jest.setSystemTime(at * 1000);
    Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { top: null },
    });
    Object.assign(window, { top: window });
    Object.defineProperty(globalThis, "location", {
        configurable: true,
        value: { origin: origins.preview },
    });
    globalThis.fetch = call.mockReset();
});
afterEach(() => {
    jest.useRealTimers();
    if (originalCrypto)
        Object.defineProperty(globalThis, "crypto", originalCrypto);
    else Reflect.deleteProperty(globalThis, "crypto");
    globalThis.fetch = raw;
    if (page) Object.defineProperty(globalThis, "window", page);
    else Reflect.deleteProperty(globalThis, "window");
    if (url) Object.defineProperty(globalThis, "location", url);
    else Reflect.deleteProperty(globalThis, "location");
});
test("the requested swap fixes the amount sold and has no client-selected route or calls", () => {
    expect(swapTerms(owner, 1_012_345n)).toEqual({
        source: { caip2: "eip155:4217", asset_address: OUSD.toLowerCase() },
        destination: {
            caip2: "eip155:1",
            asset_address: "native",
            destination_address: owner,
        },
        base_amount: "1012345",
        amount_type: "exact_input",
        slippage_bps: 50,
    });
    for (const payer of [OUSD, RECIPIENT, "", "0x" + "00".repeat(20)])
        expect(() => swapTerms(payer, 1n)).toThrow();
    for (const n of [0n, -1n, MAX_CAP + 1n])
        expect(() => swapTerms(owner, n)).toThrow();
});
test("only a fresh original reviewed quote can be submitted by the preview", async () => {
    reply();
    const q = await ask();
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith(
        "/api/commerce/embedded",
        expect.objectContaining({
            method: "POST",
            cache: "no-store",
            credentials: "same-origin",
            mode: "same-origin",
            redirect: "error",
            body: JSON.stringify({
                action: "swapQuote",
                account,
                units: "1020000",
            }),
        })
    );
    expect(q).toMatchObject({
        owner,
        recipient: owner,
        units: 1_020_000n,
        fee: 5_000n,
        output: need,
        estimated: need + 10n,
    });
    expect(Object.isFrozen(q)).toBe(true);
    expect(isPrivyFunding(q)).toBe(true);
    expect(isPrivyFunding({ ...q })).toBe(false);
    jest.advanceTimersByTime(45000);
    expect(isPrivyFunding(q)).toBe(false);
});
test("one reprice covers a shortfall without automatically making a swap", async () => {
    reply({
        minimum: String(need - need / 100n),
        estimated: String(need - need / 100n),
    });
    reply({ units: "1032304", gas: undefined, gasAsset: undefined });
    const q = await ask();
    expect(call).toHaveBeenCalledTimes(2);
    expect(q.units).toBe(1_032_304n);
    expect(q.fee).toBe(5_000n);
});
test.each([
    { owner: RECIPIENT },
    { units: "1019999" },
    { minimum: "0" },
    { estimated: String(need * 2n) },
    { estimated: "1" },
    { estimated: "1.1" },
    { gasAsset: "ETH" },
    { gas: "-1" },
    { gas: "50001" },
    { gas: undefined },
    { expires: at + 3 },
    { expires: at + 90 },
])("rejects a malformed or unsafe quote %j", async (changes) => {
    reply(changes);
    await expect(ask()).rejects.toThrow();
    expect(call).toHaveBeenCalledTimes(1);
});
test.each([403, 404, 422, 424, 429, 502, 503])(
    "a provider error %i cannot switch to another provider",
    async (status) => {
        reply({}, status);
        await expect(ask()).rejects.toThrow();
        expect(call).toHaveBeenCalledTimes(1);
    }
);
test.each([
    [406, "swap-gas"],
    [424, "swap-permission"],
    [502, "swap-denied"],
    [503, "swap-unavailable"],
] as const)("distinguishes quote failure %i", async (status, reason) => {
    reply({}, status);
    await expect(ask()).rejects.toThrow(reason);
});
test("includes the fee reserve inside the limit even for a small estimate", async () => {
    reply();
    await expect(ask(1_020_751n)).rejects.toThrow("limit");
    reply({ gasAsset: "USD" });
    await expect(ask(1_024_999n)).rejects.toThrow("limit");
    reply({ gasAsset: "USD" });
    await expect(ask(1_025_000n)).resolves.toMatchObject({ fee: 5_000n });
    reply({ gas: "5600" });
    await expect(ask(1_025_600n)).resolves.toMatchObject({ fee: 5_600n });
});
test("rejects frames, other origins, expired signals and invalid sizes before network access", async () => {
    await expect(ask(0n)).rejects.toThrow();
    const stop = new AbortController();
    stop.abort();
    await expect(
        getPrivyFunding(account, owner, need, spot, MAX_CAP, stop.signal)
    ).rejects.toThrow();
    Object.assign(window, { top: {} });
    await expect(ask()).rejects.toThrow();
    Object.assign(window, { top: window });
    Object.assign(location, { origin: origins.production });
    await expect(ask()).rejects.toThrow();
    expect(call).not.toHaveBeenCalled();
});
