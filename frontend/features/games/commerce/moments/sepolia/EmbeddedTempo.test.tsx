/** @jest-environment jsdom */
import { act } from "react";
import { askEarly, connectEmbedded } from "./EmbeddedTempo";
import { reachTempo, sendEmbedded } from "./embeddedPayment";
import type { EmbeddedTempo } from "../../mainnet/embedded";
import {
    FOLLOW_UP,
    type PrivyFunding,
    type SwapReceipt,
} from "../../../birdwatch/privySwap";
import { OUSD } from "../../mainnet/terms";
import {
    readFundingWallet,
    walletFundingPending,
} from "../../mainnet/walletFunding";

const owner = "0x" + "12".repeat(20),
    account = "0x" + "34".repeat(20),
    memo = "0x" + "ab".repeat(32);
const app = { account, appId: "live", method: "wallet", oncyberSession: true };
const session = { ...app, jwt: "short-lived" };
const subject = "did:privy:buyer";
const verified = {
    ...app,
    subject,
    needs: "ready",
    walletId: "key",
    wallet: owner,
};
const mockSync = jest.fn();
const mockAccessToken = jest.fn();
const mockAuthenticated = jest.fn();
const mockCreate = jest.fn(),
    mockSign = jest.fn(),
    mockFund = jest.fn(),
    mockSwap = jest.fn(),
    mockGetAction = jest.fn(),
    mockListActions = jest.fn(),
    mockDisconnect = jest.fn(),
    mockPost = jest.fn();
let mockWallets: {
    linked: boolean;
    address: string;
    walletClientType: string;
}[] = [];
jest.mock("@env", () => ({
    nodeEnv: { TEMPO_MAINNET: true, TEMPO_EMBEDDED: true },
}));
jest.mock("../../mainnet/terms", () => ({
    ...jest.requireActual("../../mainnet/terms"),
    ORIGIN: globalThis.location.origin,
}));
jest.mock("viem/chains", () => ({ tempo: { id: 4217 }, mainnet: { id: 1 } }), {
    virtual: true,
});
const mockBirds = { quote: jest.fn(), observe: jest.fn() };
jest.mock("./birdPayment", () => ({ birdPayments: () => mockBirds }));
const mockIssued = new WeakSet();
jest.mock("../../../birdwatch/privySwap", () => ({
    ...jest.requireActual("../../../birdwatch/privySwap"),
    isPrivyFunding: (quote: unknown) => mockIssued.has(quote as object),
}));
jest.mock("./embeddedPayment", () => ({
    embeddedTerms: (_owner, request) => ({
        memo:
            typeof request === "string"
                ? request
                : request.photo ?? request.memo,
        expires: Math.floor(Date.now() / 1000) + 25,
    }),
    sendEmbedded: jest.fn(),
    reachTempo: jest.fn(),
}));
jest.mock(
    "@privy-io/react-auth",
    () => ({
        PrivyProvider: ({ children, config }) => {
            expect(config.embeddedWallets.ethereum.createOnLogin).toBe("off");
            expect(config.embeddedWallets.solana.createOnLogin).toBe("off");
            expect(config.defaultChain.id).toBe(4217);
            expect(config.supportedChains.map((c) => c.id)).toEqual([4217, 1]);
            expect(config.loginMethods).toBeUndefined();
            return children;
        },
        usePrivy: () => ({
            ready: true,
            authenticated: mockAuthenticated(),
            user: { id: "did:privy:buyer" },
            getAccessToken: mockAccessToken,
        }),
        useSubscribeToJwtAuthWithFlag: (options) => mockSync(options),
        useWallets: () => ({ ready: true, wallets: mockWallets }),
        useCreateWallet: () => ({ createWallet: mockCreate }),
        useFundWallet: () => ({ fundWallet: mockFund }),
        useAddFunds: () => ({ addFunds: mockFund }),
        useSwap: () => ({ swap: mockSwap }),
        useWalletActions: () => ({
            getAction: mockGetAction,
            listActions: mockListActions,
        }),
    }),
    { virtual: true }
);
jest.mock(
    "@privy-io/react-auth/tempo",
    () => ({
        useSignTransaction: () => ({ signTransaction: mockSign }),
    }),
    { virtual: true }
);
const mockConfirm = jest.fn();
jest.mock("@features/auth/confirmAccount", () => ({
    confirmQuietly: (account: string) => mockConfirm(account),
}));
const previous = globalThis.fetch;
let lifetime: AbortController;
const response = (data: unknown) => ({ ok: true, json: async () => data });
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.resetAllMocks();
    mockSync.mockReturnValue({ state: { status: "done" } });
    mockAuthenticated.mockReturnValue(true);
    mockAccessToken.mockResolvedValue("example");
    lifetime = new AbortController();
    mockWallets = [
        { linked: true, address: account, walletClientType: "metamask" },
        { linked: true, address: owner, walletClientType: "privy" },
    ];
    mockPost
        .mockResolvedValueOnce(response(app))
        .mockResolvedValueOnce(response(session))
        .mockResolvedValue(response(verified));
    globalThis.fetch = mockPost;
    (sendEmbedded as jest.Mock).mockImplementation(
        async (transfer, check, sign) => {
            check();
            await sign({ type: 118 });
            check();
            return { address: owner, transaction: transfer.memo };
        }
    );
    mockSign.mockResolvedValue({ signedTransaction: "0x76" });
});
afterEach(async () => {
    await act(async () => {
        lifetime.abort();
    });
    globalThis.fetch = previous;
});
async function start(expectedWallet?: string) {
    let result: Promise<EmbeddedTempo>;
    await act(async () => {
        result = connectEmbedded(
            account,
            lifetime.signal,
            mockDisconnect,
            expectedWallet
        );
        result.catch(() => {});
    });
    return result;
}
describe("a sign-in from before this site could open wallets", () => {
    const denied = {
        ok: false,
        status: 403,
        json: async () => ({ issue: "preview-login" }),
    };
    beforeEach(() => {
        mockPost
            .mockReset()
            .mockResolvedValueOnce(denied)
            .mockResolvedValueOnce(response(app))
            .mockResolvedValueOnce(response(session))
            .mockResolvedValue(response(verified));
    });
    test("is confirmed unseen when that is possible", async () => {
        mockConfirm.mockResolvedValue(true);
        await expect(start()).resolves.toMatchObject({ address: owner });
        expect(mockConfirm).toHaveBeenCalledWith(account);
    });
    test("otherwise says so, and never reaches Privy", async () => {
        mockConfirm.mockResolvedValue(false);
        await expect(start()).rejects.toThrow("preview-login");
        expect(mockPost).toHaveBeenCalledTimes(1);
        expect(mockSync).not.toHaveBeenCalled();
    });
});
describe("Privy bird funding", () => {
    const original = Object.getOwnPropertyDescriptor(
        navigator,
        "userActivation"
    );
    const activation = { isActive: true };
    const reference = "00000000-1111-4222-8333-000000000000";
    const units = 1_045_000n;
    const output = 451_100_000_000_000n;
    const id = "action_123";
    const receipt = (change: Partial<SwapReceipt> = {}): SwapReceipt => ({
        owner,
        units,
        output,
        reference,
        started: Date.now(),
        ...change,
    });
    function issued(change: Partial<PrivyFunding> = {}) {
        const quote: PrivyFunding = Object.freeze({
            owner,
            units,
            output,
            reference,
            recipient: owner,
            destination: 1,
            provider: "privy",
            estimated: output + 1n,
            expires: Math.floor(Date.now() / 1000) + 30,
            fee: 5000n,
            ...change,
        });
        mockIssued.add(quote);
        return quote;
    }
    function action(change: object = {}) {
        return {
            id,
            type: "swap",
            wallet_id: verified.walletId,
            reference_id: reference,
            caip2: "eip155:4217",
            destination_caip2: "eip155:1",
            input_token: OUSD.toLowerCase(),
            output_token: "native",
            destination_address: owner,
            created_at: new Date().toISOString(),
            status: "pending",
            input_amount: null,
            output_amount: null,
            ...change,
        };
    }
    beforeEach(() => {
        activation.isActive = true;
        Object.defineProperty(navigator, "userActivation", {
            configurable: true,
            value: activation,
        });
        mockSwap.mockResolvedValue(action());
    });
    afterEach(() => {
        if (original)
            Object.defineProperty(navigator, "userActivation", original);
        else Reflect.deleteProperty(navigator, "userActivation");
    });
    describe("a single reviewed observation and swap", () => {
        const sighting = Object.freeze({
            bird: 44,
            sanctuary: 2,
            name: "Ziggy",
            place: "The Last Light",
            fee: 441_540_000_000_000n,
            block: 35,
        });
        const payment = { address: owner, transaction: memo };
        const gas = { gas_asset: "OUSD", base_amount: "5000" };
        const delivered = (change: object = {}) =>
            action({
                status: "succeeded",
                input_amount: String(units),
                output_amount: String(output),
                gas,
                ...change,
            });
        const allow = () => true;
        async function prepare() {
            const wallet = await start();
            const abort = new AbortController();
            const { signal } = abort;
            const funding = issued();
            const before = jest.fn();
            mockBirds.quote.mockImplementation(async () =>
                Object.freeze({
                    owner,
                    sighting,
                    balance: 440_000_000_000n,
                    gas: 10_000_000_000_000n,
                    expires: Math.floor(Date.now() / 1000) + 45,
                })
            );
            mockBirds.observe.mockImplementation(
                async (_quote, _signal, check, sign, record, identify) => {
                    check();
                    await identify();
                    await sign({ type: 2, chainId: 1, from: owner });
                    await identify();
                    check();
                    record(payment);
                    return payment;
                }
            );
            const bird = await wallet.birdQuote(sighting, signal);
            const submit = () =>
                wallet.swap(funding, signal, jest.fn(), allow, bird);
            const poll = (read = signal, changes = {}) =>
                wallet.swapStatus(receipt({ actionId: id, ...changes }), read);
            const observe = () =>
                wallet.observe(bird, signal, before, allow, funding);
            return {
                wallet,
                abort,
                signal,
                bird,
                funding,
                submit,
                poll,
                observe,
                before,
            };
        }

        test("a verified fill permits one original observation after activation ends", async () => {
            const { submit, poll, observe, before, bird } = await prepare();
            await expect(submit()).resolves.toBe(id);
            activation.isActive = false;
            mockGetAction
                .mockResolvedValueOnce(action())
                .mockResolvedValueOnce(delivered());
            await expect(poll()).resolves.toEqual({ status: "pending" });
            await expect(poll()).resolves.toMatchObject({
                status: "delivered",
            });
            expect(mockSign).not.toHaveBeenCalled();
            const active = observe();
            await expect(observe()).rejects.toThrow();
            await expect(active).resolves.toEqual(payment);
            expect(mockBirds.observe.mock.calls[0][0]).toBe(bird);
            expect(before).toHaveBeenCalledWith(payment);
            mockGetAction.mockResolvedValueOnce(delivered());
            await poll();
            await expect(observe()).rejects.toThrow();
            expect(mockSign).toHaveBeenCalledTimes(1);
            expect(mockSwap).toHaveBeenCalledTimes(1);
        });

        test("only the most recent issued quote with enough minimum ETH can be paired", async () => {
            const { wallet, signal, bird, funding, submit } = await prepare();
            const swap = (q, b) => wallet.swap(q, signal, jest.fn(), allow, b);
            await expect(
                swap(funding, Object.freeze({ ...bird }))
            ).rejects.toThrow();
            await expect(
                swap(issued({ output: output - 1n }), bird)
            ).rejects.toThrow();
            activation.isActive = false;
            await expect(submit()).rejects.toThrow();
            activation.isActive = true;
            await wallet.birdQuote(sighting, signal);
            await expect(submit()).rejects.toThrow();
            expect(mockSwap).not.toHaveBeenCalled();
        });

        test.each([
            "not checked",
            "pending",
            "failed",
            "rejected",
            "short fill",
            "fee increase",
            "unknown fee",
            "other action",
            "other reference",
            "different minimum",
            "other signal",
            "re-quoted bird",
            "expired swap",
            "aborted",
            "unpaired swap",
        ])("no follow-up signature for %s", async (condition) => {
            const { wallet, signal, funding, submit, poll, observe, abort } =
                await prepare();
            if (condition === "unpaired swap")
                await wallet.swap(funding, signal, jest.fn(), allow);
            else await submit();
            activation.isActive = false;
            const other = new AbortController().signal;
            const changes: {
                reference?: string;
                actionId?: string;
                output?: bigint;
            } = {};
            if (condition === "other reference")
                changes.reference = "00000000-1111-4222-8333-000000000001";
            if (condition === "other action") changes.actionId = "other";
            if (condition === "different minimum") changes.output = output - 1n;
            if (condition !== "not checked") {
                const result = ["pending", "failed", "rejected"].includes(
                    condition
                )
                    ? action({ status: condition })
                    : delivered({
                          reference_id: changes.reference ?? reference,
                          id: changes.actionId ?? id,
                          output_amount: String(
                              condition === "short fill" ? output - 1n : output
                          ),
                          gas:
                              condition === "unknown fee"
                                  ? undefined
                                  : condition === "fee increase"
                                  ? { ...gas, base_amount: "5001" }
                                  : gas,
                      });
                mockGetAction.mockResolvedValueOnce(result);
                await poll(
                    condition === "other signal" ? other : signal,
                    changes
                );
            }
            if (condition === "re-quoted bird")
                await wallet.birdQuote(sighting, signal);
            if (condition === "aborted") abort.abort();
            const time = jest.spyOn(Date, "now");
            try {
                if (condition === "expired swap")
                    time.mockReturnValue((funding.expires + FOLLOW_UP) * 1000);
                await expect(observe()).rejects.toThrow();
            } finally {
                time.mockRestore();
            }
            expect(mockSign).not.toHaveBeenCalled();
        });
        test.each([
            "the wallet service is unreachable",
            "the page is in the background",
            "the account server is unreachable",
            "the account server has no answer",
        ])("a look at the swap while %s takes nothing back", async (when) => {
            const { submit, poll, observe, before } = await prepare();
            await submit();
            activation.isActive = false;
            const hidden = jest.spyOn(document, "hidden", "get");
            if (when === "the wallet service is unreachable")
                mockGetAction.mockRejectedValueOnce(Error("interrupted"));
            if (when === "the page is in the background")
                mockGetAction.mockImplementationOnce(async () => {
                    hidden.mockReturnValue(true);
                    return delivered();
                });
            if (when === "the account server is unreachable")
                mockPost
                    .mockRejectedValueOnce(TypeError("Failed to fetch"))
                    .mockRejectedValueOnce(TypeError("Failed to fetch"));
            if (when === "the account server has no answer")
                mockPost.mockResolvedValueOnce({
                    ok: false,
                    status: 502,
                    json: async () => {
                        throw Error("html");
                    },
                });
            await expect(poll()).rejects.toThrow();
            // Still hidden: refused before anything is asked.
            if (when === "the page is in the background")
                await expect(poll()).rejects.toThrow("unavailable");
            hidden.mockRestore();
            expect(mockDisconnect).not.toHaveBeenCalled();
            mockGetAction.mockResolvedValueOnce(delivered());
            await poll();
            await expect(observe()).resolves.toEqual(payment);
            expect(before).toHaveBeenCalledTimes(1);
            expect(mockSign).toHaveBeenCalledTimes(1);
            expect(mockSwap).toHaveBeenCalledTimes(1);
        });

        test("a swap that outlasts its price, sent as the page went to the back, still pays for the bird", async () => {
            const { submit, poll, observe, funding, bird } = await prepare();
            const hidden = jest.spyOn(document, "hidden", "get");
            mockSwap.mockImplementationOnce(async () => {
                hidden.mockReturnValue(true);
                return action();
            });
            await expect(submit()).resolves.toBe(id);
            hidden.mockRestore();
            activation.isActive = false;
            const last = (Math.min(funding.expires, bird.expires) + 119) * 1000;
            const time = jest.spyOn(Date, "now").mockReturnValue(last);
            try {
                mockGetAction.mockResolvedValueOnce(
                    delivered({ created_at: new Date(last).toISOString() })
                );
                await poll(undefined, { started: last - 90_000 });
                await expect(observe()).resolves.toEqual(payment);
                // The transaction itself is held to the same deadline.
                expect(mockBirds.observe.mock.calls[0][6]).toBe(
                    bird.expires + FOLLOW_UP
                );
            } finally {
                time.mockRestore();
            }
            expect(mockSign).toHaveBeenCalledTimes(1);
        });

        test("a limit removed while the swap was being sent leaves the ETH and no approval", async () => {
            const { wallet, signal, funding, bird, poll, observe } =
                await prepare();
            let allowed = true;
            mockSwap.mockImplementationOnce(async () => {
                allowed = false;
                return action();
            });
            await expect(
                wallet.swap(funding, signal, jest.fn(), () => allowed, bird)
            ).resolves.toBe(id);
            mockGetAction.mockResolvedValueOnce(delivered());
            await expect(poll()).resolves.toMatchObject({
                status: "delivered",
            });
            await expect(observe()).rejects.toThrow("unavailable");
            expect(mockSign).not.toHaveBeenCalled();
        });

        test.each(["bird", "funding", "signal", "permission"])(
            "a different %s at signing invalidates the approval",
            async (condition) => {
                const {
                    wallet,
                    signal,
                    funding,
                    bird,
                    submit,
                    poll,
                    observe,
                    before,
                } = await prepare();
                await submit();
                mockGetAction.mockResolvedValueOnce(delivered());
                await poll();
                // Even a fresh gesture must not make a mismatched combined
                // approval fall back to the general direct purchase path.
                await expect(
                    wallet.observe(
                        condition === "bird"
                            ? Object.freeze({ ...bird })
                            : bird,
                        condition === "signal"
                            ? new AbortController().signal
                            : signal,
                        before,
                        () => condition !== "permission",
                        condition === "funding" ? issued() : funding
                    )
                ).rejects.toThrow();
                activation.isActive = false;
                await expect(observe()).rejects.toThrow();
                expect(mockSign).not.toHaveBeenCalled();
            }
        );
    });

    test("journals before submitting exact-input OUSD once from the attested wallet", async () => {
        const payer = await start(),
            q = issued(),
            before = jest.fn();
        const send = (quote: PrivyFunding) =>
            payer.swap(quote, lifetime.signal, before, () => true);
        await expect(send({ ...q })).rejects.toThrow("invalid");
        await expect(send(issued({ owner: account }))).rejects.toThrow(
            "invalid"
        );
        await expect(send(issued({ recipient: account }))).rejects.toThrow(
            "invalid"
        );
        await expect(
            payer.swap(q, lifetime.signal, undefined, () => true)
        ).rejects.toThrow("invalid");
        await expect(
            payer.swap(q, lifetime.signal, before, undefined)
        ).rejects.toThrow("invalid");
        activation.isActive = false;
        await expect(send(q)).rejects.toThrow("unavailable");
        activation.isActive = true;
        expect(before).not.toHaveBeenCalled();
        const active = send(q);
        await expect(send(q)).rejects.toThrow("unavailable");
        await expect(active).resolves.toBe(id);
        await expect(send(q)).rejects.toThrow("expired");
        await expect(send(issued())).rejects.toThrow("expired");
        expect(mockSwap.mock.calls).toEqual([
            [
                verified.walletId,
                {
                    source: {
                        caip2: "eip155:4217",
                        asset_address: OUSD.toLowerCase(),
                    },
                    destination: {
                        caip2: "eip155:1",
                        asset_address: "native",
                        destination_address: owner,
                    },
                    amount_type: "exact_input",
                    base_amount: units.toString(),
                    slippage_bps: 50,
                    reference_id: reference,
                    nonce: reference,
                },
            ],
        ]);
        expect(before).toHaveBeenCalledTimes(1);
        expect(before.mock.invocationCallOrder[0]).toBeLessThan(
            mockSwap.mock.invocationCallOrder[0]
        );
        expect(mockSign).not.toHaveBeenCalled();
        expect(sendEmbedded).not.toHaveBeenCalled();
        expect(payer).not.toHaveProperty("walletId");
    });
    test.each([
        "rebound",
        "lost permission",
        "aborted",
        "journal error",
        "journal revoked",
        "async journal",
        "late abort",
        "invalid response",
    ])("stops for %s and never retries an attempted swap", async (when) => {
        const payer = await start(),
            q = issued();
        let allowed = true;
        const abort = new AbortController();
        mockPost.mockImplementationOnce(async () => {
            if (when === "lost permission") allowed = false;
            if (when === "aborted") abort.abort();
            return response(
                when === "rebound"
                    ? { ...verified, walletId: "other" }
                    : verified
            );
        });
        const before = jest.fn(() => {
            if (when === "journal error") throw Error("storage");
            if (when === "journal revoked") allowed = false;
            if (when === "async journal") return Promise.resolve();
        });
        mockSwap.mockImplementationOnce(async () => {
            if (when === "late abort") abort.abort();
            return action(
                when === "invalid response" ? { wallet_id: "other" } : {}
            );
        });
        const submit = () => payer.swap(q, abort.signal, before, () => allowed);
        await act(async () => {
            await expect(submit()).rejects.toThrow();
        });
        const submitted = ["late abort", "invalid response"].includes(when);
        expect(mockSwap).toHaveBeenCalledTimes(submitted ? 1 : 0);
        if (submitted) {
            await expect(submit()).rejects.toThrow();
            expect(mockSwap).toHaveBeenCalledTimes(1);
        }
    });
    test("reconciles a lost response by reference without another submission", async () => {
        const payer = await start(),
            q = issued(),
            before = jest.fn();
        mockSwap.mockRejectedValueOnce(Error("timeout"));
        const send = () => payer.swap(q, lifetime.signal, before, () => true);
        await expect(send()).rejects.toThrow();
        await expect(send()).rejects.toThrow("expired");
        const r = receipt();
        mockListActions
            .mockResolvedValueOnce({ data: [], next_cursor: null })
            .mockResolvedValueOnce({
                data: [action({ reference_id: "unrelated" })],
                next_cursor: "page2",
            })
            .mockResolvedValueOnce({
                data: [
                    action({
                        status: "succeeded",
                        input_amount: String(units),
                        output_amount: String(output - 37n),
                        gas: { gas_asset: "OUSD", base_amount: "751" },
                    }),
                ],
                next_cursor: null,
            });
        await expect(payer.swapStatus(r, lifetime.signal)).resolves.toEqual({
            status: "pending",
        });
        await expect(payer.swapStatus(r, lifetime.signal)).resolves.toEqual({
            status: "delivered",
            actionId: id,
            output: output - 37n,
            gas: 751n,
        });
        expect(mockListActions).toHaveBeenLastCalledWith(verified.walletId, {
            type: "swap",
            limit: 50,
            cursor: "page2",
        });
        expect(mockGetAction).not.toHaveBeenCalled();
        expect(mockSwap).toHaveBeenCalledTimes(1);
        expect(before).toHaveBeenCalledTimes(1);
    });
    test("checks a saved ID with the same wallet and never substitutes estimated gas for actual gas", async () => {
        const payer = await start(),
            r = receipt({ actionId: id });
        const poll = () => payer.swapStatus(r, lifetime.signal);
        for (const status of ["pending", "failed", "rejected"]) {
            mockGetAction.mockResolvedValueOnce(action({ status }));
            await expect(poll()).resolves.toEqual({ status });
        }
        mockGetAction.mockResolvedValueOnce(
            action({
                status: "succeeded",
                input_amount: String(units),
                output_amount: String(output + 10n),
                estimated_gas: { gas_asset: "OUSD", base_amount: "1000" },
                gas: { gas_asset: "ETH", base_amount: "2000" },
            })
        );
        await expect(poll()).resolves.toEqual({
            status: "delivered",
            output: output + 10n,
            actionId: id,
        });
        expect(mockGetAction).toHaveBeenCalledWith(verified.walletId, id);
        expect(mockListActions).not.toHaveBeenCalled();
        expect(mockSwap).not.toHaveBeenCalled();
    });
    test("reconciles actual Tempo gas in whole microdollars", async () => {
        const payer = await start(),
            r = receipt({ actionId: id });
        mockGetAction.mockResolvedValueOnce(
            action({
                status: "succeeded",
                input_amount: String(units),
                output_amount: String(output),
                estimated_gas: { gas_asset: "OUSD", base_amount: "1000" },
                gas: {
                    gas_asset: "USD",
                    base_amount: "710000000000050",
                    amount: "0.000710000000000050",
                },
            })
        );
        await expect(
            payer.swapStatus(r, lifetime.signal)
        ).resolves.toMatchObject({
            status: "delivered",
            gas: 711n,
        });
    });
    test("rejects mismatched or incomplete actions and never infers unsettled amounts", async () => {
        const payer = await start(),
            r = receipt({ actionId: id });
        for (const change of [
            { type: "transfer" },
            { status: "unknown" },
            { id: "other" },
            { wallet_id: "other" },
            { reference_id: "other" },
            { caip2: "eip155:1" },
            { input_token: owner },
            { destination_caip2: "eip155:10" },
            { output_token: OUSD },
            { destination_address: account },
            { created_at: "no" },
            { created_at: new Date(r.started - 3600000).toISOString() },
            { created_at: new Date(r.started + 3600000).toISOString() },
            { input_amount: null },
            { input_amount: String(units + 1n) },
            { output_amount: null },
            { output_amount: "0" },
            { output_amount: "-1" },
            { output_amount: "1.0" },
            { output_amount: 42 },
            { gas: { gas_asset: "OUSD", base_amount: "?" } },
            { gas: { gas_asset: "USD", base_amount: "5", amount: "0.05" } },
        ]) {
            mockGetAction.mockResolvedValueOnce(
                action({
                    status: "succeeded",
                    input_amount: String(units),
                    output_amount: String(output),
                    ...change,
                })
            );
            await expect(payer.swapStatus(r, lifetime.signal)).rejects.toThrow(
                "unconfirmed"
            );
        }
        expect(mockSwap).not.toHaveBeenCalled();
    });
    test("a saved reference is never a permission, and ambiguity or cancellation remains unresolved", async () => {
        const payer = await start(),
            r = receipt();
        await expect(
            payer.swapStatus({ ...r, owner: account }, lifetime.signal)
        ).rejects.toThrow();
        await expect(
            payer.swapStatus({ ...r, actionId: "../other" }, lifetime.signal)
        ).rejects.toThrow();
        expect(mockGetAction).not.toHaveBeenCalled();
        expect(mockListActions).not.toHaveBeenCalled();
        mockListActions.mockResolvedValueOnce({
            data: [action(), action({ id: "dup" })],
        });
        await expect(payer.swapStatus(r, lifetime.signal)).rejects.toThrow(
            "unconfirmed"
        );
        const abort = new AbortController();
        mockListActions.mockImplementationOnce(async () => {
            abort.abort();
            return { data: [], next_cursor: "more" };
        });
        await expect(payer.swapStatus(r, abort.signal)).rejects.toThrow();
        expect(mockListActions).toHaveBeenCalledTimes(2);
        expect(mockSwap).not.toHaveBeenCalled();
    });
});

test("only creates on a verified commerce choice and revalidates the exact signer", async () => {
    const signer = mockWallets.pop();
    mockPost.mockResolvedValueOnce(
        response({ ...app, subject, needs: "create" })
    );
    mockCreate.mockImplementation(async () => {
        mockWallets.push(signer);
        return { address: owner };
    });
    const payer = await start();
    expect(payer.address).toBe(owner);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockSign).not.toHaveBeenCalled();
    await payer.once(memo, lifetime.signal);
    expect(mockSign).toHaveBeenCalledWith({
        wallet: mockWallets[1],
        transaction: { type: 118 },
    });
    await expect(payer.once(memo, lifetime.signal)).rejects.toThrow("expired");
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(mockDisconnect).not.toHaveBeenCalled();
});
test.each(["external", "ambiguous"])(
    "an %s wallet cannot replace the verified signer",
    async (kind) => {
        if (kind === "external") mockWallets.pop();
        else
            mockWallets.push({
                ...mockWallets[1],
                address: "0x" + "99".repeat(20),
            });
        jest.useFakeTimers("legacy");
        try {
            let pending: Promise<EmbeddedTempo>;
            await act(async () => {
                pending = connectEmbedded(
                    account,
                    lifetime.signal,
                    mockDisconnect
                );
                pending.catch(() => {});
            });
            await act(async () => {
                jest.advanceTimersByTime(5100);
                await expect(pending).rejects.toThrow("preview-sync");
            });
            expect(mockCreate).not.toHaveBeenCalled();
            expect(mockSign).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    }
);
/** Signs after this much of the page's clock has passed. */
function signIn(ms: number) {
    let passed = 0;
    const clock = jest
        .spyOn(performance, "now")
        .mockImplementation(() => 1000 + passed);
    mockSign.mockImplementationOnce(async () => {
        passed = ms;
        return { signedTransaction: "0x76" };
    });
    return clock;
}
test("wallet rebinding during a slow signature stops broadcast and disconnects", async () => {
    const payer = await start();
    const clock = signIn(3100);
    mockPost
        .mockResolvedValueOnce(response(verified))
        .mockResolvedValueOnce(response({ ...verified, walletId: "other" }));
    await act(async () => {
        await expect(payer.once(memo, lifetime.signal)).rejects.toThrow(
            "account"
        );
    });
    clock.mockRestore();
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
});
test("a quick signature needs one fresh answer about who is paying", async () => {
    const payer = await start();
    mockPost.mockClear();
    const clock = signIn(400);
    await payer.once(memo, lifetime.signal);
    clock.mockRestore();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mockPost.mock.calls[0][1].body).action).toBe("verify");
    await payer.once("0x" + "cd".repeat(32), lifetime.signal);
    expect(mockPost).toHaveBeenCalledTimes(2);
});
test("the limit and the person are asked at once, and nothing signs before both agree", async () => {
    const payer = await start();
    const steps: string[] = [];
    let person: () => void, limit: () => void;
    mockPost.mockClear();
    mockPost.mockImplementationOnce(() => {
        steps.push("person");
        return new Promise((resolve) => {
            person = () => resolve(response(verified));
        });
    });
    mockSign.mockImplementation(async () => {
        steps.push("sign");
        return { signedTransaction: "0x76" };
    });
    const paying = payer.once(
        memo,
        lifetime.signal,
        undefined,
        () => true,
        () => {
            steps.push("limit");
            return new Promise<void>((resolve) => (limit = resolve));
        }
    );
    await act(async () => {});
    expect(steps.sort()).toEqual(["limit", "person"]);
    limit();
    await act(async () => {});
    expect(mockSign).not.toHaveBeenCalled();
    person();
    await paying;
    expect(mockSign).toHaveBeenCalledTimes(1);
});
describe("an answer asked for early", () => {
    const actions = () =>
        mockPost.mock.calls.map(([, req]) => JSON.parse(req.body).action);
    test("saves the wallet one wait, once, and only for the same account", async () => {
        askEarly(account);
        await start();
        expect(actions()).toEqual(["available", "session", "verify"]);
        // It has been used. A second connection asks for itself.
        mockPost
            .mockClear()
            .mockResolvedValueOnce(response(app))
            .mockResolvedValueOnce(response(session));
        await start();
        expect(actions()).toEqual(["available", "session", "verify"]);
        mockPost
            .mockClear()
            .mockResolvedValueOnce(response({ ...app, account: owner }))
            .mockResolvedValueOnce(response(app))
            .mockResolvedValueOnce(response(session));
        askEarly(owner);
        await start();
        expect(actions()).toEqual([
            "available",
            "available",
            "session",
            "verify",
        ]);
    });
    test("is asked again when it failed or went stale", async () => {
        mockPost
            .mockReset()
            .mockRejectedValueOnce(Error("offline"))
            .mockResolvedValueOnce(response(app))
            .mockResolvedValueOnce(response(session))
            .mockResolvedValue(response(verified));
        askEarly(account);
        await start();
        expect(actions()).toEqual([
            "available",
            "available",
            "session",
            "verify",
        ]);
        mockPost
            .mockClear()
            .mockResolvedValueOnce(response(app))
            .mockResolvedValueOnce(response(app))
            .mockResolvedValueOnce(response(session));
        askEarly(account);
        const later = performance.now() + 61_000;
        const clock = jest.spyOn(performance, "now").mockReturnValue(later);
        try {
            await start();
        } finally {
            clock.mockRestore();
        }
        expect(actions().slice(0, 3)).toEqual([
            "available",
            "available",
            "session",
        ]);
    });
    test("can't change the app or the login that the session names", async () => {
        mockPost
            .mockReset()
            .mockResolvedValueOnce(response({ ...app, appId: "other" }))
            .mockResolvedValueOnce(response(session));
        askEarly(account);
        await expect(start()).rejects.toThrow("account");
        expect(mockSync).not.toHaveBeenCalled();
    });
});
test("waking the wallet reads who is paying, signs nothing, and a failure keeps the session", async () => {
    const payer = await start();
    mockPost.mockClear();
    await payer.prepare();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(reachTempo).toHaveBeenCalledTimes(1);
    mockPost.mockRejectedValueOnce(Error("offline"));
    (reachTempo as jest.Mock).mockRejectedValueOnce(Error("offline"));
    await payer.prepare();
    mockPost.mockResolvedValueOnce(
        response({ ...verified, walletId: "other" })
    );
    await payer.prepare();
    expect(mockSign).not.toHaveBeenCalled();
    expect(mockDisconnect).not.toHaveBeenCalled();
    // The payment still asks for itself.
    mockPost.mockClear();
    await payer.once(memo, lifetime.signal);
    expect(mockPost).toHaveBeenCalledTimes(1);
});
test("a limit that can't be set aside stops the payment before it is signed", async () => {
    const payer = await start();
    await expect(
        payer.once(
            memo,
            lifetime.signal,
            undefined,
            () => true,
            async () => {
                throw Error("limit");
            }
        )
    ).rejects.toThrow("limit");
    expect(mockSign).not.toHaveBeenCalled();
    expect(mockDisconnect).not.toHaveBeenCalled();
});
test.each([
    ["the server can't be reached", () => Promise.reject(TypeError("offline"))],
    [
        "the server has no answer",
        async () => ({ ok: false, status: 503, json: async () => ({}) }),
    ],
])(
    "nothing is signed when %s, and the wallet stays open for another try",
    async (_when, answer) => {
        const payer = await start();
        mockPost.mockImplementation(answer);
        await act(async () => {
            await expect(payer.once(memo, lifetime.signal)).rejects.toThrow(
                "unavailable"
            );
        });
        expect(mockSign).not.toHaveBeenCalled();
        expect(mockDisconnect).not.toHaveBeenCalled();
        mockPost.mockResolvedValue(response(verified));
        const next = "0x" + "cd".repeat(32);
        await payer.once(next, lifetime.signal);
        expect(mockSign).toHaveBeenCalledTimes(1);
    }
);
test("a connection that drops is asked over once, and the payment goes on", async () => {
    const payer = await start();
    mockPost.mockClear().mockRejectedValueOnce(TypeError("Failed to fetch"));
    await payer.once(memo, lifetime.signal);
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockPost.mock.calls[1]).toEqual(mockPost.mock.calls[0]);
    expect(mockSign).toHaveBeenCalledTimes(1);
});
test("a payment that was called off is not asked about again", async () => {
    const payer = await start();
    const abort = new AbortController();
    mockPost.mockClear().mockImplementationOnce(async () => {
        abort.abort();
        throw TypeError("Failed to fetch");
    });
    await expect(payer.once(memo, abort.signal)).rejects.toThrow();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockSign).not.toHaveBeenCalled();
    expect(mockDisconnect).not.toHaveBeenCalled();
});
test("a wallet that stalls holds up no other payment, and its late signature is never sent", async () => {
    const payer = await start();
    const abort = new AbortController();
    let sign: (signed: object) => void;
    mockSign.mockImplementationOnce(
        () => new Promise((resolve) => (sign = resolve))
    );
    const signed = jest.fn();
    (sendEmbedded as jest.Mock).mockImplementation(
        async (transfer, check, signNow) => {
            signed(await signNow({ type: 118 }), transfer.memo);
            check();
            return { address: owner, transaction: transfer.memo };
        }
    );
    const stalled = payer.once(memo, abort.signal);
    stalled.catch(() => {});
    await act(async () => {});
    expect(mockSign).toHaveBeenCalledTimes(1);
    const next = "0x" + "cd".repeat(32);
    await expect(payer.once(next, lifetime.signal)).rejects.toThrow(
        "unavailable"
    );
    abort.abort();
    await expect(stalled).rejects.toThrow("unavailable");
    await payer.once(next, lifetime.signal);
    sign({ signedTransaction: "0x76ff" });
    await act(async () => {});
    expect(signed.mock.calls).toEqual([["0x76", next]]);
    expect(mockDisconnect).not.toHaveBeenCalled();
});
test("being told it is someone else ends the wallet session", async () => {
    const payer = await start();
    mockPost.mockResolvedValueOnce({ ok: false, status: 409 });
    await act(async () => {
        await expect(payer.once(memo, lifetime.signal)).rejects.toThrow(
            "account"
        );
    });
    expect(mockSign).not.toHaveBeenCalled();
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
});
test("cancellation cannot dispatch a pending payment", async () => {
    const payer = await start();
    const abort = new AbortController();
    abort.abort();
    await expect(payer.once(memo, abort.signal)).rejects.toThrow();
    expect(mockSign).not.toHaveBeenCalled();
});

test("an expired visit cannot sign after the wallet identity check", async () => {
    const payer = await start();
    let allowed = true;
    mockPost.mockImplementationOnce(async () => {
        allowed = false;
        return response(verified);
    });
    await expect(
        payer.once(memo, lifetime.signal, undefined, () => allowed)
    ).rejects.toThrow("expired");
    expect(mockSign).not.toHaveBeenCalled();
});

test("losing permission during signing stops the send before broadcast", async () => {
    const payer = await start();
    const submitted = jest.fn();
    let allowed = true;
    mockSign.mockImplementationOnce(async () => {
        allowed = false;
        return { signedTransaction: "0x76" };
    });
    await expect(
        payer.once(memo, lifetime.signal, submitted, () => allowed)
    ).rejects.toThrow("expired");
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(submitted).not.toHaveBeenCalled();
});

test("a photo is paid for once, with the person asked like for a drink", async () => {
    const payer = await start();
    const sent = jest.fn();
    let allowed = true;
    const allow = () => allowed;
    // Without a way to note it down, or to stop it, nothing is paid.
    await expect(
        payer.photo(memo, lifetime.signal, undefined, allow)
    ).rejects.toThrow("invalid");
    await expect(
        payer.photo(memo, lifetime.signal, sent, undefined)
    ).rejects.toThrow("invalid");
    expect(mockSign).not.toHaveBeenCalled();

    mockPost.mockClear();
    await payer.photo(memo, lifetime.signal, sent, allow);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mockPost.mock.calls[0][1].body).action).toBe("verify");
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect((sendEmbedded as jest.Mock).mock.calls[0][3]).toBe(sent);
    await expect(
        payer.photo(memo, lifetime.signal, sent, allow)
    ).rejects.toThrow("expired");

    allowed = false;
    await expect(
        payer.photo("0x" + "cd".repeat(32), lifetime.signal, sent, allow)
    ).rejects.toThrow("expired");
    expect(mockSign).toHaveBeenCalledTimes(1);
});

describe("Ethereum observations", () => {
    const original = Object.getOwnPropertyDescriptor(
        navigator,
        "userActivation"
    );
    const activation = { isActive: true };
    const sighting = Object.freeze({
        bird: 4,
        sanctuary: 2,
        name: "Robin",
        place: "Park",
        fee: 441_540_000_000_000n,
        block: 35,
    });
    const transaction = { type: 2, chainId: 1, from: owner };
    const result = { address: owner, transaction: memo };
    beforeEach(() => {
        activation.isActive = true;
        Object.defineProperty(navigator, "userActivation", {
            configurable: true,
            value: activation,
        });
        mockBirds.quote.mockResolvedValue(
            Object.freeze({
                owner,
                sighting,
                balance: 1_000_000_000_000_000n,
                gas: 100_000n,
                expires: Math.floor(Date.now() / 1000) + 45,
            })
        );
        mockBirds.observe.mockImplementation(
            async (_quote, _abort, check, sign, before, identify) => {
                check();
                await identify();
                await sign(transaction);
                await identify();
                check();
                before(result);
                return result;
            }
        );
    });
    afterEach(() => {
        if (original)
            Object.defineProperty(navigator, "userActivation", original);
        else Reflect.deleteProperty(navigator, "userActivation");
    });
    test("a fresh host action signs only as the verified game wallet", async () => {
        const payer = await start();
        const { signal } = lifetime;
        const q = await payer.birdQuote(sighting, signal);
        expect(mockBirds.quote).toHaveBeenCalledWith(sighting, signal);
        expect(mockSign).not.toHaveBeenCalled();
        const before = jest.fn(),
            allow = () => true;
        activation.isActive = false;
        await expect(payer.observe(q, signal, before, allow)).rejects.toThrow(
            "unavailable"
        );
        activation.isActive = true;
        await expect(
            payer.observe({ ...q, owner: account }, signal, before, allow)
        ).rejects.toThrow("invalid");
        await expect(
            payer.observe(q, signal, undefined, allow)
        ).rejects.toThrow("invalid");
        await expect(
            payer.observe(q, signal, before, undefined)
        ).rejects.toThrow("invalid");
        await expect(
            payer.observe(q, signal, before, () => false)
        ).rejects.toThrow("expired");
        expect(mockBirds.observe).not.toHaveBeenCalled();
        const submit = payer.observe(q, signal, before, allow);
        await expect(payer.observe(q, signal, before, allow)).rejects.toThrow(
            "unavailable"
        );
        await expect(submit).resolves.toEqual(result);
        expect(mockSign).toHaveBeenCalledWith({
            transaction,
            wallet: mockWallets[1],
        });
        expect(mockSign).toHaveBeenCalledTimes(1);
        expect(before).toHaveBeenCalledWith(result);
        expect(mockSwap).not.toHaveBeenCalled();
        expect(sendEmbedded).not.toHaveBeenCalled();
    });
    test.each(["before", "during", "rebound", "aborted"])(
        "lost permission %s a signature prevents broadcast",
        async (when) => {
            const payer = await start();
            const abort = new AbortController();
            const q = await payer.birdQuote(sighting, abort.signal);
            const before = jest.fn();
            let allowed = true;
            mockPost.mockImplementationOnce(async () => {
                if (when === "before") allowed = false;
                return response(verified);
            });
            if (when === "rebound")
                mockPost.mockResolvedValueOnce(
                    response({ ...verified, walletId: "other" })
                );
            mockSign.mockImplementationOnce(async () => {
                if (when === "aborted") abort.abort();
                if (when === "during") allowed = false;
                return { signedTransaction: "0x02" };
            });
            await act(async () => {
                await expect(
                    payer.observe(q, abort.signal, before, () => allowed)
                ).rejects.toThrow();
            });
            expect(mockSign).toHaveBeenCalledTimes(when === "before" ? 0 : 1);
            expect(before).not.toHaveBeenCalled();
        }
    );
});

describe("Privy funding", () => {
    const original = Object.getOwnPropertyDescriptor(
        navigator,
        "userActivation"
    );
    const activation = { isActive: true };

    beforeEach(() => {
        activation.isActive = true;
        Object.defineProperty(navigator, "userActivation", {
            configurable: true,
            value: activation,
        });
        mockFund.mockResolvedValue({ method: "fiat", status: "submitted" });
    });
    afterEach(() => {
        if (original)
            Object.defineProperty(navigator, "userActivation", original);
        else Reflect.deleteProperty(navigator, "userActivation");
    });

    describe("connected wallet funding", () => {
        const request = jest.fn();
        const ethereum = Object.getOwnPropertyDescriptor(window, "ethereum");
        const locks = Object.getOwnPropertyDescriptor(navigator, "locks");
        beforeEach(async () => {
            localStorage.clear();
            Object.defineProperty(window, "ethereum", {
                configurable: true,
                value: { isMetaMask: true, request },
            });
            Object.defineProperty(navigator, "locks", {
                configurable: true,
                value: { request: (_name, _opt, fn) => fn({}) },
            });
            request.mockImplementation(async ({ method }) => {
                if (method === "eth_accounts") return [account];
                if (method === "eth_chainId") return "0x1079";
                if (method === "eth_call")
                    return "0x" + 5230000n.toString(16).padStart(64, "0");
                if (method === "eth_sendTransaction") return memo;
                throw Error("Unexpected request");
            });
            await readFundingWallet();
        });
        afterEach(() => {
            localStorage.clear();
            if (ethereum) Object.defineProperty(window, "ethereum", ethereum);
            else Reflect.deleteProperty(window, "ethereum");
            if (locks) Object.defineProperty(navigator, "locks", locks);
            else Reflect.deleteProperty(navigator, "locks");
        });
        test("uses the verified destination and leaves auto-pay and Privy signing untouched", async () => {
            const payer = await start();
            await expect(
                payer.fundFromWallet(lifetime.signal, "5.23", account)
            ).resolves.toBe(memo);
            expect(request).toHaveBeenCalledWith({
                method: "eth_sendTransaction",
                params: [
                    {
                        chainId: "0x1079",
                        from: account,
                        to: OUSD,
                        value: "0x0",
                        data:
                            "0xa9059cbb" +
                            owner.slice(2).padStart(64, "0") +
                            5230000n.toString(16).padStart(64, "0"),
                    },
                ],
            });
            expect(walletFundingPending(owner, account)).toBe(memo);
            expect(mockFund).not.toHaveBeenCalled();
            expect(mockSign).not.toHaveBeenCalled();
            expect(sendEmbedded).not.toHaveBeenCalled();
        });
        test("a low connected balance never starts a transfer or Privy payment", async () => {
            const payer = await start();
            await expect(
                payer.fundFromWallet(lifetime.signal, "5.24", account)
            ).rejects.toThrow("source-funds");
            expect(
                request.mock.calls.some(
                    ([{ method }]) => method === "eth_sendTransaction"
                )
            ).toBe(false);
            expect(walletFundingPending(owner, account)).toBeUndefined();
            expect(mockFund).not.toHaveBeenCalled();
            expect(mockSign).not.toHaveBeenCalled();
        });
        test("a changed Privy identity blocks the external transfer", async () => {
            const payer = await start();
            mockPost.mockResolvedValueOnce(
                response({ ...verified, walletId: "different" })
            );
            await act(async () => {
                await expect(
                    payer.fundFromWallet(lifetime.signal, "1", account)
                ).rejects.toThrow("account");
            });
            expect(mockDisconnect).toHaveBeenCalledTimes(1);
            expect(
                request.mock.calls.some(
                    ([{ method }]) => method === "eth_sendTransaction"
                )
            ).toBe(false);
        });
    });

    test("only opens on request, targeting the verified Tempo OUSD wallet, without purchasing", async () => {
        const payer = await start();
        expect(mockFund).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
        await expect(payer.addFunds(lifetime.signal)).resolves.toBeUndefined();
        expect(mockFund).toHaveBeenCalledTimes(1);
        expect(mockFund).toHaveBeenCalledWith({
            destination: {
                address: owner,
                chain: "eip155:4217",
                asset: "0x20c0000000000000000000006a37DA5C996874BE",
            },
            crypto: {},
            fiat: { environment: "production" },
        });
        expect(mockPost).toHaveBeenCalledTimes(5);
        expect(mockSign).not.toHaveBeenCalled();
        expect(sendEmbedded).not.toHaveBeenCalled();
    });

    test("requires an active user gesture and a live funding attempt", async () => {
        const payer = await start();
        activation.isActive = false;
        await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
            "unavailable"
        );
        activation.isActive = true;
        const request = new AbortController();
        request.abort();
        await expect(payer.addFunds(request.signal)).rejects.toThrow(
            "unavailable"
        );
        mockPost.mockImplementationOnce(async () => {
            activation.isActive = false;
            return response(verified);
        });
        await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
            "unavailable"
        );
        expect(mockFund).not.toHaveBeenCalled();
        expect(mockDisconnect).not.toHaveBeenCalled();
    });

    test.each(["before", "after"])(
        "rechecks the account %s the provider, closing on change",
        async (when) => {
            const payer = await start();
            if (when === "after")
                mockPost.mockResolvedValueOnce(response(verified));
            mockPost.mockResolvedValueOnce(
                response({ ...verified, walletId: "other" })
            );
            await act(async () => {
                await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
                    "account"
                );
            });
            expect(mockFund).toHaveBeenCalledTimes(when === "before" ? 0 : 1);
            expect(mockDisconnect).toHaveBeenCalledTimes(1);
            expect(mockSign).not.toHaveBeenCalled();
        }
    );

    test("provider refusal leaves the verified address and manual deposit path available", async () => {
        const payer = await start();
        mockFund.mockRejectedValueOnce(Error("UNSUPPORTED_ROUTE"));
        await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
            "funding"
        );
        expect(mockDisconnect).not.toHaveBeenCalled();
        expect(mockFund).toHaveBeenCalledTimes(1);
        expect(payer.address).toBe(owner);
        expect(mockSign).not.toHaveBeenCalled();
        await expect(payer.addFunds(lifetime.signal)).resolves.toBeUndefined();
    });

    test("no second request or payment can start while funding, and abort closes the session", async () => {
        const payer = await start();
        const abort = new AbortController();
        let open: () => void;
        const shown = new Promise<void>((resolve) => {
            open = resolve;
        });
        let finish: () => void;
        mockFund.mockImplementationOnce(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                    open();
                })
        );
        const pending = payer.addFunds(abort.signal);
        await shown;
        await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
            "unavailable"
        );
        await expect(payer.once(memo, lifetime.signal)).rejects.toThrow(
            "unavailable"
        );
        await act(async () => {
            abort.abort();
            finish();
            await expect(pending).rejects.toThrow("account");
        });
        expect(mockDisconnect).toHaveBeenCalledTimes(1);
        expect(mockSign).not.toHaveBeenCalled();
        expect(mockFund).toHaveBeenCalledTimes(1);
    });
});

describe("Oncyber-only game wallet sessions", () => {
    test.each([
        "preview-session",
        "preview-signer",
        "preview-owner",
        "preview-policy",
        "preview-multiple",
        "preview-upgrade",
        "preview-jwt",
        "preview-config",
        "preview-provider",
        "preview-credentials",
        "unsafe provider error",
        null,
    ])("verification failure %s never provisions a wallet", async (issue) => {
        mockPost.mockResolvedValueOnce({
            ok: false,
            status: 403,
            json: async () => (issue ? { issue } : null),
        });
        await expect(start()).rejects.toThrow(
            !issue || issue === "unsafe provider error"
                ? "preview-verify"
                : issue
        );
        expect(mockPost).toHaveBeenCalledTimes(3);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });
    test.each([
        "preview-upgrade",
        "preview-jwt",
        "preview-config",
        "preview-credentials",
    ])(
        "%s is actionable before mounting Privy on both setup requests",
        async (issue) => {
            for (const stage of ["available", "session"]) {
                mockPost.mockReset();
                if (stage === "session")
                    mockPost.mockResolvedValueOnce(response(app));
                mockPost.mockResolvedValueOnce({
                    ok: false,
                    status: 503,
                    json: async () => ({ issue }),
                });
                await expect(start()).rejects.toThrow(issue);
                expect(mockSync).not.toHaveBeenCalled();
                expect(mockCreate).not.toHaveBeenCalled();
            }
        }
    );
    test("missing server config stops before loading the SDK", async () => {
        mockPost.mockReset().mockResolvedValueOnce({
            ok: false,
            status: 404,
            json: async () => {
                throw Error("no body");
            },
        });
        await expect(start()).rejects.toThrow("wallet-setup");
        expect(mockSync).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
    });
    test.each([
        { account: owner },
        { appId: "another" },
        { method: "google" },
        { oncyberSession: undefined },
        { jwt: "" },
    ])("rejects a changed or incomplete JWT exchange %#", async (patch) => {
        mockPost
            .mockReset()
            .mockResolvedValueOnce(response(app))
            .mockResolvedValueOnce(response({ ...session, ...patch }));
        await expect(start()).rejects.toThrow("account");
        expect(mockSync).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
    });
    test.each([
        { account: owner },
        { appId: "another" },
        { subject: "did:privy:other" },
        { method: "google" },
        { oncyberSession: false },
    ])("never uses a changed identity after JWT sync %#", async (patch) => {
        mockPost.mockResolvedValueOnce(response({ ...verified, ...patch }));
        await expect(start()).rejects.toThrow("account");
        expect(mockAccessToken).toHaveBeenCalledTimes(1);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });
    test("a saved Luna limit can only reconnect its existing wallet", async () => {
        mockWallets.pop();
        mockPost.mockResolvedValueOnce(
            response({ ...app, subject, needs: "create" })
        );
        await expect(start(owner)).rejects.toThrow();
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });

    test("a saved Luna limit rejects a different attested wallet", async () => {
        await expect(start("0x" + "34".repeat(20))).rejects.toThrow();
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });

    test("a new wallet waits for its verified link without a second create", async () => {
        const signer = mockWallets.pop();
        mockCreate.mockImplementation(async () => {
            mockWallets.push(signer);
            return { address: owner };
        });
        const empty = response({ ...app, subject, needs: "create" });
        mockPost.mockResolvedValueOnce(empty).mockResolvedValueOnce(empty);
        const payer = await start();
        expect(payer.address).toBe(owner);
        expect(mockCreate).toHaveBeenCalledTimes(1);
        expect(mockPost).toHaveBeenCalledTimes(5);
        expect(mockSign).not.toHaveBeenCalled();
    });

    test("waits for an existing wallet instead of creating another", async () => {
        mockPost.mockResolvedValueOnce(
            response({ ...app, subject, needs: "create" })
        );
        expect((await start()).address).toBe(owner);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockPost).toHaveBeenCalledTimes(4);
    });

    test("a signer arriving during verification blocks a stale create response", async () => {
        const signer = mockWallets.pop();
        mockPost.mockImplementationOnce(async () => {
            mockWallets.push(signer);
            return response({ ...app, subject, needs: "create" });
        });
        expect((await start()).address).toBe(owner);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockPost).toHaveBeenCalledTimes(4);
    });

    test("a wallet upgrade cannot start a second wallet even if the client list is empty", async () => {
        mockWallets.pop();
        mockPost
            .mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => ({ issue: "preview-migration" }),
            })
            .mockResolvedValue(response({ ...app, subject, needs: "create" }));
        let pending: Promise<EmbeddedTempo>;
        await act(async () => {
            pending = connectEmbedded(account, lifetime.signal, mockDisconnect);
        });
        await act(async () => {
            await expect(pending).rejects.toThrow("preview-sync");
        });
        expect(mockPost).toHaveBeenCalledTimes(5);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });

    test.each(["preview-sync", "preview-migration"])(
        "a lagging server read can recover from %s",
        async (issue) => {
            mockPost.mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => ({ issue }),
            });
            expect((await start()).address).toBe(owner);
            expect(mockPost).toHaveBeenCalledTimes(4);
        }
    );
});
test.each(["google", "wallet"])(
    "a cached %s session cannot replace missing JWT configuration",
    async (method) => {
        mockPost
            .mockReset()
            .mockResolvedValueOnce(
                response({ ...app, method, oncyberSession: undefined })
            );
        await expect(start()).rejects.toThrow("wallet-setup");
        expect(mockPost).toHaveBeenCalledTimes(1);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockFund).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
        expect(document.body.children).toHaveLength(0);
    }
);

test("a conflict during session exchange cannot replace an existing game wallet", async () => {
    mockPost
        .mockReset()
        .mockResolvedValueOnce(response(app))
        .mockResolvedValueOnce({ ok: false, status: 409 });
    await expect(start()).rejects.toThrow("wallet-link");
    expect(mockSync).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});

test("completed sync without authentication ends promptly even with a stale wallet list", async () => {
    mockAuthenticated.mockReturnValue(false);
    await expect(start()).rejects.toThrow("preview-session");
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(2);
});

test("a returning player waits for the attested signer when wallets lag behind sync", async () => {
    let publish: () => void;
    const expected = mockWallets;
    mockWallets = [
        expected[0],
        { ...expected[1], address: "0x" + "99".repeat(20) },
    ];
    mockSync.mockImplementation(() => {
        const [, render] = require("react").useState(false);
        publish = () => {
            mockWallets = expected;
            render(true);
        };
        return { state: { status: "done" } };
    });
    let pending: Promise<EmbeddedTempo>;
    await act(async () => {
        pending = connectEmbedded(account, lifetime.signal, mockDisconnect);
        pending.catch(() => {});
    });
    expect(mockPost).toHaveBeenCalledTimes(3);
    await act(async () => {
        publish();
    });
    await expect(pending).resolves.toMatchObject({ address: owner });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});

test("session sync waits for Oncyber and never launches Privy login or an external wallet", async () => {
    let synced = false;
    mockAuthenticated.mockImplementation(() => synced);
    mockSync.mockImplementation(({ enabled, getExternalJwt }) => {
        const React = require("react");
        const [status, setStatus] = React.useState("loading");
        React.useEffect(() => {
            if (!enabled) return;
            void getExternalJwt().then((token) => {
                synced = token === "short-lived";
                setStatus("done");
            });
        }, []);
        return { state: { status } };
    });
    const payer = await start();
    expect(payer.address).toBe(owner);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
    expect(mockPost.mock.calls.map(([, req]) => JSON.parse(req.body))).toEqual([
        { action: "available" },
        { action: "session", account, appId: app.appId },
        { action: "verify", token: "example" },
    ]);
});
const missingProvider = "App does not have a configured external auth provider";
test.each([
    [{ status: "not-enabled" }, "preview-jwt-disabled"],
    [{ status: "error", error: null }, "preview-jwt"],
    [
        {
            status: "error",
            error: {
                status: 401,
                privyErrorCode: "invalid_data",
                data: { error: missingProvider },
            },
        },
        "preview-jwt-disabled",
    ],
    [{ status: "error", error: { status: 429 } }, "preview-jwt-rate"],
] as const)(
    "sync failure %j never falls back to a cached Privy account",
    async (state, issue) => {
        mockSync.mockReturnValue({ state });
        await expect(start()).rejects.toMatchObject({ message: issue });
        expect(mockPost).toHaveBeenCalledTimes(2);
        expect(mockAccessToken).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    }
);
test.each([
    [{ message: missingProvider + ".", status: 401 }, "preview-jwt-disabled"],
    [{ data: { message: missingProvider } }, "preview-jwt-disabled"],
    [{ message: missingProvider + ". private details" }, "preview-jwt"],
    [
        { privyErrorCode: "private code", data: { error: "private" } },
        "preview-jwt",
    ],
    [{ privyErrorCode: "missing_or_invalid_token" }, "preview-jwt-token"],
    [{ privyErrorCode: "invalid_origin", status: 403 }, "preview-jwt-origin"],
    [{ privyErrorCode: "session_storage_unavailable" }, "preview-jwt-storage"],
    [{ privyErrorCode: "client_request_timeout" }, "preview-jwt-network"],
    [{ status: null }, "preview-jwt-network"],
    [{ status: 503 }, "preview-jwt-network"],
    [{ code: "allowlist_rejected" }, "preview-jwt-access"],
    [{ code: "too_many_requests" }, "preview-jwt-rate"],
] as const)(
    "SDK error %j returns only a safe reason",
    async (fields, issue) => {
        mockSync.mockImplementation(({ onError }) => {
            require("react").useEffect(() => {
                onError(Object.assign(Error("private SDK error"), fields));
            }, []);
            return { state: { status: "loading" } };
        });
        await expect(start()).rejects.toMatchObject({ message: issue });
        expect(mockPost).toHaveBeenCalledTimes(2);
        expect(mockAccessToken).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    }
);
