/** @jest-environment node */
import {
    gasReserve,
    type CashoutProvider,
    type PersonalWallet,
} from "./cashout";
import { CHAIN, ORIGIN, OUSD, LIFETIME } from "./terms";
import { MAX_FEE, SWEEP_CAP, type SweepProvider } from "./sweep";

// The SDK has its own viem installation on the commerce preview. Stub
// only signature recovery. No injected wallet, signing key or RPC is used.
const viem = require.resolve("viem", { paths: [__dirname + "/sdk"] });
const recover = jest.fn();
jest.doMock(viem, () => ({
    ...jest.requireActual(viem),
    recoverMessageAddress: recover,
}));
const cashout = require("./sdk/cashout.js").default;
const { sweep } = require("./sdk/sweep.js");
const owner = "0x" + "12".repeat(20);
const to = "0x" + "34".repeat(20);
const other = "0x" + "56".repeat(20);
const payment = { address: owner, transaction: "0x" + "78".repeat(32) };
const sig = "0x" + "ab".repeat(65);
const balance = 1_000_000n;
const gas = 60_000n;
const price = 10_000_000_000n;
const prior = new Map(
    ["crypto", "navigator", "window", "document"].map((key) => [
        key,
        Object.getOwnPropertyDescriptor(globalThis, key),
    ])
);

beforeEach(() => {
    jest.useFakeTimers();
    recover.mockReset();
});
afterEach(() => {
    jest.useRealTimers();
    for (const [key, descriptor] of prior)
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
});

function setup() {
    const controller = new AbortController();
    const { signal } = controller;
    let message: string;
    const request = jest.fn(async ({ method, params }) => {
        if (method === "eth_requestAccounts") return [to];
        if (method !== "personal_sign" || params[1] !== to)
            throw Error("unexpected");
        message = Buffer.from(params[0].slice(2), "hex").toString();
        return sig;
    });
    recover.mockImplementation(async (input) =>
        input.message === message && input.signature === sig ? to : owner
    );
    const activation = { isActive: true };
    const page = { hidden: false, hasFocus: jest.fn(() => true) };
    for (const [key, value] of Object.entries({
        crypto: require("node:crypto").webcrypto,
        navigator: { userActivation: activation },
        document: page,
        window: { ethereum: { request } },
    }))
        Object.defineProperty(globalThis, key, { configurable: true, value });
    const chain = {
        getChainId: jest.fn().mockResolvedValue(CHAIN),
        readContract: jest.fn().mockResolvedValue(balance),
        getGasPrice: jest.fn().mockResolvedValue(price),
        getCode: jest.fn().mockResolvedValue(undefined),
        estimateContractGas: jest.fn().mockResolvedValue(gas),
        simulateContract: jest.fn().mockResolvedValue({}),
    };
    const pay = jest.fn().mockResolvedValue(payment);
    const receipt = jest.fn();
    const host = {
        chain,
        linked: {},
        guard(stop?: AbortSignal) {
            if (stop?.aborted) throw Error("unavailable");
        },
    };
    const api: CashoutProvider = cashout({
        ...host,
        abi: [],
        popup: { pay },
        receipt,
    });
    const link = () => api.link(owner, signal);
    const quote = (wallet: PersonalWallet, units: bigint | "max" = "max") =>
        api.quote(owner, wallet, units, signal);
    return {
        api,
        host,
        chain,
        link,
        quote,
        request,
        pay,
        receipt,
        controller,
        signal,
        activation,
        page,
    };
}

test("only requests the receiving EOA and personal proof bound to the host, owner and expiration", async () => {
    const { api, link, request, chain, pay } = setup();
    const proof = await link();
    expect(request.mock.calls.map(([p]) => p.method)).toEqual([
        "eth_requestAccounts",
        "personal_sign",
    ]);
    const { message } = recover.mock.calls[0][0];
    for (const part of [
        ORIGIN,
        CHAIN.toString(),
        owner,
        to,
        "does not authorize",
        proof.nonce,
        new Date(proof.expires * 1000).toISOString(),
    ])
        expect(message).toContain(part);
    const stored = JSON.parse(JSON.stringify(proof));
    expect(await api.validate(owner, stored)).toBe(true);
    expect(await api.validate(other, stored)).toBe(false);
    for (const patch of [
        { address: other },
        { address: owner },
        { address: OUSD },
        { nonce: payment.transaction },
        { expires: stored.expires + 1 },
        { signature: "0x" },
        { owner: other },
    ])
        expect(await api.validate(owner, { ...stored, ...patch })).toBe(false);
    recover.mockRejectedValueOnce(Error("bad signature"));
    expect(await api.validate(owner, stored)).toBe(false);
    jest.setSystemTime(proof.expires * 1000);
    expect(await api.validate(owner, stored)).toBe(false);
    expect(chain.readContract).not.toHaveBeenCalled();
    expect(pay).not.toHaveBeenCalled();
});

test("no link without user intent, for self-payments or after cancellation", async () => {
    const { link, request, controller, activation } = setup();
    activation.isActive = false;
    await expect(link()).rejects.toThrow("unavailable");
    expect(request).not.toHaveBeenCalled();
    activation.isActive = true;
    request.mockResolvedValueOnce([owner]);
    await expect(link()).rejects.toThrow("account");
    const pending = link();
    controller.abort();
    await expect(pending).rejects.toThrow("unavailable");
    expect(request).toHaveBeenCalledTimes(2);
});

test("Max rounds the gas buffer up and simulates the exact OUSD transfer before review", async () => {
    const { api, link, quote, chain, pay, signal } = setup();
    const q = await quote(await link());
    expect(gasReserve(1n, 1n)).toBe(1n);
    expect(q.fee).toBe(1221n);
    expect(q.units + q.fee).toBe(balance);
    expect(q).toMatchObject({
        owner,
        to,
        memo: expect.stringMatching(/^0x[0-9a-f]{64}$/i),
    });
    expect(Object.isFrozen(q)).toBe(true);
    expect(chain.simulateContract).toHaveBeenCalledWith({
        account: owner,
        address: OUSD,
        feeToken: OUSD,
        functionName: "transferWithMemo",
        abi: [],
        args: [to, q.units, q.memo],
    });
    expect(pay).not.toHaveBeenCalled();
    await expect(api.send({ ...q, to: other }, signal)).rejects.toThrow(
        "expired"
    );
    const sending = api.send(q, signal);
    expect(pay).toHaveBeenCalledWith({
        account: owner,
        chainId: CHAIN,
        token: OUSD,
        amount: "0.998779",
        to,
        note: expect.any(String),
        memo: q.memo,
        mode: "popup",
        signal,
    });
    await expect(sending).resolves.toEqual(payment);
    await expect(api.send(q, signal)).rejects.toThrow("expired");
    expect(pay).toHaveBeenCalledTimes(1);
});

test("rejects stale, cloned and already consumed quotes across signers", async () => {
    const { api, link, quote, signal, pay, page } = setup();
    const proof = await link();
    const first = await quote(proof, 1n);
    const next = await quote(proof, 2n);
    expect(next.memo).not.toEqual(first.memo);
    expect(() => api.consume(first)).toThrow("expired");
    expect(() => api.consume({ ...next })).toThrow("expired");
    page.hidden = true;
    expect(() => api.consume(next)).toThrow("expired");
    page.hidden = false;
    api.consume(next);
    await expect(api.send(next, signal)).rejects.toThrow("expired");
    const last = await quote(proof);
    jest.setSystemTime(last.expires * 1000);
    await expect(api.send(last, signal)).rejects.toThrow("expired");
    expect(pay).not.toHaveBeenCalled();
});

test("fails closed on unsafe amounts, tampered proof, insufficient funds, wrong chain, contracts and simulation errors", async () => {
    const { link, quote, chain, pay } = setup();
    const proof = await link();
    for (const value of [0n, -1n, 1n << 256n, 1 as any, "2" as any])
        await expect(quote(proof, value)).rejects.toThrow("invalid");
    await expect(quote({ ...proof, address: other })).rejects.toThrow("proof");
    expect(chain.getChainId).not.toHaveBeenCalled();
    chain.getChainId.mockResolvedValueOnce(1);
    await expect(quote(proof)).rejects.toThrow("network");
    chain.getCode.mockResolvedValueOnce("0xaabb");
    await expect(quote(proof)).rejects.toThrow("account");
    await expect(quote(proof, balance - 1n)).rejects.toThrow("funds");
    chain.readContract.mockResolvedValueOnce(10n);
    await expect(quote(proof)).rejects.toThrow("funds");
    chain.getGasPrice.mockResolvedValueOnce(0n);
    await expect(quote(proof)).rejects.toThrow("network");
    chain.simulateContract.mockRejectedValueOnce(Error("revert"));
    await expect(quote(proof)).rejects.toThrow("revert");
    expect(pay).not.toHaveBeenCalled();
});

test("a mismatched payer is unconfirmed, with no popup retry", async () => {
    const { api, link, quote, pay, signal } = setup();
    pay.mockResolvedValueOnce({ ...payment, address: other });
    const q = await quote(await link(), 1n);
    await expect(api.send(q, signal)).rejects.toThrow("unconfirmed");
    expect(pay.mock.calls[0][0].amount).toEqual("0.000001");
    await expect(api.send(q, signal)).rejects.toThrow("expired");
});

test("delayed verification requires exactly one matching receipt event", async () => {
    const { api, link, quote, signal, receipt } = setup();
    const q = await quote(await link(), 20_000n);
    jest.setSystemTime((q.expires + 1) * 1000);
    const args = { from: owner, to, amount: q.units, memo: q.memo };
    for (const events of [
        [],
        [{ args }, { args }],
        [{ args: { ...args, from: other } }],
        [{ args: { ...args, to: other } }],
        [{ args: { ...args, amount: 1n } }],
        [{ args: { ...args, memo: payment.transaction } }],
    ]) {
        receipt.mockResolvedValueOnce(events);
        expect(await api.verify(q, payment, signal)).toBe(false);
    }
    receipt.mockResolvedValueOnce([{ args }]);
    expect(await api.verify(q, { ...payment, address: other }, signal)).toBe(
        false
    );
    expect(await api.verify(q, payment, signal)).toBe(true);
});

async function automatic() {
    const base = setup();
    const { api, quote, link, host, signal } = base;
    const wallet = await link();
    const keep = 100_000n;
    const keyId = "0x" + "98".repeat(20);
    const expiry = Math.floor(Date.now() / 1000) + LIFETIME;
    const scope = (recipient: string) => ({
        address: OUSD,
        selector: "0x95777d59",
        recipients: [recipient],
    });
    const access = {
        chainId: CHAIN,
        limits: [{ token: OUSD, limit: SWEEP_CAP }],
        scopes: [scope(to)],
    };
    const session = {
        address: owner,
        accessKey: {
            account: owner,
            chainId: CHAIN,
            keyAuthorization: { keyId, expiry },
        },
    };
    const signIn = jest.fn().mockResolvedValue(session);
    const revokeAccessKey = jest.fn();
    const fees = { gas, maxFeePerGas: price, maxPriorityFeePerGas: 1n };
    const client = {
        chain: { id: CHAIN },
        account: {
            address: owner,
            type: "local",
            source: "accessKey",
            accessKeyAddress: keyId,
        },
        prepareTransactionRequest: jest.fn().mockResolvedValue({
            ...fees,
            calls: [{ to: other }],
            feeToken: other,
        }),
        sendTransaction: jest.fn().mockResolvedValue(payment.transaction),
    };
    const keyed = {
        dialog: { signIn, revokeAccessKey },
        viem: jest.fn(() => client),
    };
    const permissions = jest.fn().mockReturnValue(access);
    const limit = jest.fn();
    const abi = require(viem).parseAbi([
        "function transferWithMemo(address to, uint256 amount, bytes32 memo)",
    ]);
    const adapter: SweepProvider = sweep({
        ...host,
        abi,
        keyedAccount: () => keyed,
        scope,
        limit,
        permissions,
    });
    const start = () => adapter.start(wallet, keep, signal);
    const next = async () => {
        const q = await quote(wallet, 200_000n);
        api.consume(q);
        return q;
    };
    return {
        ...base,
        adapter,
        start,
        next,
        keyed,
        client,
        session,
        access,
        permissions,
        fees,
        limit,
        abi,
        wallet,
        keep,
        keyId,
        expiry,
    };
}

test("automatic cash-out requires prior proof and a separate exact grant, and exposes only the plan", async () => {
    const {
        adapter,
        start,
        keyed,
        access,
        keep,
        wallet,
        signal,
        expiry,
        activation,
    } = await automatic();
    await expect(
        adapter.start({ ...wallet, address: other }, keep, signal)
    ).rejects.toThrow("proof");
    activation.isActive = false;
    await expect(start()).rejects.toThrow("proof");
    expect(keyed.dialog.signIn).not.toHaveBeenCalled();
    activation.isActive = true;
    const approval = start();
    expect(keyed.dialog.signIn).toHaveBeenCalledWith({
        mode: "popup",
        signal,
        accessKey: { ...access, expiry },
    });
    await expect(start()).rejects.toThrow("proof");
    const plan = await approval;
    expect(Object.isFrozen(plan)).toBe(true);
    expect(plan).toEqual({
        owner,
        to,
        keep,
        expires: expiry,
        remaining: SWEEP_CAP,
    });
});

test("rejects a widened, administrative, redirected or wrong-account key", async () => {
    const { start, session, keyed, access, permissions, client } =
        await automatic();
    for (const edit of [
        { chainId: 1 },
        { scopes: "any" },
        { limits: [{ token: OUSD, limit: SWEEP_CAP + 1n }] },
        { scopes: [{ ...access.scopes[0], recipients: [other] }] },
    ]) {
        permissions.mockReturnValueOnce({ ...access, ...edit });
        await expect(start()).rejects.toThrow("scope");
    }
    const key = session.accessKey;
    for (const edit of [
        { account: other },
        { keyAuthorization: { ...key.keyAuthorization, isAdmin: true } },
    ]) {
        keyed.dialog.signIn.mockResolvedValueOnce({
            ...session,
            accessKey: { ...key, ...edit },
        });
        await expect(start()).rejects.toThrow("scope");
    }
    expect(client.sendTransaction).not.toHaveBeenCalled();
});

test("automatic send signs only a consumed quote, checks live remaining and never falls back to the popup", async () => {
    const {
        api,
        adapter,
        start,
        quote,
        wallet,
        signal,
        keyed,
        client,
        session,
        abi,
        fees,
        limit,
        keyId,
        pay,
    } = await automatic();
    await start();
    const q = await quote(wallet, 200_000n);
    await expect(adapter.send(q, signal)).rejects.toThrow("scope");
    api.consume(q);
    await expect(adapter.send({ ...q }, signal)).rejects.toThrow("scope");
    await expect(adapter.send(q, signal)).resolves.toEqual(payment);
    expect(keyed.viem).toHaveBeenCalledWith({ session, retry: false });
    expect(client.sendTransaction).toHaveBeenCalledWith({
        ...fees,
        validBefore: Math.floor(Date.now() / 1000) + 30,
        feeToken: OUSD,
        calls: [
            {
                to: OUSD,
                data: require(viem).encodeFunctionData({
                    abi,
                    functionName: "transferWithMemo",
                    args: [to, q.units, q.memo],
                }),
            },
        ],
    });
    await expect(adapter.send(q, signal)).rejects.toThrow("scope");
    const second = await quote(wallet, 200_000n);
    api.consume(second);
    limit.mockResolvedValueOnce({ remaining: second.units + MAX_FEE - 1n });
    await expect(adapter.send(second, signal)).rejects.toThrow("scope");
    expect(limit).toHaveBeenCalledWith(owner, keyId);
    await adapter.revoke(signal);
    expect(keyed.dialog.revokeAccessKey).toHaveBeenCalledWith({
        mode: "popup",
        chainId: CHAIN,
        account: owner,
        accessKey: keyId,
        signal,
    });
    await expect(adapter.send(second, signal)).rejects.toThrow("expired");
    expect(client.sendTransaction).toHaveBeenCalledTimes(1);
    expect(pay).not.toHaveBeenCalled();
});

test("rechecks signer, gas cap, focus and fresh balance immediately before signing", async () => {
    const {
        adapter,
        start,
        next,
        client,
        fees,
        keyId,
        chain,
        keep,
        page,
        signal,
    } = await automatic();
    await start();
    client.account.accessKeyAddress = other;
    await expect(adapter.send(await next(), signal)).rejects.toThrow("account");
    client.account.accessKeyAddress = keyId;
    client.prepareTransactionRequest.mockResolvedValueOnce({
        ...fees,
        gas: 1_000_000n,
    });
    await expect(adapter.send(await next(), signal)).rejects.toThrow("fee");
    const q = await next();
    chain.readContract.mockResolvedValueOnce(keep + q.units + MAX_FEE - 1n);
    await expect(adapter.send(q, signal)).rejects.toThrow("scope");
    page.hasFocus.mockReturnValueOnce(true).mockReturnValueOnce(false);
    await expect(adapter.send(await next(), signal)).rejects.toThrow(
        "inactive"
    );
    const final = await next();
    const sending = adapter.send(final, signal);
    adapter.forget();
    await expect(sending).rejects.toThrow("scope");
    expect(client.sendTransaction).not.toHaveBeenCalled();
});

test("a lost submission response disables this key instead of retrying", async () => {
    const { adapter, start, next, signal, client, pay } = await automatic();
    await start();
    client.sendTransaction.mockRejectedValueOnce(Error("uncertain"));
    await expect(adapter.send(await next(), signal)).rejects.toThrow(
        "uncertain"
    );
    await expect(adapter.send(await next(), signal)).rejects.toThrow("expired");
    expect(client.sendTransaction).toHaveBeenCalledTimes(1);
    expect(pay).not.toHaveBeenCalled();
});
