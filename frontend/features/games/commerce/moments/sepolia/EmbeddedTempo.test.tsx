/** @jest-environment jsdom */
import { act } from "react";
import { connectEmbedded } from "./EmbeddedTempo";
import { sendEmbedded } from "./embeddedPayment";
import type { EmbeddedTempo } from "../../mainnet/embedded";

const owner = "0x" + "12".repeat(20),
    account = "0x" + "34".repeat(20),
    memo = "0x" + "ab".repeat(32);
const app = { account, appId: "live", method: "wallet" };
const subject = "did:privy:buyer";
const verified = {
    ...app,
    subject,
    needs: "ready",
    walletId: "key",
    wallet: owner,
};
const mockCreate = jest.fn(),
    mockSign = jest.fn(),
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
jest.mock("viem/chains", () => ({ tempo: { id: 4217 } }), { virtual: true });
jest.mock("./embeddedPayment", () => ({
    embeddedTerms: (_owner, request) => ({
        memo: typeof request === "string" ? request : request.memo,
        expires: Math.floor(Date.now() / 1000) + 25,
    }),
    sendEmbedded: jest.fn(),
}));
jest.mock(
    "@privy-io/react-auth",
    () => ({
        PrivyProvider: ({ children, config }) => {
            expect(config.embeddedWallets.ethereum.createOnLogin).toBe("off");
            expect(config.defaultChain.id).toBe(4217);
            return children;
        },
        usePrivy: () => ({
            ready: true,
            authenticated: true,
            user: { id: "did:privy:buyer" },
            getAccessToken: async () => "example",
        }),
        useLogin: () => ({ login: jest.fn() }),
        useWallets: () => ({ ready: true, wallets: mockWallets }),
        useCreateWallet: () => ({ createWallet: mockCreate }),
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
const previous = globalThis.fetch;
let lifetime: AbortController;
const response = (data: unknown) => ({ ok: true, json: async () => data });
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.resetAllMocks();
    lifetime = new AbortController();
    mockWallets = [
        { linked: true, address: account, walletClientType: "metamask" },
        { linked: true, address: owner, walletClientType: "privy" },
    ];
    mockPost
        .mockResolvedValueOnce(response(app))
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
async function start() {
    let result: Promise<EmbeddedTempo>;
    await act(async () => {
        result = connectEmbedded(account, lifetime.signal, mockDisconnect);
        result.catch(() => {});
    });
    return result;
}
test("only creates on a verified commerce choice and revalidates the exact signer", async () => {
    mockPost.mockResolvedValueOnce(
        response({ ...app, subject, needs: "create" })
    );
    mockCreate.mockResolvedValue({ address: owner });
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
test("an external login wallet cannot replace the verified signer", async () => {
    mockWallets.pop();
    await expect(start()).rejects.toThrow();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});
test("wallet rebinding during signing stops broadcast and disconnects", async () => {
    const payer = await start();
    mockPost
        .mockResolvedValueOnce(response(verified))
        .mockResolvedValueOnce(response({ ...verified, walletId: "other" }));
    await act(async () => {
        await expect(payer.once(memo, lifetime.signal)).rejects.toThrow(
            "account"
        );
    });
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
});
test("cancellation cannot dispatch a pending payment", async () => {
    const payer = await start();
    const abort = new AbortController();
    abort.abort();
    await expect(payer.once(memo, abort.signal)).rejects.toThrow();
    expect(mockSign).not.toHaveBeenCalled();
});
