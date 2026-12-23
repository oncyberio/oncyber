/** @jest-environment node */
import {
    CAP,
    CAP_STEP,
    CHAIN,
    isValidCap,
    MAX_CAP,
    MIN_CAP,
    PRICE,
    LIFETIME,
    MAX_DRINK_FEE,
    REMEMBER_FOR,
    OUSD,
    RECIPIENT,
    type TempoProvider,
} from "./terms";
import { consentStore } from "./consent";

// The isolated SDK is installed only for commerce builds. Stub the wallet
// and node at their boundaries. No live account, secrets or RPC are needed.
const owner = "0x" + "12".repeat(20);
const id = "0x" + "ab".repeat(20);
const other = "0x" + "34".repeat(20);
const memo = "0x" + "56".repeat(32);
const nextMemo = "0x" + "bc".repeat(32);
const tx = "0x" + "78".repeat(32);
const signal = new AbortController().signal;
const now = () => Math.floor(Date.now() / 1000);
const scope = (to: string) => ({
    address: OUSD,
    selector: "0x95777d59",
    recipients: [to],
});
const verify = jest.fn();
const metadata = jest.fn();
function plugin(name: string, value: unknown) {
    let path: string;
    try {
        path = require.resolve(name, { paths: [__dirname + "/sdk"] });
    } catch {
        return jest.doMock(name, () => value, { virtual: true });
    }
    jest.doMock(path, () => value);
}
plugin("accounts", {
    Permissions: { fromAccessKey: (key) => key.keyAuthorization },
});
plugin("accounts/internal", {
    AccessKey: {
        verifyAuthorization: verify,
        toAccount: ({ keyPair, account }) => ({
            address: account,
            accessKeyAddress: keyPair.publicKey,
        }),
    },
});
plugin("viem/tempo", {
    Abis: { accountKeychain: [] },
    Addresses: { accountKeychain: other },
    Actions: { accessKey: { getMetadata: metadata } },
});
plugin("viem", { encodeFunctionData: ({ args }) => args });

class Handle {
    type = "private";
    extractable = false;
    algorithm = { name: "ECDSA", namedCurve: "P-256" };
    usages = ["sign"];
}
const rows = new Map<string, any>();
const { grantStore, grantSlot } = jest.requireActual("./sdk/remembered.js");
jest.doMock("./sdk/remembered.js", () => ({
    ...jest.requireActual("./sdk/remembered.js"),
    grantStore: (account: string) =>
        grantStore(account, async (slot, edit) => {
            const { value, write } = edit(rows.get(slot));
            if (write === null) rows.delete(slot);
            else if (write !== undefined) rows.set(slot, write);
            return value;
        }),
}));
const { allowance } = require("./sdk/allowance.js");
const hints = new Map<string, string>();
const globals = [
    "crypto",
    "document",
    "indexedDB",
    "CryptoKey",
    "window",
    "localStorage",
].map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
}));
beforeEach(() => {
    rows.clear();
    hints.clear();
    jest.useFakeTimers();
    for (const [key, value] of Object.entries({
        crypto: require("node:crypto").webcrypto,
        document: { hidden: false },
        indexedDB: {},
        CryptoKey: Handle,
        window: { isSecureContext: true, indexedDB: {} },
        localStorage: {
            getItem: (key: string) => hints.get(key) ?? null,
            setItem: (key: string, value: string) => hints.set(key, value),
            removeItem: (key: string) => hints.delete(key),
        },
    }))
        Object.defineProperty(globalThis, key, { configurable: true, value });
    verify.mockReset().mockResolvedValue(true);
    metadata
        .mockReset()
        .mockResolvedValueOnce({
            address: "0x" + "00".repeat(20),
            expiry: 0n,
            isRevoked: false,
        })
        .mockResolvedValue({
            address: id,
            keyType: "p256",
            spendPolicy: "limited",
            isRevoked: false,
            expiry: BigInt(now() + REMEMBER_FOR),
        });
});
afterEach(() => {
    jest.useRealTimers();
    for (const { key, descriptor } of globals)
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
});

function setup() {
    const sign = jest.fn().mockResolvedValue(tx);
    const prepare = jest.fn();
    const retry = jest.fn();
    const revoke = jest.fn();
    const signIn = jest.fn(async ({ accessKey }) => ({
        accessToken: "never store",
        address: owner,
        accessKeys: [],
        accessKey: {
            account: owner,
            chainId: CHAIN,
            lifetime: REMEMBER_FOR,
            keyPair: { privateKey: new Handle(), publicKey: id },
            keyAuthorization: { ...accessKey, keyId: id, keyType: "p256" },
        },
    }));
    const keyedAccount = jest.fn(() => ({
        dialog: { signIn, revokeAccessKey: revoke },
        viem: ({ retry: canRetry, session }) => {
            expect(canRetry).toBe(false);
            expect(Object.keys(session)).toEqual(["accessKey"]);
            return {
                chain: { id: CHAIN },
                account: {
                    address: owner,
                    accessKeyAddress: id,
                    type: "local",
                    source: "accessKey",
                    signTransaction: sign,
                },
                sendTransaction: async ({ account, ...request }) => {
                    // Match the prepared Tempo request that Viem passes to
                    // the signer, including its post-fill fee headroom.
                    const filled = {
                        ...request,
                        type: "tempo",
                        chainId: CHAIN,
                        gas: 120_000n,
                        maxFeePerGas: 12_000_000_000n,
                        maxPriorityFeePerGas: 0n,
                        ...(await prepare()),
                    };
                    const hash = await account.signTransaction(filled);
                    if (retry()) await account.signTransaction(filled);
                    return hash;
                },
            };
        },
    }));
    const chain = {
        getChainId: jest.fn().mockResolvedValue(CHAIN),
        readContract: jest.fn(async ({ functionName }) => {
            if (functionName === "balanceOf") return CAP;
            if (functionName === "isAdminKey") return false as boolean;
            if (functionName === "getAllowedCalls")
                return [
                    true,
                    [{ target: OUSD, selectorRules: [scope(RECIPIENT)] }],
                ];
            throw Error("unexpected");
        }),
    };
    const limit = jest
        .fn()
        .mockResolvedValue({ remaining: CAP - PRICE - 1n, periodEnd: 0n });
    const open = (): TempoProvider =>
        allowance({
            chain,
            abi: [],
            guard: (s?: AbortSignal) => {
                if (s?.aborted) throw Error("stopped");
            },
            keyedAccount,
            scope,
            limit,
        });
    const first = open();
    const saved = () => rows.get(grantSlot("User"));
    const restore = (api: TempoProvider) =>
        api.restoreGrant("User", signal, id, owner);
    const buy = async () => {
        await first.authorize(signal, "User");
        await first.spend(memo, signal);
        await first.remaining();
    };
    return {
        first,
        open,
        chain,
        signIn,
        sign,
        revoke,
        limit,
        prepare,
        retry,
        buy,
        saved,
        restore,
    };
}

test("guest key stays in memory for 15 minutes and never opens the grant store", async () => {
    const { first } = setup();
    expect(await first.authorize(signal)).toEqual({
        address: owner,
        expires: now() + LIFETIME,
        cap: CAP,
        remaining: CAP,
    });
    await first.spend(memo, signal);
    await first.remaining();
    expect(rows.size).toBe(0);
});

test("every half-cent from 5¢ through $15 is available", () => {
    expect([MIN_CAP, CAP_STEP, CAP, MAX_CAP]).toEqual([
        50_000n,
        5_000n,
        100_000n,
        15_000_000n,
    ]);
    for (let cap = MIN_CAP; cap <= MAX_CAP; cap += CAP_STEP) {
        expect(isValidCap(cap)).toBe(true);
        expect(isValidCap(cap + 1n)).toBe(false);
    }
});

test.each([
    MIN_CAP,
    MIN_CAP + CAP_STEP,
    CAP,
    CAP + CAP_STEP,
    1_235_000n,
    MAX_CAP - CAP_STEP,
    MAX_CAP,
])(
    "requests the selected non-recurring OUSD limit of %s units",
    async (cap) => {
        const { first, signIn } = setup();
        expect(await first.authorize(signal, undefined, cap)).toMatchObject({
            cap,
            remaining: cap,
        });
        expect(signIn.mock.calls[0][0].accessKey.limits).toEqual([
            { token: OUSD, limit: cap },
        ]);
    }
);

test.each([
    0n,
    MIN_CAP - CAP_STEP,
    MIN_CAP + 1n,
    CAP + 1n,
    MAX_CAP - 1n,
    MAX_CAP + 1n,
    MAX_CAP + CAP_STEP,
    55000,
    "55000",
    null,
])("rejects invalid limit %s before opening the wallet", async (invalid) => {
    const { first, signIn } = setup();
    expect(isValidCap(invalid)).toBe(false);
    await expect(
        first.authorize(signal, "User", invalid as bigint)
    ).rejects.toThrow("scope");
    expect(signIn).not.toHaveBeenCalled();
    expect(rows.size).toBe(0);
});

test.each([true, false])(
    "rejects a mismatched signed cap on issue and inside the signer (remembered %s)",
    async (remembered) => {
        const { first, signIn, sign, prepare } = setup();
        const account = remembered ? "User" : undefined;
        const cap = MIN_CAP + CAP_STEP;
        const issue = signIn.getMockImplementation();
        signIn.mockImplementationOnce(async (params) => {
            const response = await issue(params);
            response.accessKey.keyAuthorization.limits[0].limit = MAX_CAP;
            return response;
        });
        await expect(first.authorize(signal, account, cap)).rejects.toThrow(
            "scope"
        );
        expect(rows.size).toBe(0);
        await first.authorize(signal, account, cap);
        const result = await signIn.mock.results[1].value;
        prepare.mockImplementationOnce(() => {
            result.accessKey.keyAuthorization.limits[0].limit = MAX_CAP;
        });
        await expect(first.spend(memo, signal)).rejects.toMatchObject({
            notSubmitted: true,
            message: "scope",
        });
        expect(sign).not.toHaveBeenCalled();
    }
);

test("a registration attached to the transaction must match the selected policy", async () => {
    const { first, sign, prepare } = setup();
    const cap = MIN_CAP + CAP_STEP;
    const keyAuthorization = {
        address: id,
        type: "p256",
        chainId: BigInt(CHAIN),
        expiry: now() + LIFETIME,
        scopes: [scope(RECIPIENT)],
        limits: [{ token: OUSD, limit: cap }],
    };
    metadata.mockReset().mockResolvedValue({
        address: id,
        expiry: 0n,
        isRevoked: false,
    });
    await first.authorize(signal, undefined, cap);
    for (const changed of [
        { limits: [{ token: OUSD, limit: CAP }] },
        { limits: [{ token: OUSD, limit: MAX_CAP }] },
        { address: other },
        { isAdmin: true },
        { expiry: 0 },
        { type: "secp256k1" },
        { chainId: 0n },
        { scopes: [scope(other)] },
    ]) {
        prepare.mockReturnValueOnce({
            keyAuthorization: { ...keyAuthorization, ...changed },
        });
        await expect(first.spend(memo, signal)).rejects.toMatchObject({
            notSubmitted: true,
            message: "scope",
        });
    }
    expect(sign).not.toHaveBeenCalled();
    prepare.mockReturnValueOnce({ keyAuthorization });
    await first.spend(memo, signal);
    expect(sign).toHaveBeenCalledTimes(1);
});

test("a remembered 5.5¢ key keeps one slot and never restores at a different cap", async () => {
    const { first, open, limit, sign, saved } = setup();
    const cap = 55_000n;
    const left = cap - PRICE - 1n;
    const grant = await first.authorize(signal, "User", cap);
    expect(grant).toMatchObject({ cap, remaining: cap });
    expect(saved()).toMatchObject({ cap });
    await first.spend(memo, signal);
    limit.mockResolvedValue({ remaining: left, periodEnd: 0n });
    expect(await first.remaining()).toBe(left);
    expect(saved()).toMatchObject({ cap, remaining: left });
    await first.release();
    const next = open();
    await expect(next.restoreGrant("User", signal, id, owner)).rejects.toThrow(
        "scope"
    );
    await expect(
        next.restoreGrant("User", signal, id, owner, MIN_CAP)
    ).rejects.toThrow("scope");
    await expect(next.authorize(signal, "User", CAP)).rejects.toThrow("busy");
    expect(rows.size).toBe(1);
    expect(await next.restoreGrant("User", signal, id, owner, cap)).toEqual({
        ...grant,
        remaining: left,
    });
    await next.spend(nextMemo, signal);
    limit.mockResolvedValue({ remaining: 10_000n, periodEnd: 0n });
    expect(await next.remaining()).toBe(10_000n);
    expect(sign).toHaveBeenCalledTimes(2);
});

test("a stored cap cannot widen the signed grant or the last verified remainder", async () => {
    const { first, open, saved, limit, sign } = setup();
    await first.authorize(signal, "User", MIN_CAP);
    await first.spend(memo, signal);
    limit.mockResolvedValueOnce({ remaining: CAP - PRICE, periodEnd: 0n });
    await expect(first.remaining()).rejects.toThrow("scope");
    expect(saved().key).toBeUndefined();
    limit.mockResolvedValue({ remaining: MIN_CAP - PRICE, periodEnd: 0n });
    await first.remaining();
    await first.release();
    delete saved().cap;
    expect(
        await open().restoreGrant("User", signal, id, owner)
    ).toBeUndefined();
    expect(sign).toHaveBeenCalledTimes(1);
});

test("a fresh $15 grant restores its exact eight-digit budget after fees", async () => {
    const { first, open, saved, limit, signIn } = setup();
    const hints = await consentStore("User");
    const grant = await first.authorize(signal, "User", MAX_CAP);
    expect(signIn.mock.calls[0][0].accessKey.limits).toEqual([
        { token: OUSD, limit: MAX_CAP },
    ]);
    const left = MAX_CAP - PRICE - 1_127n;
    limit.mockResolvedValue({ remaining: left, periodEnd: 0n });
    await first.spend(memo, signal);
    hints.commit(grant, await first.remaining());
    await first.release();
    expect(saved()).toMatchObject({ cap: MAX_CAP, remaining: left });
    const consent = hints.read();
    expect(consent).toEqual({ ...grant, cap: MAX_CAP, remaining: left });
    const next = open();
    await expect(next.restoreGrant("User", signal, id, owner)).rejects.toThrow(
        "scope"
    );
    expect(
        await next.restoreGrant("User", signal, id, owner, consent.cap)
    ).toEqual(consent);
    expect(signIn).toHaveBeenCalledTimes(1);
});

test("changing both stored amounts cannot turn a signed 10¢ key into $15", async () => {
    const { first, open, saved, buy, sign } = setup();
    await buy();
    await first.release();
    saved().cap = MAX_CAP;
    saved().remaining = MAX_CAP - PRICE;
    const next = open();
    expect(
        await next.restoreGrant("User", signal, id, owner, MAX_CAP)
    ).toBeUndefined();
    await expect(next.spend(nextMemo, signal)).rejects.toThrow("expired");
    expect(sign).toHaveBeenCalledTimes(1);
});

test("a pre-slider key restores only as a 10¢ grant and keeps its original slot", async () => {
    const { first, buy, open, restore, saved } = setup();
    await buy();
    await first.release();
    delete saved().cap;
    expect(JSON.parse(grantSlot("User")).at(-1)).toBe("100000");
    const next = open();
    await expect(
        next.restoreGrant("User", signal, id, owner, MIN_CAP)
    ).rejects.toThrow("scope");
    await expect(
        next.restoreGrant("User", signal, id, owner, MAX_CAP)
    ).rejects.toThrow("scope");
    expect(await restore(next)).toMatchObject({
        cap: CAP,
        remaining: CAP - PRICE - 1n,
    });
    await next.spend(nextMemo, signal);
    expect(saved().cap).toBe(CAP);
    expect(rows.size).toBe(1);
});

test("consent stores the original cap, rejects a changed amount and accepts only canonical strings", async () => {
    const store = await consentStore("User");
    const cap = MIN_CAP + CAP_STEP;
    const grant = {
        id,
        address: owner,
        expires: now() + REMEMBER_FOR,
        cap,
        remaining: cap,
        remembered: true,
    };
    const left = cap - PRICE - 1n;
    store.commit(grant, left);
    expect(store.read()).toEqual({ ...grant, remaining: left });
    expect(store.matches({ ...store.read(), cap: CAP })).toBe(false);
    expect(() => store.commit(store.read(), left + 1n)).toThrow("scope");
    const [[slot, raw]] = hints;
    const saved = JSON.parse(raw);
    expect(saved.cap).toBe("55000");
    for (const invalid of [
        null,
        55000,
        "055000",
        "55001",
        "15005000",
        "50000",
    ]) {
        hints.set(slot, JSON.stringify({ ...saved, cap: invalid }));
        expect(() => store.read()).toThrow("scope");
    }
    delete saved.cap;
    hints.set(slot, JSON.stringify(saved));
    expect(store.read().cap).toBe(CAP);
    expect(store.matches({ ...grant, remaining: left })).toBe(false);
});

test("invalid or uncapped eight-digit balances cannot restore a $15 hint", async () => {
    const store = await consentStore("User");
    const grant = {
        id,
        address: owner,
        expires: now() + REMEMBER_FOR,
        cap: MAX_CAP,
        remaining: MAX_CAP,
    };
    store.commit(grant, MAX_CAP - PRICE);
    const [[slot, raw]] = hints;
    const saved = JSON.parse(raw);
    for (const remaining of [
        null,
        14_980_000,
        "014980000",
        "14980001",
        "150000000",
        "1e7",
    ]) {
        hints.set(slot, JSON.stringify({ ...saved, remaining }));
        expect(() => store.read()).toThrow("scope");
    }
    delete saved.cap;
    hints.set(slot, JSON.stringify(saved));
    expect(() => store.read()).toThrow("scope");
});

test("stores one non-extractable key only after a verified first spend, scoped to the same identity", async () => {
    const { first, open, signIn, saved, restore } = setup();
    const starting = first.authorize(signal, "User");
    expect(signIn).toHaveBeenCalledWith({
        mode: "popup",
        signal,
        accessKey: {
            chainId: CHAIN,
            expiry: now() + REMEMBER_FOR,
            limits: [{ token: OUSD, limit: CAP }],
            scopes: [scope(RECIPIENT)],
        },
    });
    const active = await starting;
    expect(active).toEqual({
        id,
        address: owner,
        remembered: true,
        expires: now() + REMEMBER_FOR,
        cap: CAP,
        remaining: CAP,
    });
    expect(saved().key).toBeUndefined();
    await first.spend(memo, signal);
    expect(saved().key).toBeUndefined();
    await first.remaining();
    expect(Object.keys(saved().key).sort()).toEqual([
        "account",
        "chainId",
        "keyAuthorization",
        "keyPair",
    ]);
    expect(saved().key.keyPair.privateKey.extractable).toBe(false);
    await first.release();
    const next = open();
    expect(await next.restoreGrant("user", signal, id, owner)).toBeUndefined();
    expect(await next.restoreGrant("User", signal, id, other)).toBeUndefined();
    expect(
        await next.restoreGrant("User", signal, other, owner)
    ).toBeUndefined();
    expect(await next.restoreGrant("User", signal, id, "")).toBeUndefined();
    expect(await restore(next)).toEqual({
        ...active,
        remaining: CAP - PRICE - 1n,
    });
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(grantSlot(id.toUpperCase())).toBe(grantSlot(id));
    await next.revoke(signal);
    expect(rows.size).toBe(0);
});

test("cancellation removes an unregistered reservation and stale tabs cannot revive an older revision", async () => {
    const { first, open, restore, sign, limit, saved } = setup();
    await first.authorize(signal, "User");
    await first.release();
    expect(rows.size).toBe(0);
    await first.authorize(signal, "User");
    await first.spend(memo, signal);
    await first.remaining();
    const stale = open();
    await restore(stale);
    const attempts = await Promise.allSettled([
        first.spend(nextMemo, signal),
        stale.spend(nextMemo, signal),
    ]);
    expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(attempts).toContainEqual(
        expect.objectContaining({
            status: "rejected",
            reason: expect.objectContaining({
                message: "busy",
                notSubmitted: true,
            }),
        })
    );
    const [winner, loser] =
        attempts[0].status === "fulfilled" ? [first, stale] : [stale, first];
    await loser.forget();
    expect(saved().key).toBeUndefined();
    limit.mockResolvedValue({ remaining: CAP - 2n * PRICE - 2n });
    await winner.remaining();
    expect(saved().remaining).toBe(CAP - 2n * PRICE - 2n);
    expect(sign).toHaveBeenCalledTimes(2);
    await winner.forget();
    expect(await restore(open())).toBeUndefined();
});

test.each([
    "extractable",
    "plaintext",
    "other signer",
    "forged",
    "redirect",
    "recurring",
    "admin",
    "revoked",
    "reset",
    "periodic",
    "expired",
])("denies restoration for invalid grants (%s)", async (failure) => {
    const { buy, saved, open, restore, chain, limit, sign } = setup();
    await buy();
    const { key } = saved();
    switch (failure) {
        case "extractable":
            key.keyPair.privateKey.extractable = true;
            break;
        case "plaintext":
            key.privateKey = "invalid";
            break;
        case "other signer":
            key.keyPair.publicKey = other;
            break;
        case "forged":
            verify.mockResolvedValueOnce(false);
            break;
        case "redirect":
            key.keyAuthorization.scopes = [scope(other)];
            break;
        case "recurring":
            key.keyAuthorization.limits[0].period = 60;
            break;
        case "admin":
            chain.readContract.mockResolvedValueOnce(true);
            break;
        case "revoked":
            metadata.mockResolvedValueOnce({ isRevoked: true });
            break;
        case "reset":
            limit.mockResolvedValueOnce({ remaining: CAP });
            break;
        case "periodic":
            limit.mockResolvedValueOnce({
                remaining: CAP - PRICE - 1n,
                periodEnd: 60n,
            });
            break;
        case "expired":
            jest.setSystemTime((now() + REMEMBER_FOR + 1) * 1000);
            break;
    }
    const next = open();
    expect(await restore(next)).toBeUndefined();
    await expect(next.spend(memo, signal)).rejects.toThrow("expired");
    expect(sign).toHaveBeenCalledTimes(1);
});

test("rechecks the live budget and the host's pause flag inside the signer", async () => {
    const { open, restore, buy, limit, sign, prepare } = setup();
    await buy();
    const tab = open();
    await restore(tab);
    limit.mockResolvedValueOnce({ remaining: PRICE });
    await expect(tab.spend(memo, signal)).rejects.toThrow("limit");
    let consent = true;
    prepare.mockImplementationOnce(() => {
        consent = false;
    });
    await expect(tab.spend(memo, signal, () => consent)).rejects.toMatchObject({
        message: "expired",
        notSubmitted: true,
    });
    expect(sign).toHaveBeenCalledTimes(1);
    await tab.release();
    const resumed = open();
    expect(await restore(resumed)).toMatchObject({ remembered: true });
    await resumed.forget();
    expect(rows.size).toBe(0);
});

test("a signer retry or lost network result cannot sign twice or claim nothing was sent", async () => {
    const { first, sign, retry, saved } = setup();
    await first.authorize(signal, "User");
    retry.mockReturnValueOnce(true);
    const err = await first.spend(memo, signal).catch((e) => e);
    expect(err.message).toBe("unconfirmed");
    expect(err.notSubmitted).toBeUndefined();
    await expect(first.spend(memo, signal)).rejects.toThrow("busy");
    await expect(first.spend(nextMemo, signal)).rejects.toThrow("busy");
    expect(sign).toHaveBeenCalledTimes(1);
    expect(saved().key).toBeUndefined();
});

test.each(["User", undefined])(
    "a new grant rejects an already registered key for %s before signing",
    async (user) => {
        const { first, sign } = setup();
        await first.authorize(signal, user);
        metadata.mockReset().mockResolvedValue({
            address: id,
            isRevoked: false,
            expiry: BigInt(now() + REMEMBER_FOR),
        });
        await expect(first.spend(memo, signal)).rejects.toMatchObject({
            notSubmitted: true,
            message: "scope",
        });
        expect(sign).not.toHaveBeenCalled();
    }
);

test.each([
    ["missing gas", { gas: undefined }],
    ["negative gas", { gas: -1n }],
    ["invalid maximum", { maxFeePerGas: 0n }],
    ["unsafe number", { maxFeePerGas: 12_000_000_000 }],
    ["priority above maximum", { maxPriorityFeePerGas: 12_000_000_001n }],
    ["negative priority", { maxPriorityFeePerGas: -1n }],
    ["gas price override", { gasPrice: 1n }],
    ["different fee token", { feeToken: other }],
    ["no fee token", { feeToken: undefined }],
    ["sponsored", { feePayer: true }],
    ["prefilled sponsorship", { feePayerSignature: {} }],
])("rejects %s before invoking the signer", async (_, fill) => {
    const { first, sign, prepare } = setup();
    await first.authorize(signal, "User");
    prepare.mockReturnValueOnce(fill);
    await expect(first.spend(memo, signal)).rejects.toMatchObject({
        message: "fee",
        notSubmitted: true,
    });
    expect(sign).not.toHaveBeenCalled();
});

test.each([true, false])(
    "caps the final gas cost, permitting a safe retry (remembered %s)",
    async (remembered) => {
        const { first, sign, prepare } = setup();
        await first.authorize(signal, remembered ? "User" : undefined);
        const gas = (MAX_DRINK_FEE * 1_000_000_000_000n) / 12_000_000_000n;
        prepare.mockReturnValueOnce({ gas: gas + 1n });
        await expect(first.spend(memo, signal)).rejects.toMatchObject({
            message: "fee",
            notSubmitted: true,
        });
        expect(sign).not.toHaveBeenCalled();
        // Rejection happened before registration, so the key is still new.
        metadata.mockResolvedValueOnce({
            address: "0x" + "00".repeat(20),
            expiry: 0n,
            isRevoked: false,
        });
        prepare.mockReturnValueOnce({ gas });
        await expect(first.spend(nextMemo, signal)).resolves.toEqual({
            address: owner,
            transaction: tx,
        });
        expect(sign).toHaveBeenCalledTimes(1);
    }
);

test.each([true, false])(
    "checks the unspent allowance with fees rounded up (remembered %s)",
    async (remembered) => {
        const { first, sign, prepare, limit } = setup();
        await first.authorize(signal, remembered ? "User" : undefined);
        await first.spend(memo, signal);
        limit.mockResolvedValue({ remaining: PRICE + 1n });
        if (!remembered)
            metadata.mockResolvedValue({
                address: id,
                keyType: "p256",
                spendPolicy: "limited",
                isRevoked: false,
                expiry: BigInt(now() + LIFETIME),
            });
        await first.remaining();
        prepare.mockReturnValueOnce({
            gas: 100_000n,
            maxFeePerGas: 10_000_001n,
        });
        await expect(first.spend(nextMemo, signal)).rejects.toMatchObject({
            message: "limit",
            notSubmitted: true,
        });
        expect(sign).toHaveBeenCalledTimes(1);
        prepare.mockReturnValueOnce({
            gas: 100_000n,
            maxFeePerGas: 10_000_000n,
        });
        await first.spend(nextMemo, signal);
        expect(sign).toHaveBeenCalledTimes(2);
    }
);

test("the wallet must cover the full fee even if the allowance has room", async () => {
    const { first, chain, sign } = setup();
    await first.authorize(signal, "User");
    chain.readContract.mockResolvedValueOnce(PRICE + 1n);
    await expect(first.spend(memo, signal)).rejects.toMatchObject({
        message: "funds",
        notSubmitted: true,
    });
    expect(sign).not.toHaveBeenCalled();
});

test.each([
    ["wrong chain", { chainId: 1 }],
    ["extra call", { calls: [{}, {}] }],
    ["changed transfer", { calls: [{ to: OUSD, data: "0x1234" }] }],
])("rejects a prepared transaction with %s", async (_, fill) => {
    const { first, sign, prepare } = setup();
    await first.authorize(signal);
    prepare.mockReturnValueOnce(fill);
    await expect(first.spend(memo, signal)).rejects.toMatchObject({
        message: "scope",
        notSubmitted: true,
    });
    expect(sign).not.toHaveBeenCalled();
});
