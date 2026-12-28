const mockAuth = {
    authStateReady: jest.fn(async () => {}),
    currentUser: null as any,
};
const mockGoogle = jest.fn();
const mockWeb3 = jest.fn();
const mockAuthenticate = jest.fn();
jest.mock("./providers", () => ({
    auth: mockAuth,
    authServices: {
        google: { signIn: () => mockGoogle() },
        web3: { signIn: (args) => mockWeb3(args) },
    },
}));
jest.mock("@api/accounts/_api", () => ({
    __esModule: true,
    default: {
        opts: () => ({ authenticate: (body) => mockAuthenticate(body) }),
    },
}));

import {
    confirmQuietly,
    confirmWithGoogle,
    confirmWithWallet,
} from "./confirmAccount";

const google = "GoogleUid123";
const wallet = "0x" + "ab".repeat(20);
const user = (uid = google) => ({ uid, getIdToken: async () => "id-token" });

beforeEach(() => {
    jest.clearAllMocks();
    mockAuth.currentUser = null;
    mockAuthenticate.mockImplementation(async ({ owner }) => ({
        success: true,
        user: { id: owner },
    }));
    mockWeb3.mockResolvedValue({
        payload: { sig: { type: "ethereum", sig: "0x1" } },
    });
});

test("a Google account still signed in to this browser is confirmed unseen", async () => {
    mockAuth.currentUser = user();
    await expect(confirmQuietly(google)).resolves.toBe(true);
    expect(mockGoogle).not.toHaveBeenCalled();
    expect(mockAuthenticate).toHaveBeenCalledWith({
        owner: google,
        sig: { type: "web2", sig: "id-token" },
        type: "web2",
        providerId: "google.com",
        // Nothing that could change their name or picture.
        userMetadata: {},
        linkAccount: "",
    });
});

test("nothing is confirmed unseen for another account, a wallet or a refusal", async () => {
    await expect(confirmQuietly(google)).resolves.toBe(false);
    mockAuth.currentUser = user("SomebodyElse");
    await expect(confirmQuietly(google)).resolves.toBe(false);
    await expect(confirmQuietly(wallet)).resolves.toBe(false);
    expect(mockAuthenticate).not.toHaveBeenCalled();
    mockAuth.currentUser = user();
    mockAuthenticate.mockResolvedValue({ success: false });
    await expect(confirmQuietly(google)).resolves.toBe(false);
});

test("choosing a different Google account never signs in to it", async () => {
    mockGoogle.mockResolvedValue({ user: user("SomebodyElse") });
    await expect(confirmWithGoogle(google)).rejects.toMatchObject({
        code: "confirm/other-account",
    });
    expect(mockAuthenticate).not.toHaveBeenCalled();
    mockGoogle.mockResolvedValue({ user: user() });
    await expect(confirmWithGoogle(google)).resolves.toBeUndefined();
});

test("only the account's own wallet is asked to sign", async () => {
    const connection = (walletId: string, type = "ethereum") =>
        ({ type, walletId } as any);
    for (const other of [
        connection("0x" + "cd".repeat(20)),
        connection(wallet, "solana"),
    ])
        await expect(confirmWithWallet(wallet, other)).rejects.toMatchObject({
            code: "confirm/other-account",
        });
    expect(mockWeb3).not.toHaveBeenCalled();
    const mixed = "0x" + "AB".repeat(20);
    await confirmWithWallet(wallet, connection(mixed));
    expect(mockAuthenticate).toHaveBeenCalledWith(
        expect.objectContaining({
            owner: wallet,
            type: "web3",
            sig: { type: "ethereum", sig: "0x1" },
        })
    );
});

test("a wallet linked to a different account does not count", async () => {
    mockAuthenticate.mockResolvedValue({
        success: true,
        user: { id: "SomebodyElse" },
    });
    await expect(
        confirmWithWallet(wallet, { type: "ethereum", walletId: wallet } as any)
    ).rejects.toMatchObject({ code: "confirm/other-account" });
});
