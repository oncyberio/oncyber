/** @jest-environment jsdom */
import {
    acknowledgeWalletFunding,
    fundingLoginAddress,
    fundingWalletName,
    inspectWalletFunding,
    preferredFundingWallet,
    readFundingWallet,
    readFundingWallets,
    solanaFundingWallet,
    solanaFundingWallets,
    watchFundingWallets,
    type FundingPreference,
    requestWalletFunding,
    walletFundingPending,
} from "./walletFunding";
import { CHAIN, OUSD, RECIPIENT } from "./terms";

jest.mock("./terms", () => ({
    ...jest.requireActual("./terms"),
    ORIGIN: globalThis.location.origin,
}));
const owner = "0x" + "12".repeat(20);
const source = "0x" + "34".repeat(20);
const other = "0x" + "56".repeat(20);
const tx = "0x" + "ab".repeat(32);
const receipt = {
    transactionHash: tx,
    status: "0x1",
    blockHash: "0x" + "fe".repeat(32),
    to: OUSD,
    from: source,
};
const chainId = "0x" + CHAIN.toString(16);
const activation = { isActive: true };
const send = jest.fn();
const readBalance = jest.fn();
const word = (amount: bigint) => "0x" + amount.toString(16).padStart(64, "0");
const verify = jest.fn();
const request = jest.fn();
const original = [
    ["locks", navigator],
    ["userActivation", navigator],
    ["ethereum", window],
    ["phantom", window],
] as const;
const previous = original.map(([name, obj]) =>
    Object.getOwnPropertyDescriptor(obj, name)
);
let chain: string;
let accounts: string[];
let mined: unknown;
let inPool: unknown;
let switchError: unknown;
function setProvider(p: unknown) {
    Object.defineProperty(window, "ethereum", { configurable: true, value: p });
}
const deposit = (amount = "5.02") =>
    requestWalletFunding(owner, source, amount, () => {}, verify);
const methods = () => request.mock.calls.map(([r]) => r.method);

beforeEach(() => {
    localStorage.clear();
    jest.resetAllMocks();
    let locked = false;
    const locks = {
        request: async (_key, _opt, work) => {
            if (locked) return work(null);
            locked = true;
            try {
                return await work({});
            } finally {
                locked = false;
            }
        },
    };
    activation.isActive = true;
    Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: locks,
    });
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: activation,
    });
    setProvider({ isMetaMask: true, request });
    accounts = [source];
    chain = chainId;
    mined = null;
    inPool = null;
    switchError = null;
    send.mockResolvedValue(tx);
    readBalance.mockResolvedValue(word(15000000n));
    request.mockImplementation(async ({ method, params }) => {
        switch (method) {
            case "eth_accounts":
                return accounts;
            case "eth_chainId":
                return chain;
            case "eth_requestAccounts":
                return (accounts = [source]);
            case "wallet_switchEthereumChain":
                if (switchError) throw switchError;
                chain = params[0].chainId;
                return null;
            case "eth_call":
                return readBalance(...params);
            case "eth_sendTransaction":
                return send(...params);
            case "eth_getTransactionReceipt":
                return mined;
            case "eth_getTransactionByHash":
                return inPool;
            default:
                throw Error("unexpected wallet request");
        }
    });
});
afterEach(() => {
    localStorage.clear();
    original.forEach(([name, obj], i) =>
        previous[i]
            ? Object.defineProperty(obj, name, previous[i])
            : Reflect.deleteProperty(obj, name)
    );
    jest.restoreAllMocks();
});
test("detection never prompts and a foreground Connect never sends", async () => {
    accounts = [];
    expect(fundingWalletName()).toBe("MetaMask");
    expect(request).not.toHaveBeenCalled();
    expect(await readFundingWallet()).toBeUndefined();
    expect(methods()).toEqual(["eth_accounts", "eth_chainId"]);
    activation.isActive = false;
    await expect(readFundingWallet(true)).rejects.toThrow("unavailable");
    activation.isActive = true;
    await expect(readFundingWallet(true)).resolves.toEqual({
        address: source,
        name: "MetaMask",
        chainId: CHAIN,
    });
    expect(methods()).toEqual([
        "eth_accounts",
        "eth_chainId",
        "eth_requestAccounts",
        "eth_accounts",
        "eth_chainId",
    ]);
    expect(send).not.toHaveBeenCalled();
});
test("EIP-6963 detects the actual connected provider and never follows its replacement", async () => {
    const connected = { request };
    const announce = () =>
        window.dispatchEvent(
            new CustomEvent("eip6963:announceProvider", {
                detail: {
                    provider: connected,
                    info: { rdns: "io.metamask", name: "Untrusted HTML" },
                },
            })
        );
    const replacement = jest.fn();
    setProvider({ isPhantom: true, isMetaMask: true, request: replacement });
    window.addEventListener("eip6963:requestProvider", announce);
    try {
        expect(await readFundingWallet()).toEqual({
            address: source,
            chainId: CHAIN,
            name: "MetaMask",
        });
    } finally {
        window.removeEventListener("eip6963:requestProvider", announce);
    }
    await expect(deposit()).rejects.toThrow("account");
    expect(replacement).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
});
test.each([
    ["0.05", 50000n],
    ["1.1", 1100000n],
    ["5.02", 5020000n],
    ["15", 15000000n],
])("exact %s OUSD is the only requested transfer", async (amount, units) => {
    chain = "0x1";
    await readFundingWallet();
    readBalance.mockResolvedValueOnce(word(units));
    expect(await deposit(amount)).toBe(tx);
    expect(methods().indexOf("wallet_switchEthereumChain")).toBeLessThan(
        methods().indexOf("eth_call")
    );
    expect(readBalance).toHaveBeenCalledWith(
        { to: OUSD, data: "0x70a08231" + source.slice(2).padStart(64, "0") },
        "latest"
    );
    expect(request).toHaveBeenCalledWith({
        method: "wallet_switchEthereumChain",
        params: [{ chainId }],
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
        chainId,
        to: OUSD,
        from: source,
        value: "0x0",
        data:
            "0xa9059cbb" +
            owner.slice(2).padStart(64, "0") +
            units.toString(16).padStart(64, "0"),
    });
    expect(methods()).not.toContain("eth_requestAccounts");
    expect(methods().at(-1)).toBe("eth_sendTransaction");
    expect(verify).toHaveBeenCalledTimes(1);
    expect(walletFundingPending(owner, source)).toBe(tx);
    expect(walletFundingPending(owner, other)).toBeUndefined();
    expect(walletFundingPending(other, source)).toBeUndefined();
});
test.each(["0", "0.04", "0.051", "-5", "15.01", "3e1", "5 ", "1,1"])(
    "rejects %s before network or wallet changes",
    async (amount) => {
        await readFundingWallet();
        await expect(deposit(amount)).rejects.toThrow("invalid");
        expect(methods()).toEqual(["eth_accounts", "eth_chainId"]);
    }
);
test.each([owner, RECIPIENT, OUSD, "invalid", other])(
    "rejects unexpected source %s",
    async (source) => {
        await readFundingWallet();
        await expect(
            requestWalletFunding(owner, source, "1", jest.fn(), verify)
        ).rejects.toThrow("account");
        expect(send).not.toHaveBeenCalled();
    }
);
test.each([
    [4001, "cancelled"],
    [4902, "network"],
])("network change refusal %s never adds a chain", async (code, error) => {
    chain = "0x1";
    await readFundingWallet();
    switchError = { code };
    await expect(deposit()).rejects.toThrow(error);
    expect(methods()).not.toContain("wallet_addEthereumChain");
    expect(send).not.toHaveBeenCalled();
});
test.each(["chain", "source", "provider", "activation"])(
    "rechecks %s after verifying the recipient",
    async (change) => {
        await readFundingWallet();
        verify.mockImplementationOnce(() => {
            if (change === "source") accounts = [other];
            if (change === "provider") setProvider({ request });
            if (change === "chain") chain = "0x1";
            if (change === "activation") activation.isActive = false;
        });
        await expect(deposit()).rejects.toThrow();
        expect(send).not.toHaveBeenCalled();
        expect(walletFundingPending(owner, source)).toBeUndefined();
    }
);
test("a submitted hash does not count as settlement or permit resubmission", async () => {
    await readFundingWallet();
    await deposit();
    expect(await inspectWalletFunding(owner, source)).toBe(tx);
    for (const invalid of [
        null,
        { ...receipt, to: owner },
        { ...receipt, status: "0x2" },
        { ...receipt, from: other },
    ]) {
        mined = invalid;
        await expect(deposit()).rejects.toThrow("pending");
        await expect(acknowledgeWalletFunding(owner, source)).rejects.toThrow(
            "pending"
        );
    }
    expect(send).toHaveBeenCalledTimes(1);
    mined = receipt;
    expect(await inspectWalletFunding(owner, source)).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
});
test("an absent dropped hash requires review and a second negative lookup", async () => {
    await readFundingWallet();
    await deposit();
    await expect(acknowledgeWalletFunding(owner, source)).rejects.toThrow(
        "pending"
    );
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 300_100);
    expect(await inspectWalletFunding(owner, source)).toBe(tx);
    inPool = { hash: tx };
    await expect(acknowledgeWalletFunding(owner, source)).rejects.toThrow(
        "pending"
    );
    inPool = null;
    await acknowledgeWalletFunding(owner, source);
    expect(walletFundingPending(owner, source)).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
});
test("a refusal is safe to retry but a lost reply must be checked explicitly", async () => {
    await readFundingWallet();
    send.mockRejectedValueOnce({ code: 4001 }).mockRejectedValueOnce(
        new Error("lost")
    );
    await expect(deposit()).rejects.toThrow("cancelled");
    expect(walletFundingPending(owner, source)).toBeUndefined();
    await expect(deposit()).rejects.toThrow("pending");
    expect(await inspectWalletFunding(owner, source)).toBe("unknown");
    await expect(deposit()).rejects.toThrow("pending");
    await acknowledgeWalletFunding(owner, source);
    expect(walletFundingPending(owner, source)).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(2);
});
test("a second tab cannot clear an outstanding wallet prompt", async () => {
    await readFundingWallet();
    send.mockImplementationOnce(async () => {
        await expect(deposit()).rejects.toThrow("busy");
        await expect(acknowledgeWalletFunding(owner, source)).rejects.toThrow(
            "busy"
        );
        return tx;
    });
    await expect(deposit()).resolves.toBe(tx);
    expect(send).toHaveBeenCalledTimes(1);
});

test("a reconnect targets only the provider shown after passive discovery", async () => {
    const locked = jest.fn(async ({ method }) =>
        method === "eth_chainId" ? chainId : []
    );
    const metamask = { isMetaMask: true, request: locked };
    const phantom = { isPhantom: true, isMetaMask: true, request };
    setProvider({ providers: [metamask, phantom] });
    expect((await readFundingWallet()).name).toBe("Phantom");
    expect(fundingWalletName()).toBe("Phantom");
    accounts = [];
    expect(await readFundingWallet()).toBeUndefined();
    expect((await readFundingWallet(true)).name).toBe("Phantom");
    expect(
        locked.mock.calls.some(
            ([{ method }]) => method === "eth_requestAccounts"
        )
    ).toBe(false);
    expect(send).not.toHaveBeenCalled();
});

test.each([0n, 5019999n])(
    "insufficient OUSD by even one unit blocks the wallet prompt (%s)",
    async (balance) => {
        await readFundingWallet();
        readBalance.mockResolvedValueOnce(word(balance));
        await expect(deposit()).rejects.toThrow("source-funds");
        expect(send).not.toHaveBeenCalled();
        expect(walletFundingPending(owner, source)).toBeUndefined();
    }
);
test.each(["0x", "0x1", null, "0x" + "ff".repeat(33), "invalid"])(
    "an invalid balance is never presented as insufficient (%s)",
    async (bad) => {
        await readFundingWallet();
        readBalance.mockResolvedValueOnce(bad);
        await expect(deposit()).rejects.toThrow("source-balance");
        expect(send).not.toHaveBeenCalled();
        expect(walletFundingPending(owner, source)).toBeUndefined();
    }
);
test("failure reading source OUSD never sends", async () => {
    await readFundingWallet();
    readBalance.mockRejectedValueOnce(Error("offline"));
    await expect(deposit()).rejects.toThrow("source-balance");
    expect(send).not.toHaveBeenCalled();
});
test("a network change during balance lookup blocks submission", async () => {
    await readFundingWallet();
    readBalance.mockImplementationOnce(() => {
        chain = "0x1";
        return word(15000000n);
    });
    await expect(deposit()).rejects.toThrow("network");
    expect(send).not.toHaveBeenCalled();
});

function extension(account: string) {
    return {
        isMetaMask: true,
        request: jest.fn(async ({ method }) => {
            if (method === "eth_accounts") return [account];
            if (method === "eth_chainId") return chainId;
            throw Error("unexpected prompt");
        }),
    };
}
const login = (eth: unknown, walletId = source) =>
    ({
        type: "ethereum",
        walletId,
        eth,
        provider: "metamask",
    } as FundingPreference["connection"]);

test("the actual sign-in connector wins when two wallets expose the same account", async () => {
    const metamask = extension(source);
    const phantom = { isMetaMask: true, isPhantom: true, request };
    setProvider({ providers: [metamask, phantom] });
    const pref = { account: source, connection: login(phantom) };
    expect(fundingWalletName(pref)).toBe("Phantom");
    const choices = await readFundingWallets(pref, true);
    expect(choices.map((w) => w.name)).toEqual(["Phantom", "MetaMask"]);
    expect(choices[0].providerId).not.toBe(choices[1].providerId);
    expect(methods()).toEqual(["eth_accounts", "eth_chainId"]);
    expect(await deposit()).toBe(tx);
    expect(methodsOf(metamask)).toEqual(["eth_accounts", "eth_chainId"]);
});

test("a restored address shared by two extensions requires a choice without the original connector", async () => {
    const metamask = extension(source);
    const phantom = { isPhantom: true, request };
    setProvider({ providers: [metamask, phantom] });
    const pref = { account: source, destination: owner };
    const list = await readFundingWallets(pref, true);
    expect(preferredFundingWallet(list, pref)).toBeUndefined();
    await expect(deposit()).rejects.toThrow("wallet");
    expect(send).not.toHaveBeenCalled();
    expect(
        fundingLoginAddress({
            account: "google-user",
            linkedWallets: [source, other],
        })
    ).toBeUndefined();
    expect(
        fundingLoginAddress({ account: "google-user", linkedWallets: [source] })
    ).toBe(source);
});

test("a restored login matches an exposed address without opening either wallet", async () => {
    const metamask = extension(other);
    const phantom = { isPhantom: true, request };
    setProvider({ providers: [metamask, phantom] });
    const pref = { account: "google-user", defaultWallet: source };
    const list = await readFundingWallets(pref, true);
    expect(preferredFundingWallet(list, pref)).toMatchObject({
        name: "Phantom",
        address: source,
    });
    expect(list).toHaveLength(2);
    expect(methods()).toEqual(["eth_accounts", "eth_chainId"]);
    expect(fundingWalletName(pref)).toBe("Phantom");
    expect(send).not.toHaveBeenCalled();
});

test("an unmatched wallet stays unselected until explicitly chosen; losing that provider never falls through", async () => {
    const mm = extension(other);
    const ph = { isPhantom: true, request };
    const identity = { account: owner };
    setProvider({ providers: [mm, ph] });
    const list = await readFundingWallets(identity, true);
    expect(list).toHaveLength(2);
    expect(preferredFundingWallet(list, identity)).toBeUndefined();
    expect(await readFundingWallet(false, identity)).toBeUndefined();
    await expect(deposit()).rejects.toThrow("wallet");
    const pref = {
        ...identity,
        providerId: list[1].providerId,
        sourceAddress: source,
    };
    expect(await readFundingWallet(false, pref)).toMatchObject({
        name: "Phantom",
        address: source,
    });
    const menu = await readFundingWallets({ account: other });
    expect(menu[0].name).toBe("MetaMask");
    expect(fundingWalletName(pref)).toBe("Phantom");
    setProvider({ providers: [mm] });
    expect(fundingWalletName(pref)).toBeUndefined();
    await expect(deposit()).rejects.toThrow("account");
    expect(await readFundingWallet(false, pref)).toBeUndefined();
    await expect(readFundingWallet(true, pref)).rejects.toThrow("wallet");
    expect(send).not.toHaveBeenCalled();
    expect(methodsOf(mm)).not.toContain("eth_requestAccounts");
});

function methodsOf(p: ReturnType<typeof extension>) {
    return p.request.mock.calls.map(([r]) => r.method);
}

test("a pinned sender cannot change accounts without a new selection", async () => {
    const [wallet] = await readFundingWallets();
    const pref = { providerId: wallet.providerId, sourceAddress: source };
    await readFundingWallet(false, pref);
    accounts = [other];
    const list = await readFundingWallets(pref, true);
    expect(list[0].address).toBe(other);
    expect(preferredFundingWallet(list, pref)).toBeUndefined();
    await expect(deposit()).rejects.toThrow("wallet");
    expect(send).not.toHaveBeenCalled();
});

test("a login-only connector can be used until its provider is replaced", async () => {
    const eth = { request };
    const connection = login(eth);
    const pref = { connection, account: source };
    setProvider(extension(other));
    const match = await readFundingWallet(false, pref);
    expect(match.address).toBe(source);
    if (connection.type === "ethereum") connection.eth = extension(source);
    await expect(deposit()).rejects.toThrow("account");
    expect(send).not.toHaveBeenCalled();
});

test("a slow provider cannot switch the active sender or block discovery indefinitely", async () => {
    jest.useFakeTimers();
    try {
        const stalled = { request: () => new Promise(() => {}) };
        const active = { request, isPhantom: true };
        setProvider({ providers: [stalled, active] });
        const discover = readFundingWallets({ account: source }, true);
        await new Promise<void>((resolve) =>
            jest.requireActual("timers").setImmediate(resolve)
        );
        jest.advanceTimersByTime(2001);
        expect(await discover).toEqual([
            expect.objectContaining({ name: "Phantom", address: source }),
        ]);
        expect(send).not.toHaveBeenCalled();
    } finally {
        jest.useRealTimers();
    }
});

test("wallet events request a fresh passive lookup and are detached on close", () => {
    const callbacks = new Map<string, (...args: unknown[]) => void>();
    const eth = {
        request,
        on: (name, callback) => callbacks.set(name, callback),
        removeListener: (name, callback) => {
            if (callbacks.get(name) === callback) callbacks.delete(name);
        },
    };
    setProvider(eth);
    const refresh = jest.fn();
    const stop = watchFundingWallets(refresh);
    callbacks.get("accountsChanged")([other]);
    callbacks.get("chainChanged")("0x1");
    callbacks.get("disconnect")();
    expect(refresh.mock.calls).toEqual([[], [], []]);
    expect(request).not.toHaveBeenCalled();
    stop();
    expect(callbacks.size).toBe(0);
});

test("a connected Solana key is matched exactly and never treated as an EVM sender", async () => {
    const address = "So11111111111111111111111111111111111111112";
    const solana = {
        isConnected: true,
        isPhantom: true,
        publicKey: { toString: () => address },
        connect: jest.fn(),
    };
    Object.defineProperty(window, "phantom", {
        configurable: true,
        value: { solana },
    });
    expect(solanaFundingWallet({ account: address })).toEqual({
        address,
        name: "Phantom",
    });
    expect(
        solanaFundingWallet({ account: address.toLowerCase() })
    ).toBeUndefined();
    const connection = {
        type: "solana",
        walletId: address,
        wallet: solana,
    } as unknown as FundingPreference["connection"];
    const pref = { account: address.toLowerCase(), connection };
    expect(fundingLoginAddress(pref)).toBe(address);
    expect(solanaFundingWallet(pref)?.address).toBe(address);
    expect(await readFundingWallet(false, pref)).toBeUndefined();
    solana.isConnected = false;
    expect(solanaFundingWallet(pref)).toBeUndefined();
    expect(solana.connect).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
});

test("unrelated Solana accounts are manual choices only and duplicate public keys appear once", () => {
    const key = "So11111111111111111111111111111111111111112";
    const wallet = {
        connected: true,
        name: "Phantom",
        publicKey: { toString: () => key },
        connect: jest.fn(),
    };
    const pref = {
        account: source,
        connection: {
            type: "solana",
            walletId: key,
            wallet,
        } as unknown as FundingPreference["connection"],
    };
    Object.defineProperty(window, "phantom", {
        configurable: true,
        value: { solana: wallet },
    });
    expect(solanaFundingWallet(pref)).toBeUndefined();
    expect(solanaFundingWallets(pref)).toEqual([
        { name: "Phantom", address: key },
    ]);
    wallet.publicKey = { toString: () => "1".repeat(32) };
    expect(solanaFundingWallets(pref)).toEqual([]);
    expect(wallet.connect).not.toHaveBeenCalled();
});

test("an exposed destination is never proposed as the sender or offered again for reconnection", async () => {
    const pref = { destination: source };
    expect(await readFundingWallets(pref, true)).toEqual([]);
    expect(fundingWalletName(pref)).toBeUndefined();
    await expect(readFundingWallet(true, pref)).rejects.toThrow("wallet");
    expect(methods()).not.toContain("eth_requestAccounts");
    expect(send).not.toHaveBeenCalled();
});
test("eligibility is applied before binding the one usable source", async () => {
    const self = extension(owner);
    const ph = { isPhantom: true, request };
    setProvider({ providers: [self, ph] });
    const list = await readFundingWallets({ destination: owner }, true);
    expect(list.map((w) => w.name)).toEqual(["Phantom"]);
    expect(await deposit()).toBe(tx);
    expect(methodsOf(self)).not.toContain("eth_sendTransaction");
});

test("a stale sign-in reference cannot resurrect a removed extension", async () => {
    const ph = { isPhantom: true, request };
    setProvider(ph);
    const pref = { account: source, connection: login(ph) };
    const [wallet] = await readFundingWallets(pref, true);
    const pin = {
        ...pref,
        providerId: wallet.providerId,
        sourceAddress: wallet.address,
    };
    const replacement = extension(source);
    setProvider(replacement);
    const refresh = await readFundingWallets(pin, true);
    expect(refresh).toHaveLength(1);
    expect(preferredFundingWallet(refresh, pin)).toBeUndefined();
    await expect(deposit()).rejects.toThrow("wallet");
    expect(methodsOf(replacement)).not.toContain("eth_sendTransaction");
});

test("multiple wallets with no login match need a choice before funding", async () => {
    setProvider({
        providers: [{ isPhantom: true, request }, extension(other)],
    });
    const pref = { account: "google-user", destination: owner };
    const list = await readFundingWallets(pref, true);
    expect(list).toHaveLength(2);
    expect(preferredFundingWallet(list, pref)).toBeUndefined();
    await expect(deposit()).rejects.toThrow("wallet");
    const manual = {
        ...pref,
        providerId: list[0].providerId,
        sourceAddress: list[0].address,
    };
    expect(await readFundingWallet(false, manual)).toMatchObject({
        address: source,
        name: "Phantom",
    });
    expect(await deposit()).toBe(tx);
    expect(methods()).not.toContain("eth_requestAccounts");
});
