/** @jest-environment node */
import {
    CAP,
    CHAIN,
    PRICE,
    LIFETIME,
    MAX_DRINK_FEE,
    REMEMBER_FOR,
    OUSD,
    RECIPIENT,
    type TempoProvider,
} from "./terms";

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
const globals = ["crypto", "document", "indexedDB", "CryptoKey"].map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
}));
beforeEach(() => {
    rows.clear();
    jest.useFakeTimers();
    for (const [key, value] of Object.entries({
        crypto: require("node:crypto").webcrypto,
        document: { hidden: false },
        indexedDB: {},
        CryptoKey: Handle,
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
        remaining: CAP,
    });
    await first.spend(memo, signal);
    await first.remaining();
    expect(rows.size).toBe(0);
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

test("a new grant rejects a key already registered on chain before signing", async () => {
    const { first, sign } = setup();
    await first.authorize(signal, "User");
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
});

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
