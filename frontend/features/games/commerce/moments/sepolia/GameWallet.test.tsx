/** @jest-environment jsdom */
import { act } from "react";
import { connectGameWallet } from "./GameWallet";
import { post } from "../live";
import { nodeEnv } from "@env";
import { CHAIN, TOKEN, type EmbeddedPayer } from "../../privyFunding";

const mockSend = jest.fn(),
    mockFund = jest.fn(),
    mockLogin = jest.fn(),
    mockCreate = jest.fn();
const mockWallets: {
    address: string;
    linked: boolean;
    walletClientType: string;
}[] = [];
let mockAuthenticated = true;
jest.mock("@env", () => ({
    nodeEnv: {
        GAME_COMMERCE: true,
        MOMENT_TRIAL: true,
        GAME_PRIVY: true,
        GAME_PRIVY_SANDBOX: false,
    },
}));
jest.mock("../live", () => ({ post: jest.fn() }));
jest.mock("viem/chains", () => ({ tempoModerato: { id: 42431 } }), {
    virtual: true,
});
jest.mock(
    "@privy-io/react-auth",
    () => ({
        PrivyProvider: ({ children, config }) => {
            expect(config.embeddedWallets.ethereum.createOnLogin).toBe("off");
            return children;
        },
        usePrivy: () => ({
            ready: true,
            authenticated: mockAuthenticated,
            user: { id: "privy:user" },
            getAccessToken: async () => "test",
        }),
        useWallets: () => ({ wallets: mockWallets, ready: true }),
        useCreateWallet: () => ({ createWallet: mockCreate }),
        useLogin: () => ({ login: mockLogin }),
        useSendTransaction: () => ({ sendTransaction: mockSend }),
        useAddFunds: () => ({ addFunds: mockFund }),
    }),
    { virtual: true }
);

const account = "0x" + "a".repeat(40),
    address = "0x" + "b".repeat(40);
const app = {
    appId: "demo",
    account,
    method: "wallet" as const,
    contract: "",
    issuer: "",
};
const ready = { account, needs: "ready", wallet: address };
const verify = post as jest.Mock;
let lifetime: AbortController;
async function start(restore = false) {
    let result: Promise<EmbeddedPayer>;
    await act(async () => {
        result = connectGameWallet(app, restore, lifetime.signal, jest.fn());
        // The provider can reject during React's effect flush.
        result.catch(() => {});
    });
    return result;
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    lifetime = new AbortController();
    jest.resetAllMocks();
    mockAuthenticated = true;
    nodeEnv.GAME_PRIVY_SANDBOX = false;
    verify.mockResolvedValue(ready);
    mockWallets.splice(
        0,
        mockWallets.length,
        { address: account, linked: true, walletClientType: "metamask" },
        { address, linked: true, walletClientType: "privy" }
    );
});
afterEach(async () => {
    await act(async () => {
        lifetime.abort();
    });
});

test("restoration never initiates login or creates another wallet", async () => {
    mockAuthenticated = false;
    await expect(start(true)).rejects.toThrow();
    mockAuthenticated = true;
    verify.mockResolvedValue({ account, needs: "create" });
    await expect(start(true)).rejects.toThrow();
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
});

test("only explicit commerce intent can provision a separate wallet and no payment follows", async () => {
    verify.mockResolvedValueOnce({ account, needs: "create" });
    mockCreate.mockResolvedValue({ address });
    const payer = await start();
    expect(payer.address).toBe(address);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(payer.addFunds).toBeUndefined();
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockFund).not.toHaveBeenCalled();
    mockSend.mockResolvedValue({ hash: "mock" });
    await payer.send("0x1234");
    expect(mockSend).toHaveBeenCalledWith(
        { to: TOKEN, chainId: CHAIN, value: 0n, data: "0x1234" },
        expect.objectContaining({ address, sponsor: false })
    );
    verify.mockResolvedValue({ ...ready, account: "other" });
    await expect(payer.send("0x1234")).rejects.toThrow();
    expect(mockSend).toHaveBeenCalledTimes(1);
});

test("a primary address or a missing embedded signer is never a fallback payer", async () => {
    verify.mockResolvedValueOnce({ ...ready, wallet: account });
    await expect(start()).rejects.toThrow();
    mockWallets.pop();
    await expect(start()).rejects.toThrow();
    expect(mockSend).not.toHaveBeenCalled();
});

test("sandbox funding has one attested destination and cannot trigger a purchase", async () => {
    nodeEnv.GAME_PRIVY_SANDBOX = true;
    mockFund.mockResolvedValue({ status: "submitted" });
    const payer = await start();
    await payer.addFunds();
    expect(mockFund).toHaveBeenCalledWith({
        destination: { address, chain: "eip155:42431", asset: TOKEN },
        fiat: { environment: "sandbox" },
    });
    verify.mockResolvedValue({ ...ready, wallet: account });
    await expect(payer.addFunds()).rejects.toThrow();
    expect(mockFund).toHaveBeenCalledTimes(1);
    expect(mockSend).not.toHaveBeenCalled();
});
