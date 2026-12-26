/** @jest-environment node */
import { BigNumber, constants, providers, utils, Wallet } from "ethers";
import { setImmediate as nextTurn } from "timers/promises";
import * as history from "./walletActivity";
import { confirmsPayment, openWorldWallet, readWalletPreview } from "./tempo";

import { checkout, type CheckoutView } from "./checkout";
import { worldLimit, worldPayer, type Limit } from "./worldLimit";
import { getMetamaskProvider } from "@dapp/connect";
jest.mock("@dapp/connect", () => ({ getMetamaskProvider: jest.fn() }));
jest.mock("./worldLimit", () => ({
    ...jest.requireActual("./worldLimit"),
    worldLimit: jest.fn(),
    worldPayer: jest.fn(),
}));

const token = "0x20c0000000000000000000000000000000000001";
const owner = utils.getAddress("0x" + "a".repeat(40));
const recipient = utils.getAddress("0x" + "b".repeat(40));
const events = new utils.Interface([
    "event Transfer(address indexed from,address indexed to,uint256 amount)",
    "event Approval(address indexed from,address indexed to,uint256 amount)",
]);

function log(event = "Transfer", amount = 20000) {
    return {
        address: token,
        ...events.encodeEventLog(events.getEvent(event), [
            owner,
            recipient,
            amount,
        ]),
    };
}

test("only the exact AlphaUSD transfer confirms a two-cent drink", () => {
    const paid = log();
    const unrelated = [
        log("Approval"),
        log("Transfer", 19999),
        log("Transfer", 20001),
        { ...paid, address: recipient },
    ];
    expect(confirmsPayment([], owner, recipient, 2)).toBe(false);
    expect(confirmsPayment(unrelated, owner, recipient, 2)).toBe(false);
    expect(confirmsPayment([paid], recipient, recipient, 2)).toBe(false);
    expect(confirmsPayment([paid], owner, owner, 2)).toBe(false);
    expect(confirmsPayment([...unrelated, paid], owner, recipient, 2)).toBe(
        true
    );
});

beforeEach(() => {
    // These offline tests exercise signing, not recovery phrases. Use fresh
    // ethers wallets without spending the CI timeout on mnemonic derivation.
    jest.spyOn(Wallet, "createRandom").mockImplementation(
        () => new Wallet(utils.randomBytes(32))
    );
});

afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
});

test("a lost faucet reply recovers from balances, with separate owner and fee credits and no approval", async () => {
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const calls = new utils.Interface([
        "function balanceOf(address) view returns (uint256)",
        "function allowance(address,address) view returns (uint256)",
    ]);
    const requested: string[] = [];
    const funded = new Set<string>();
    jest.spyOn(rpc, "send").mockImplementation(async (method, params) => {
        if (method === "eth_chainId") return utils.hexValue(42431);
        if (method !== "tempo_fundAddress") throw Error("unexpected method");
        const [to] = params;
        requested.push(to);
        // Simulate a faucet credit followed by a dropped response, then
        // a rejected request for fees. Neither should cause a second POST.
        if (requested.length === 1) {
            funded.add(to);
            return new Promise(() => {});
        }
        if (requested.length === 2) throw Error("no credit");
        if (requested.length === 4)
            throw Object.assign(new Error("private RPC data"), { status: 429 });
        if (requested.length === 5) {
            setTimeout(() => funded.add(to), 20000);
            return [];
        }
        funded.add(to);
        throw Error("lost reply");
    });
    jest.spyOn(rpc, "call").mockImplementation(async (tx) => {
        const { name, args } = calls.parseTransaction({
            data: String(tx.data),
        });
        return calls.encodeFunctionResult(name, [
            name === "balanceOf" && funded.has(args[0]) ? 1000000 : 0,
        ]);
    });
    const submit = jest
        .spyOn(rpc, "sendTransaction")
        .mockRejectedValue(Error("no transfers"));
    const wallet = await openWorldWallet(
        { recipient, products: { lemonade: { name: "Lemonade", cents: 2 } } },
        false,
        new AbortController().signal,
        jest.fn()
    );
    jest.useFakeTimers();
    const ownerCredit = wallet.fund();
    await nextTurn();
    expect(requested).toEqual([wallet.address]);
    jest.advanceTimersByTime(6000);
    await expect(ownerCredit).resolves.toMatchObject({
        balance: 100,
        remaining: 0,
        needsFees: true,
    });
    await expect(wallet.allow(10)).rejects.toThrow("fee wallet");
    const feeError = expect(wallet.fund(true)).rejects.toThrow("fee wallet");
    await nextTurn();
    jest.advanceTimersByTime(36000);
    await feeError;
    expect(requested).toEqual([wallet.address, wallet.spender]);
    await expect(wallet.fund(true)).resolves.toMatchObject({
        balance: 100,
        remaining: 0,
        needsFees: false,
    });
    expect(requested).toEqual([wallet.address, wallet.spender, wallet.spender]);
    await expect(wallet.fund()).rejects.toMatchObject({
        address: wallet.address,
        fees: false,
        message: "Tempo is rate-limiting test funds. Wait before trying again.",
    });
    funded.delete(wallet.address);
    const late = wallet.fund();
    await nextTurn();
    jest.advanceTimersByTime(21000);
    await expect(late).resolves.toMatchObject({ balance: 100 });
    expect(requested).toHaveLength(5);
    expect(submit).not.toHaveBeenCalled();
    wallet.dispose();
});

test("a legacy external cap can only be spent or revoked and blocks an ambiguous payment", async () => {
    const chainId = utils.hexValue(42431);
    const shop = {
        recipient,
        products: { lemonade: { name: "Lemonade", cents: 2 } },
    };
    let saved: Limit | undefined;
    (worldLimit as jest.Mock).mockImplementation(async () => ({
        value: saved,
        save: async (value: Limit) => {
            saved = value;
        },
    }));
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const calls = new utils.Interface([
        "function balanceOf(address) view returns (uint256)",
        "function allowance(address,address) view returns (uint256)",
        "function approve(address,uint256) returns (bool)",
    ]);
    let allowed = constants.Zero;
    let active = owner;
    const walletCalls: string[] = [];
    const approvals: any[] = [];
    const request = jest.fn(async ({ method, params }) => {
        walletCalls.push(method);
        if (method === "eth_chainId") return chainId;
        if (method === "eth_accounts" || method === "eth_requestAccounts")
            return [active];
        if (method === "eth_sendTransaction") {
            const [tx] = params;
            const approval = calls.parseTransaction(tx);
            if (approval.name !== "approve")
                throw Error("Unexpected user request");
            allowed = approval.args[1];
            approvals.push(tx);
            return utils.id("approval");
        }
        throw Error("Unexpected wallet method " + method);
    });
    (getMetamaskProvider as jest.Mock).mockReturnValue({ request });
    jest.spyOn(rpc, "send").mockResolvedValue(chainId);
    jest.spyOn(rpc, "call").mockImplementation(async (tx) => {
        const { name } = calls.parseTransaction({ data: String(tx.data) });
        return calls.encodeFunctionResult(name, [
            name === "balanceOf" ? 1000000 : allowed,
        ]);
    });
    jest.spyOn(rpc, "getGasPrice").mockResolvedValue(BigNumber.from(1));
    jest.spyOn(rpc, "estimateGas").mockResolvedValue(BigNumber.from(80000));
    jest.spyOn(rpc, "getTransactionCount").mockResolvedValue(0);
    const recorded = jest
        .spyOn(history, "saveReceipt")
        .mockResolvedValue(undefined);
    const confirmed = jest.spyOn(rpc, "waitForTransaction").mockResolvedValue({
        status: 1,
        to: token,
        from: owner,
        transactionHash: utils.id("approval"),
    } as providers.TransactionReceipt);
    const send = jest
        .spyOn(rpc, "sendTransaction")
        .mockRejectedValue(Error("lost result"));
    const connect = (restore = false) =>
        openWorldWallet(shop, true, new AbortController().signal, jest.fn(), {
            account: owner,
            restore,
        });
    expect(await connect(true)).toBeUndefined();
    expect(walletCalls).toHaveLength(0);
    expect(saved).toBeUndefined();
    const wallet = await connect();
    expect(walletCalls).not.toContain("eth_requestAccounts");
    expect(saved.testKey).toBeUndefined();
    await expect(wallet.buyOnce("lemonade", "direct")).rejects.toThrow();
    await expect(wallet.allow(10)).rejects.toThrow();
    expect(approvals).toHaveLength(0);
    // Simulate a legacy, already-approved grant persisted by an older build.
    saved.remaining = 10;
    allowed = BigNumber.from(100000);
    wallet.dispose();
    walletCalls.length = 0;
    active = recipient;
    await expect(connect(true)).rejects.toThrow("same address");
    active = owner;
    const returning = await connect(true);
    expect(returning.spender).toBe(wallet.spender);
    expect((await returning.read()).remaining).toBe(10);
    const key = history.activityKey(owner, owner, shop);
    expect(recorded).not.toHaveBeenCalled();
    const paymentHash = utils.id("payment");
    send.mockResolvedValueOnce({
        hash: paymentHash,
    } as providers.TransactionResponse);
    confirmed.mockResolvedValueOnce({
        status: 1,
        to: token,
        from: returning.spender,
        transactionHash: paymentHash,
        logs: [log()],
    } as providers.TransactionReceipt);
    await returning.charge("lemonade", "confirmed");
    expect(recorded).toHaveBeenCalledWith(
        key,
        expect.objectContaining({
            hash: paymentHash,
            cents: 2,
            product: "lemonade",
        }),
        undefined
    );
    await expect(returning.charge("lemonade", "order")).rejects.toThrow(
        "lost result"
    );
    expect(saved.pending).toBe(true);
    returning.dispose();
    const interrupted = await connect(true);
    expect(await interrupted.read()).toMatchObject({
        remaining: 0,
        unexpectedApproval: true,
    });
    await expect(interrupted.charge("lemonade", "another")).rejects.toThrow(
        "Review"
    );
    expect(send).toHaveBeenCalledTimes(2);
    expect(recorded).toHaveBeenCalledTimes(1);
    expect(
        walletCalls.every((method) =>
            ["eth_accounts", "eth_chainId"].includes(method)
        )
    ).toBe(true);
    await interrupted.allow(0);
    expect(approvals).toHaveLength(1);
    expect(recorded).toHaveBeenLastCalledWith(
        key,
        expect.objectContaining({ cents: 0, product: undefined }),
        undefined
    );
    expect(allowed.isZero()).toBe(true);
    expect(saved.pending).toBe(false);
    interrupted.dispose();
});

test("an external allowance cannot raise a world's limit, even by one base unit", async () => {
    // Exercise real wallet signing with an in-process RPC stand-in. No network.
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const calls = new utils.Interface([
        "function balanceOf(address) view returns (uint256)",
        "function allowance(address,address) view returns (uint256)",
        "function approve(address,uint256) returns (bool)",
    ]);
    let allowance = constants.Zero;
    jest.spyOn(rpc, "send").mockResolvedValue(utils.hexValue(42431));
    jest.spyOn(rpc, "call").mockImplementation(async (tx) => {
        const input = calls.parseTransaction({ data: String(tx.data) });
        return calls.encodeFunctionResult(input.name, [
            input.name === "balanceOf" ? 1000000 : allowance,
        ]);
    });
    jest.spyOn(rpc, "getGasPrice").mockResolvedValue(BigNumber.from(1));
    jest.spyOn(rpc, "estimateGas").mockResolvedValue(BigNumber.from(80000));
    jest.spyOn(rpc, "getTransactionCount").mockResolvedValue(0);
    const visit = new AbortController();
    const wallet = await openWorldWallet(
        { recipient, products: { lemonade: { name: "Lemonade", cents: 2 } } },
        false,
        visit.signal,
        jest.fn()
    );
    const broadcast = jest
        .spyOn(rpc, "sendTransaction")
        .mockImplementation(async (raw) => {
            const tx = utils.parseTransaction(await raw);
            const approval = calls.parseTransaction(tx);
            expect(tx.from).toBe(wallet.address);
            expect(tx.to.toLowerCase()).toBe(token);
            expect(tx.value.isZero()).toBe(true);
            expect(tx.chainId).toBe(42431);
            expect(approval.name).toBe("approve");
            expect(approval.args[0]).toBe(wallet.spender);
            expect(approval.args[0]).not.toBe(recipient);
            allowance = approval.args[1];
            return { hash: tx.hash } as providers.TransactionResponse;
        });
    jest.spyOn(rpc, "waitForTransaction").mockResolvedValue({
        status: 1,
        to: token,
        from: wallet.address,
    } as providers.TransactionReceipt);

    await expect(wallet.charge("lemonade", "unapproved")).rejects.toThrow();
    await expect(wallet.allow(101)).rejects.toThrow();
    expect(broadcast).not.toHaveBeenCalled();
    await wallet.allow(10);
    expect(allowance.toNumber()).toBe(100000);
    allowance = allowance.add(1);
    expect(await wallet.read()).toMatchObject({
        remaining: 0,
        unexpectedApproval: true,
    });
    allowance = constants.MaxUint256;
    expect(await wallet.read()).toMatchObject({
        remaining: 0,
        unexpectedApproval: true,
    });
    await expect(wallet.charge("lemonade", "blocked")).rejects.toThrow();
    await expect(wallet.allow(10)).rejects.toThrow();
    expect(broadcast).toHaveBeenCalledTimes(1);
    await wallet.allow(0);
    expect(allowance.isZero()).toBe(true);
    visit.abort();
});

test("the header only reads the chosen test payer and distinguishes an RPC failure from a zero balance", async () => {
    const shop = {
        recipient,
        products: { lemonade: { name: "Lemonade", cents: 2 } },
    };
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const send = jest
        .spyOn(rpc, "send")
        .mockResolvedValue(utils.hexValue(42431));
    const call = jest
        .spyOn(rpc, "call")
        .mockResolvedValue(utils.hexZeroPad("0x00", 32));
    (worldPayer as jest.Mock).mockResolvedValue(null);
    expect(await readWalletPreview("google", shop)).toBeNull();
    expect(await readWalletPreview(owner, shop)).toBeNull();
    expect(send).not.toHaveBeenCalled();
    (worldPayer as jest.Mock).mockResolvedValue({
        address: owner,
        external: true,
    });
    expect(await readWalletPreview(owner, shop)).toEqual({
        address: owner,
        cents: 0,
        external: true,
    });
    (worldPayer as jest.Mock).mockResolvedValue({
        address: recipient,
        external: false,
    });
    call.mockResolvedValue(utils.hexZeroPad(utils.hexValue(129999), 32));
    expect(await readWalletPreview(owner, shop)).toEqual({
        address: recipient,
        cents: 12,
        external: false,
    });
    expect(String(call.mock.calls.at(-1)[0].data)).toContain(
        recipient.slice(2).toLowerCase()
    );
    call.mockRejectedValue(Error("offline"));
    expect((await readWalletPreview(owner, shop)).cents).toBeNull();
    expect(send.mock.calls.every(([method]) => method === "eth_chainId")).toBe(
        true
    );
});

test("a wallet login uses its provider and switches only on a deliberate action, never on the balance check", async () => {
    const shop = {
        recipient,
        products: { lemonade: { name: "Lemonade", cents: 2 } },
    };
    let chain = "0x1",
        active = owner;
    const calls: string[] = [];
    const request = jest.fn(async ({ method, params }) => {
        calls.push(method);
        if (method === "eth_accounts") return [active];
        if (method === "eth_chainId") return chain;
        if (method === "wallet_switchEthereumChain") {
            chain = params[0].chainId;
            return null;
        }
        throw Error("unexpected wallet method");
    });
    const login = {
        type: "ethereum",
        walletId: owner,
        eth: { request },
    } as any;
    const save = jest.fn();
    (worldLimit as jest.Mock).mockResolvedValue({ save });
    (getMetamaskProvider as jest.Mock).mockClear();
    const rpc = providers.StaticJsonRpcProvider.prototype;
    jest.spyOn(rpc, "send").mockResolvedValue(utils.hexValue(42431));
    const start = (restore: boolean) =>
        openWorldWallet(shop, false, new AbortController().signal, jest.fn(), {
            account: owner,
            restore,
            login,
        });
    await expect(start(true)).resolves.toBeUndefined();
    expect(calls).toHaveLength(0);
    expect(calls).not.toContain("wallet_switchEthereumChain");
    expect(save).not.toHaveBeenCalled();
    active = recipient;
    await expect(
        openWorldWallet(shop, true, new AbortController().signal, jest.fn(), {
            account: owner,
            login,
        })
    ).rejects.toThrow("same address");
    expect(calls).not.toContain("wallet_switchEthereumChain");
    active = owner;
    const w = await openWorldWallet(
        shop,
        true,
        new AbortController().signal,
        jest.fn(),
        { account: owner, login }
    );
    expect(chain).toBe(utils.hexValue(42431));
    expect(w.address).toBe(owner);
    expect(getMetamaskProvider).not.toHaveBeenCalled();
    expect(
        calls.filter((m) => m !== "eth_accounts" && m !== "eth_chainId")
    ).toEqual(["wallet_switchEthereumChain"]);
    w.dispose();
});

test("a cancelled balance precheck cannot send a late faucet request", async () => {
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const send = jest.spyOn(rpc, "send").mockImplementation(async (method) => {
        if (method === "eth_chainId") return utils.hexValue(42431);
        throw Object.assign(Error("unexpected request"), { status: 429 });
    });
    let release: () => void;
    const zero = utils.defaultAbiCoder.encode(["uint256"], [0]);
    jest.spyOn(rpc, "call")
        .mockResolvedValue(zero)
        .mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    release = () => resolve(zero);
                })
        );
    const wallet = await openWorldWallet(
        { recipient, products: { lemonade: { name: "Lemonade", cents: 2 } } },
        false,
        new AbortController().signal,
        jest.fn()
    );
    const request = new AbortController();
    const task = wallet.fund(false, request.signal);
    await nextTurn();
    request.abort();
    release();
    await expect(task).rejects.toThrow();
    expect(send.mock.calls.map(([method]) => method)).not.toContain(
        "tempo_fundAddress"
    );
    wallet.dispose();
});

test.each(["credited", "limited", "disabled"] as const)(
    "funding tracks a slow faucet reply and verifies the balance (%s)",
    async (outcome) => {
        const rpc = providers.StaticJsonRpcProvider.prototype;
        const calls = new utils.Interface([
            "function balanceOf(address) view returns (uint256)",
            "function allowance(address,address) view returns (uint256)",
        ]);
        const requested: string[] = [];
        let funded = false;
        let rejectReply: (err: unknown) => void;
        jest.spyOn(rpc, "send").mockImplementation(async (method, params) => {
            if (method === "eth_chainId") return utils.hexValue(42431);
            if (method !== "tempo_fundAddress")
                throw Error("unexpected method");
            requested.push(params[0]);
            return new Promise((_, reject) => {
                rejectReply = reject;
            });
        });
        const reads: number[] = [];
        jest.spyOn(rpc, "call").mockImplementation(async (tx) => {
            const { name, args } = calls.parseTransaction({
                data: String(tx.data),
            });
            const payer = name === "balanceOf" && args[0] === wallet.address;
            if (payer) reads.push(Date.now());
            // Start above zero. A positive but unchanged balance is not a credit.
            return calls.encodeFunctionResult(name, [
                payer ? (funded ? 2_000_000 : 1_000_000) : 0,
            ]);
        });
        const submit = jest
            .spyOn(rpc, "sendTransaction")
            .mockRejectedValue(Error("no transfer"));
        const wallet = await openWorldWallet(
            {
                recipient,
                products: { lemonade: { name: "Lemonade", cents: 2 } },
            },
            false,
            new AbortController().signal,
            jest.fn()
        );
        jest.useFakeTimers();
        const start = Date.now();
        let complete: number | undefined;
        const attempt = wallet.fund().then(
            (funds) => {
                complete = Date.now() - start;
                return funds;
            },
            (error) => {
                complete = Date.now() - start;
                return error;
            }
        );
        await nextTurn();
        expect(requested).toEqual([wallet.address]);
        if (outcome === "credited") funded = true;
        jest.advanceTimersByTime(500);
        await nextTurn();
        if (outcome === "credited") {
            const early = complete;
            // Let the original six-second implementation finish too.
            jest.advanceTimersByTime(5500);
            await nextTurn();
            rejectReply(new Error("late reply"));
            expect(await attempt).toMatchObject({
                balance: 200,
                remaining: 0,
                needsFees: true,
            });
            console.info(
                "Mock instant credit, missing acknowledgement, detected after",
                complete,
                "ms"
            );
            expect(early).toBe(500);
        } else {
            expect(complete).toBeUndefined();
            // This refusal arrives after the old response deadline.
            for (let i = 0; i < 6; i++) {
                jest.advanceTimersByTime(1000);
                await nextTurn();
            }
            rejectReply(
                outcome === "limited"
                    ? { status: 429 }
                    : { error: { code: -32601 } }
            );
            await nextTurn();
            const refusal = complete;
            jest.advanceTimersByTime(35000);
            await nextTurn();
            const result = await attempt;
            expect(result.message).toMatch(
                outcome === "limited" ? /rate-limiting/ : /unavailable/
            );
            expect(refusal).toBe(6500);
        }
        const total = reads.length;
        jest.advanceTimersByTime(40000);
        await nextTurn();
        expect(reads).toHaveLength(total);
        expect(requested).toEqual([wallet.address]);
        expect(submit).not.toHaveBeenCalled();
        wallet.dispose();
    }
);

test.each(["45", undefined])(
    "HTTP 429 with Retry-After %s survives the ethers adapter without a second submission",
    async (retryAfter) => {
        // Mock only HTTP. Mocking rpc.send skips ethers' own handling of 429.
        const transport = jest.requireActual<
            typeof import("@ethersproject/web/lib/geturl")
        >("@ethersproject/web/lib/geturl");
        let requests = 0;
        const observed: string[] = [];
        jest.spyOn(transport, "getUrl").mockImplementation(
            async (_url, opts) => {
                const { method, id } = JSON.parse(
                    utils.toUtf8String(opts.body)
                );
                observed.push(method);
                if (method === "tempo_fundAddress") {
                    requests++;
                    return {
                        statusCode: 429,
                        statusMessage: "Too Many Requests",
                        headers: retryAfter
                            ? { "retry-after": retryAfter }
                            : {},
                        body: utils.toUtf8Bytes("private response"),
                    };
                }
                const result =
                    method === "eth_chainId"
                        ? utils.hexValue(42431)
                        : method === "eth_call"
                        ? utils.hexZeroPad("0x00", 32)
                        : undefined;
                if (!result) throw Error("Unexpected method");
                return {
                    statusCode: 200,
                    statusMessage: "OK",
                    headers: {},
                    body: utils.toUtf8Bytes(
                        JSON.stringify({ jsonrpc: "2.0", id, result })
                    ),
                };
            }
        );
        let view: CheckoutView;
        const session = checkout(
            {
                recipient,
                products: { lemonade: { name: "Lemonade", cents: 2 } },
            },
            (state) => {
                view = state;
            },
            openWorldWallet,
            () => true
        );
        session.manage();
        await session.connect(false);
        expect(view.funds?.balance).toBe(0);
        jest.useFakeTimers();
        const pending = session.fund(false);
        await nextTurn();
        expect(requests).toBe(1);
        jest.advanceTimersByTime(1000);
        await nextTurn();
        const early = view.error;
        jest.advanceTimersByTime(29000);
        await pending;
        await session.fund(false);
        expect(requests).toBe(1);
        expect(
            observed.every((m) =>
                ["tempo_fundAddress", "eth_chainId", "eth_call"].includes(m)
            )
        ).toBe(true);
        expect(view.error).not.toContain("private response");
        expect(view.funding?.fees).toBe(false);
        session.dispose();
        expect({ early, final: view.error }).toEqual({
            early: expect.stringMatching(/rate-limiting/),
            final: expect.stringMatching(/rate-limiting/),
        });
    }
);

test("a direct purchase signs one exact transfer with the browser payer, never an approval", async () => {
    const rpc = providers.StaticJsonRpcProvider.prototype;
    const calls = new utils.Interface([
        "function balanceOf(address) view returns (uint256)",
        "function allowance(address,address) view returns (uint256)",
        "function transferWithMemo(address,uint256,bytes32)",
    ]);
    jest.spyOn(rpc, "send").mockResolvedValue(utils.hexValue(42431));
    jest.spyOn(rpc, "call").mockImplementation(async (tx) => {
        const { name, args } = calls.parseTransaction({
            data: String(tx.data),
        });
        return calls.encodeFunctionResult(name, [
            name === "balanceOf" && args[0] === wallet.address ? 1000000 : 0,
        ]);
    });
    jest.spyOn(rpc, "getGasPrice").mockResolvedValue(BigNumber.from(1));
    jest.spyOn(rpc, "estimateGas").mockResolvedValue(BigNumber.from(80000));
    jest.spyOn(rpc, "getTransactionCount").mockResolvedValue(0);
    const wallet = await openWorldWallet(
        { recipient, products: { lemonade: { name: "Lemonade", cents: 2 } } },
        false,
        new AbortController().signal,
        jest.fn()
    );
    const broadcast = jest
        .spyOn(rpc, "sendTransaction")
        .mockImplementation(async (raw) => {
            const tx = utils.parseTransaction(await raw);
            expect(tx.from).toBe(wallet.address);
            expect(tx.to.toLowerCase()).toBe(token);
            expect(tx.chainId).toBe(42431);
            expect(tx.value.isZero()).toBe(true);
            expect(tx.data).toBe(
                calls.encodeFunctionData("transferWithMemo", [
                    recipient,
                    20000,
                    utils.id("one"),
                ])
            );
            return { hash: tx.hash } as providers.TransactionResponse;
        });
    jest.spyOn(rpc, "waitForTransaction").mockResolvedValue({
        status: 1,
        to: token,
        from: wallet.address,
        logs: [
            {
                address: token,
                ...events.encodeEventLog(events.getEvent("Transfer"), [
                    wallet.address,
                    recipient,
                    20000,
                ]),
            },
        ],
    } as providers.TransactionReceipt);
    expect((await wallet.read()).needsFees).toBe(true);
    await wallet.buyOnce("lemonade", "one");
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect((await wallet.read()).remaining).toBe(0);
    await expect(wallet.charge("lemonade", "another")).rejects.toThrow();
    wallet.dispose();
});

test("closing checkout while an allowance is being estimated cannot broadcast it", async () => {
    const rpc = providers.StaticJsonRpcProvider.prototype;
    jest.spyOn(rpc, "send").mockResolvedValue(utils.hexValue(42431));
    jest.spyOn(rpc, "call").mockImplementation(async (tx) =>
        utils.defaultAbiCoder.encode(
            ["uint256"],
            [String(tx.data).startsWith("0x70a08231") ? 1000000 : 0]
        )
    );
    jest.spyOn(rpc, "getGasPrice").mockResolvedValue(BigNumber.from(1));
    jest.spyOn(rpc, "getTransactionCount").mockResolvedValue(0);
    const grant = new AbortController();
    const estimate = jest
        .spyOn(rpc, "estimateGas")
        .mockImplementation(async () => {
            grant.abort();
            return BigNumber.from(80000);
        });
    const broadcast = jest
        .spyOn(rpc, "sendTransaction")
        .mockRejectedValue(Error("unexpected"));
    const wallet = await openWorldWallet(
        { recipient, products: { lemonade: { name: "Lemonade", cents: 2 } } },
        false,
        new AbortController().signal,
        jest.fn()
    );
    await expect(wallet.allow(10, grant.signal)).rejects.toThrow();
    expect(estimate).toHaveBeenCalledTimes(1);
    expect(broadcast).not.toHaveBeenCalled();
    await expect(wallet.charge("lemonade", "late")).rejects.toThrow();
    wallet.dispose();
});
