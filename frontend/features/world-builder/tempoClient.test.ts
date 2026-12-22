/** @jest-environment node */
import { randomUUID } from "crypto";
import { CHAIN, OUSD, PACKS, splitCredits, type CreditOrder } from "./credits";
import { prepareTempo, connectTempo, fundTempo, payTempo } from "./tempoClient";
import { builderOrigin } from "@features/games/commerce/mainnet/builderOrigin";

// The isolated package is optional. Mock either the installed package
// or its public export names, as in dev-commerce's tempoClient.test.ts.
function plugin(name: string, exports: object) {
    let path: string;
    try {
        path = require.resolve(name, {
            paths: [__dirname + "/../games/commerce/mainnet/sdk"],
        });
    } catch {
        return jest.doMock(name, () => exports, { virtual: true });
    }
    jest.doMock(path, () => exports);
}
const signIn = jest.fn(),
    fund = jest.fn(),
    pay = jest.fn();
const create = jest.fn(() => ({
    dialog: { signIn },
    funding: { open: fund },
    pay,
}));
const memory = jest.fn(() => ({}));
const dialog = jest.fn(() => ({}));
const funding = jest.fn(() => ({}));
plugin("accounts/lite", { Accounts: { create }, Store: { memory } });
plugin("accounts/plugins/dialog", { dialog });
plugin("accounts/plugins/funding", { funding });
const origin = "https://builder.test";
const payer = "0x" + "a".repeat(40);
const recipient = "0x" + "b".repeat(40);
const transaction = "0x" + "c".repeat(64);
const order: CreditOrder = {
    origin,
    payer,
    recipient,
    id: "one",
    createdAt: 1,
    startBlock: 100,
    memo: "0x" + "1".repeat(64),
    cents: 500,
    ...splitCredits(500),
};
const page = { location: { origin }, top: {} };
const key = ["NEXT_PUBLIC", "WORLD_BUILDER_TEMPO_ORIGIN"].join("_");
const originalEnv = process.env;
const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
const signal = new AbortController().signal;
beforeAll(() => {
    process.env = { ...originalEnv, [key]: origin };
    Object.assign(page, { top: page });
    Object.defineProperty(globalThis, "window", {
        value: page,
        configurable: true,
    });
    Object.defineProperty(globalThis, "crypto", {
        value: { randomUUID },
        configurable: true,
    });
});
afterAll(() => {
    process.env = originalEnv;
    Reflect.deleteProperty(globalThis, "window");
    if (originalCrypto)
        Object.defineProperty(globalThis, "crypto", originalCrypto);
    else Reflect.deleteProperty(globalThis, "crypto");
});

test("the configured HTTPS origin and top-level page are mandatory", async () => {
    for (const value of [
        undefined,
        "",
        "http://builder.test",
        origin + "/",
        origin + "?x=123",
        "https://user@builder.test",
    ])
        expect(builderOrigin(value)).toBe("");
    expect(builderOrigin(origin)).toBe(origin);
    await expect(prepareTempo(origin + ".other")).rejects.toThrow();
    page.top = {};
    await expect(prepareTempo(origin)).rejects.toThrow();
    page.top = page;
    delete process.env[key];
    await expect(prepareTempo(origin)).rejects.toThrow();
    process.env[key] = origin;
    expect(create).not.toHaveBeenCalled();
});

test("warming loads one memory-only popup client and signs nothing", async () => {
    await Promise.all([prepareTempo(origin), prepareTempo(origin)]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
        clientId: origin + "/tempo-client.json",
        redirectUri: origin + "/",
        chain: CHAIN,
        scope: "",
        accessKey: false,
        store: memory.mock.results[0].value,
        plugins: [dialog.mock.results[0].value, funding.mock.results[0].value],
    });
    expect(dialog).toHaveBeenCalledWith({ mode: "popup" });
    expect(signIn).not.toHaveBeenCalled();
    expect(fund).not.toHaveBeenCalled();
    expect(pay).not.toHaveBeenCalled();
});

test("explicit sign-in requests no key, and a deposit never pays the merchant", async () => {
    await prepareTempo(origin);
    signIn
        .mockResolvedValueOnce({ address: payer, accessKey: {} })
        .mockResolvedValueOnce({ address: payer });
    await expect(connectTempo(origin, signal)).rejects.toThrow();
    expect(await connectTempo(origin, signal)).toBe(payer);
    expect(signIn).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "popup", accessKey: false, signal })
    );
    fund.mockResolvedValueOnce({ status: "closed" });
    await fundTempo(origin, payer, 100, signal);
    expect(fund).toHaveBeenCalledWith({
        mode: "popup",
        address: payer,
        chainId: CHAIN,
        amount: "1.00",
        token: OUSD,
        signal,
    });
    expect(pay).not.toHaveBeenCalled();
});

test("rejects modified terms, aborted actions and previous payment hashes", async () => {
    await prepareTempo(origin);
    pay.mockClear();
    for (const patch of [
        { origin: origin + ".other" },
        { hash: transaction },
        { cents: 101 },
        { memo: "0x" },
        { recipient: payer },
        { recipient: OUSD },
        { payer: "0x" + "0".repeat(40) },
        { feeMicros: 0 },
        { creditMicros: 0 },
    ]) {
        await expect(
            payTempo(origin, { ...order, ...patch }, signal)
        ).rejects.toThrow();
    }
    const stopped = new AbortController();
    stopped.abort();
    await expect(payTempo(origin, order, stopped.signal)).rejects.toThrow();
    expect(pay).not.toHaveBeenCalled();
});

test.each([...PACKS])(
    "a %i-cent purchase returns only the hash for server verification",
    async (cents) => {
        await prepareTempo(origin);
        pay.mockResolvedValueOnce({ address: payer, transaction });
        const result = await payTempo(
            origin,
            { ...order, cents, ...splitCredits(cents) },
            signal
        );
        expect(result).toBe(transaction);
        expect(pay).toHaveBeenLastCalledWith({
            mode: "popup",
            chainId: 4217,
            token: OUSD,
            account: payer,
            to: recipient,
            amount: (cents / 100).toFixed(2),
            memo: order.memo,
            note: "Oncyber · World builder AI credits",
            signal,
        });
    }
);

test("mismatched account or missing hash never counts as a submitted purchase", async () => {
    await prepareTempo(origin);
    pay.mockResolvedValueOnce({
        address: recipient,
        transaction,
    }).mockResolvedValueOnce({ address: payer });
    await expect(payTempo(origin, order, signal)).rejects.toThrow();
    await expect(payTempo(origin, order, signal)).rejects.toThrow();
});
