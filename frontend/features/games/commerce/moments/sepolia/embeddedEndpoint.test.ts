/** @jest-environment node */
import { createPublicKey, generateKeyPairSync } from "crypto";
import jwt from "jsonwebtoken";
import { parse } from "cookie";
import { gameLoginCookie } from "@utils/auth/gameLogin";
import { gameSubject } from "./oncyberSession";
import handler from "../../../../../pages/api/commerce/embedded";
import jwks from "../../../../../pages/api/commerce/jwks";
import { auth } from "@utils/middlewares/authMiddleware";
import { PrivyClient } from "./provider";
import { ORIGIN, OUSD } from "../../mainnet/terms";
import origins from "../../mainnet/origins.json";

const account = "0x" + "11".repeat(20);
const wallet = "0x" + "22".repeat(20);
const token = "privy-identity-token";
const id = "did:privy:signed-in";
const mockGetUser = jest.fn();
const mockVerify = jest.fn();
const mockByWallet = jest.fn();
const mockByEmail = jest.fn();
const mockByCustom = jest.fn();
const mockSettings = jest.fn();
const mockOwner = jest.fn();
const mockBalance = jest.fn();
const mockQuote = jest.fn();
jest.mock("./verifyWalletOwner", () => ({
    verifyWalletOwner: (...args: unknown[]) => mockOwner(...args),
}));
jest.mock("./tempoBalance", () => ({
    tempoBalance: (...args: unknown[]) => mockBalance(...args),
}));
const mockFirebaseUser = jest.fn();
const mockAccount = jest.fn();
const mockAccountRead = jest.fn();
const mockLinksRead = jest.fn();
jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));
jest.mock("@utils/firebaseAdmin", () => ({
    auth: () => ({ getUser: mockFirebaseUser }),
    db: {
        collection: () => ({
            doc: (key: string) => ({
                get: async () => {
                    await mockAccountRead();
                    return { exists: true, data: () => mockAccount(key) };
                },
                collection: () => ({
                    limit: () => ({
                        get: async () => {
                            await mockLinksRead();
                            return { size: 0, docs: [] };
                        },
                    }),
                }),
            }),
        }),
    },
}));
jest.mock("./provider", () => ({
    PrivyClient: jest.fn().mockImplementation(() => ({
        apps: () => ({ getSettings: mockSettings }),
        wallets: () => ({ swaps: () => ({ quote: mockQuote }) }),
        utils: () => ({ auth: () => ({ verifyAccessToken: mockVerify }) }),
        users: () => ({
            _get: mockGetUser,
            getByWalletAddress: mockByWallet,
            getByCustomAuthID: mockByCustom,
            getByEmailAddress: mockByEmail,
        }),
    })),
}));

const parent = {
    type: "wallet",
    chain_type: "ethereum",
    wallet_client: "unknown",
    verified_at: 1,
    address: account,
};
const embedded = {
    type: "wallet",
    chain_type: "ethereum",
    verified_at: 1,
    address: wallet,
    id: "key",
    wallet_client: "privy",
    wallet_client_type: "privy",
    connector_type: "embedded",
    delegated: false,
    imported: false,
    user_can_sign: true,
    recovery_method: "privy-v2",
};
const request = {
    method: "POST",
    query: {},
    cookies: {},
    headers: {
        origin: ORIGIN,
        host: new URL(ORIGIN).host,
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
        "x-oc-embedded": "1",
    },
    body: { action: "verify", token },
};
function login(user: string, headers = request.headers) {
    const name = user.toLowerCase();
    const value = "test-account-cookie";
    const proof = gameLoginCookie(headers, user, value, {
        owner: user,
        type: user.startsWith("0x") ? "ethereum" : "web2",
    });
    const cookies = { _CCA: name, [name]: value };
    return proof ? { ...cookies, ...parse(proof.split(";")[0]) } : cookies;
}
const app = {
    account,
    appId: "cmxp5lanf003w0hjjo7n5fi7u",
    method: "wallet",
    oncyberSession: true,
};
const binding = {
    type: "custom_auth",
    custom_user_id: gameSubject(app.appId, account),
    verified_at: 1,
};
const owner = { id, linked_accounts: [binding, embedded] };
const settings = {
    id: app.appId,
    custom_jwt_auth: true,
    embedded_wallet_config: { mode: "user-controlled-server-wallets-only" },
};
async function call(override = {}) {
    const res = {
        status: jest.fn().mockReturnThis(),
        end: jest.fn(),
        json: jest.fn(),
        setHeader: jest.fn(),
    };
    await handler({ ...request, ...override } as any, res as any);
    expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    return res;
}
// One client is kept between requests. What shows that a request never got as
// far as Privy is that none of its calls were made.
function expectNoPrivy() {
    for (const use of [
        PrivyClient,
        mockVerify,
        mockGetUser,
        mockByWallet,
        mockByEmail,
        mockByCustom,
        mockSettings,
        mockOwner,
        mockQuote,
    ])
        expect(use).not.toHaveBeenCalled();
}
const env = process.env;
beforeEach(() => {
    process.env = {
        ...env,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        VERCEL_GIT_PULL_REQUEST_ID: "",
        PRIVY_GAME_SIGNING_ORIGIN: ORIGIN,
        PRIVY_GAME_SESSION_KEY: "test-session-key".repeat(3),
        PRIVY_GAME_WALLET: "tempo-mainnet",
        GAME_TEMPO_MAINNET: "",
        PRIVY_TEMPO_APP_ID: app.appId,
        PRIVY_GAME_JWT_PRIVATE_KEY: "unused",
        PRIVY_TEMPO_APP_SECRET: "server-only",
        PRIVY_TEMPO_SWAP_SECRET: "",
        PRIVY_APP_ID: "visitor",
        PRIVY_APP_SECRET: "visitor-only",
    };
    request.cookies = login(account);
    jest.clearAllMocks();
    mockSettings.mockResolvedValue(settings);
    mockOwner.mockResolvedValue(false);
    mockBalance.mockResolvedValue(0n);
    mockByWallet.mockRejectedValue({ status: 404 });
    mockByCustom.mockResolvedValue(owner);
    mockAccountRead.mockResolvedValue(undefined);
    mockLinksRead.mockResolvedValue(undefined);
    mockAccount.mockImplementation((key: string) => ({
        type: "web3",
        walletId: key,
    }));
    (auth as jest.Mock).mockResolvedValue(account);
    mockVerify.mockResolvedValue({ user_id: id });
    mockGetUser.mockResolvedValue(owner);
});
afterEach(() => {
    process.env = env;
});

test("attests the signed-in account and its Unified signer without exposing secrets", async () => {
    const availability = await call({ body: { action: "available" } });
    expect(availability.json).toHaveBeenCalledWith(app);
    expect(mockVerify).not.toHaveBeenCalled();
    const res = await call();
    expect(res.json).toHaveBeenCalledWith({
        ...app,
        subject: id,
        needs: "ready",
        wallet,
        walletId: "key",
    });
    expect(PrivyClient).toHaveBeenCalledWith({
        appId: app.appId,
        appSecret: "server-only",
    });
    expect(mockVerify).toHaveBeenCalledWith(token);
    expect(mockGetUser).toHaveBeenCalledWith(id);
    expect((auth as jest.Mock).mock.calls[1][0]).not.toHaveProperty("body");
});
test("only the dedicated app can be selected, even with old visitor credentials", async () => {
    delete process.env.PRIVY_GAME_WALLET;
    process.env.PRIVY_TEMPO_APP_SECRET = "  replaced\n";
    expect((await call()).json).toHaveBeenCalledWith(
        expect.objectContaining(app)
    );
    expect(PrivyClient).toHaveBeenCalledWith({
        appId: app.appId,
        appSecret: "replaced",
    });
    delete process.env.PRIVY_TEMPO_APP_SECRET;
    expect((await call()).json).toHaveBeenCalledWith({ issue: "preview-app" });
    delete process.env.PRIVY_TEMPO_APP_ID;
    process.env.PRIVY_APP_ID = app.appId;
    expect((await call()).json).toHaveBeenCalledWith({ issue: "preview-app" });
    process.env.PRIVY_TEMPO_APP_ID = "visitor";
    process.env.PRIVY_TEMPO_APP_SECRET = "stale";
    expect((await call()).json).toHaveBeenCalledWith({ issue: "preview-app" });
});
test("reports paused spending separately from a wallet balance, only to its signed-in owner", async () => {
    delete process.env.PRIVY_TEMPO_APP_SECRET;
    const body = { action: "balance", account };
    const blocked = await call({ body: { action: "available" } });
    expect(blocked.status).toHaveBeenCalledWith(503);
    expect(blocked.json).toHaveBeenCalledWith({ issue: "preview-app" });
    const result = await call({ body });
    expect(result.json).toHaveBeenCalledWith({
        account,
        setupRequired: true,
        spendableUnits: "0",
    });
    expectNoPrivy();
    (auth as jest.Mock).mockResolvedValueOnce(wallet);
    const other = await call({ body });
    expect(other.status).toHaveBeenCalledWith(403);
    expect(other.json).not.toHaveBeenCalled();
    (auth as jest.Mock).mockRejectedValueOnce(Error("sign in"));
    const guest = await call({ body });
    expect(guest.status).toHaveBeenCalledWith(403);
    expect(guest.json).not.toHaveBeenCalled();
});
test("disabled and cross-site requests are rejected before auth", async () => {
    for (const flags of [
        { VERCEL_ENV: "production" },
        { PRIVY_GAME_SIGNING_ORIGIN: "" },
        { PRIVY_GAME_SIGNING_ORIGIN: "https://www.oncyber.com" },
        {
            PRIVY_GAME_SIGNING_ORIGIN: "https://www.oncyber.com",
            VERCEL_GIT_COMMIT_REF: "main",
            VERCEL_ENV: "production",
        },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { VERCEL_GIT_PULL_REQUEST_ID: "2" },
        { GAME_TEMPO_MAINNET: "off" },
        { PRIVY_GAME_WALLET: "moderato" },
        { PRIVY_GAME_WALLET: "off" },
    ]) {
        const base = process.env;
        process.env = { ...base, ...flags };
        expect((await call()).status).toHaveBeenCalledWith(404);
        process.env = base;
    }
    for (const headers of [
        { origin: "null" },
        { host: "evil.test" },
        { "sec-fetch-site": "cross-site" },
        { authorization: "Bearer custom" },
    ])
        expect(
            (await call({ headers: { ...request.headers, ...headers } })).status
        ).toHaveBeenCalledWith(404);
    expect(
        (await call({ body: { ...request.body, wallet } })).status
    ).toHaveBeenCalledWith(400);
    expect(auth).not.toHaveBeenCalled();
});
test("the old invitation and URL cannot enable a second login", async () => {
    for (const body of [
        { action: "available" },
        request.body,
        { action: "balance", account },
        { action: "session", account, appId: app.appId },
    ]) {
        expect(
            (await call({ body: { ...body, previewLogin: true } })).status
        ).toHaveBeenCalledWith(400);
    }
    expect(
        (await call({ query: { privyTest: "1" } })).status
    ).toHaveBeenCalledWith(404);
    expect(auth).not.toHaveBeenCalled();
    delete process.env.PRIVY_GAME_JWT_PRIVATE_KEY;
    for (const body of [{ action: "available" }, request.body]) {
        expect((await call({ body })).json).toHaveBeenCalledWith({
            issue: "preview-config",
        });
    }
    expectNoPrivy();
});

test("an Oncyber cookie from another deployment cannot start a wallet session", async () => {
    for (const cookies of [
        { _CCA: account, [account]: "test-account-cookie" },
        { ...request.cookies, [account]: "different" },
        login(account, { ...request.headers, host: "other.vercel.app" }),
        login(wallet),
    ]) {
        for (const body of [
            { action: "session", account, appId: app.appId },
            request.body,
        ]) {
            const denied = await call({ body, cookies });
            expect(denied.status).toHaveBeenCalledWith(403);
            expect(denied.json).toHaveBeenCalledWith({
                issue: "preview-login",
            });
        }
    }
    expectNoPrivy();
});
test("only an active user matching the verified Privy token can proceed", async () => {
    for (const patch of [
        { is_guest: true },
        { frozen_at: 1 },
        { id: "did:privy:other" },
    ]) {
        mockGetUser.mockResolvedValueOnce({ ...owner, ...patch });
        expect((await call()).json).toHaveBeenCalledWith({
            issue: "preview-session",
        });
    }
    mockVerify.mockRejectedValueOnce({ status: 401, message: "private" });
    expect((await call()).json).toHaveBeenCalledWith({
        issue: "preview-session",
    });
    mockGetUser.mockRejectedValueOnce({ status: 403, message: "private" });
    expect((await call()).json).toHaveBeenCalledWith({
        issue: "preview-credentials",
    });
    mockGetUser.mockRejectedValueOnce({ status: 500, message: "private" });
    expect((await call()).json).toHaveBeenCalledWith({
        issue: "preview-provider",
    });
});

describe("the check before each payment", () => {
    const later = <T>(ms: number, value: T) =>
        new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.useRealTimers();
    });
    // Steps through a request and reports how long its answer took.
    async function timed(override = {}) {
        let result: Awaited<ReturnType<typeof call>>;
        void call(override).then((res) => (result = res));
        const settle = async () => {
            for (let i = 0; i < 30; i++) await Promise.resolve();
        };
        await settle();
        let ms = 0;
        for (; !result && ms < 2000; ms += 10) {
            jest.advanceTimersByTime(10);
            await settle();
        }
        return { ms, res: result };
    }

    test("waits for the slower of Oncyber and Privy, not for one after the other", async () => {
        mockAccountRead.mockImplementation(() => later(300, undefined));
        mockVerify.mockImplementation(() => later(50, { user_id: id }));
        mockGetUser.mockImplementation(() => later(150, owner));
        const { ms, res } = await timed();
        expect(ms).toBe(300);
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ needs: "ready", walletId: "key" })
        );
    });
    test("reads a Google account and its links together", async () => {
        const uid = "AbC123caseSensitiveUid";
        (auth as jest.Mock).mockResolvedValue(uid);
        mockAccount.mockImplementation(() => ({
            type: "web2",
            walletId: uid.toLowerCase(),
            providerId: "google.com",
        }));
        mockAccountRead.mockImplementation(() => later(100, undefined));
        mockLinksRead.mockImplementation(() => later(100, undefined));
        mockFirebaseUser.mockImplementation(() =>
            later(100, {
                disabled: false,
                providerData: [{ providerId: "google.com", uid: "google" }],
            })
        );
        const { ms, res } = await timed({
            body: { action: "available" },
            cookies: login(uid),
        });
        expect(ms).toBe(100);
        expect(res.json).toHaveBeenCalledWith({
            ...app,
            account: uid,
            method: "google",
        });
    });
    test("an account that can't be read says so before anything about its wallet", async () => {
        mockAccountRead.mockRejectedValueOnce(Error("unreachable"));
        mockVerify.mockRejectedValueOnce(Error("private"));
        const { res } = await timed();
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).not.toHaveBeenCalled();
        expect(res.end).toHaveBeenCalledWith();
    });
    test("keeps one Privy client, and drops it with its secret", async () => {
        process.env.PRIVY_TEMPO_APP_SECRET = "first";
        await call();
        await call({ body: { action: "balance", account } });
        await call();
        expect(PrivyClient).toHaveBeenCalledTimes(1);
        expect(mockVerify).toHaveBeenCalledTimes(2);
        process.env.PRIVY_TEMPO_APP_SECRET = "second";
        await call();
        expect(PrivyClient).toHaveBeenCalledTimes(2);
        expect(PrivyClient).toHaveBeenLastCalledWith({
            appId: app.appId,
            appSecret: "second",
        });
    });
});

test("incomplete, ambiguous or unsafe signers never prompt creation", async () => {
    for (const [patch, issue] of [
        [{ id: undefined }, "preview-sync"],
        [{ verified_at: 0 }, "preview-sync"],
        [{ address: account }, "preview-signer"],
        [{ user_can_sign: false }, "preview-policy"],
        [{ delegated: true }, "preview-policy"],
        [{ imported: true }, "preview-policy"],
        [{ recovery_method: "privy" }, "preview-migration"],
        [{ recovery_method: undefined }, "preview-sync"],
    ] as const) {
        mockGetUser.mockResolvedValueOnce({
            id,
            linked_accounts: [binding, { ...embedded, ...patch }],
        });
        expect((await call()).json).toHaveBeenCalledWith({ issue });
    }
    mockGetUser.mockResolvedValueOnce({
        id,
        linked_accounts: [binding, embedded, embedded],
    });
    expect((await call()).json).toHaveBeenCalledWith({
        issue: "preview-multiple",
    });
    expect(mockOwner).not.toHaveBeenCalled();
});

test("missing policy flags require independent proof of sole ownership", async () => {
    const signer = {
        ...embedded,
        wallet_client: undefined,
        verified_at: undefined,
        first_verified_at: 1,
        delegated: undefined,
    };
    mockGetUser.mockResolvedValue({ id, linked_accounts: [binding, signer] });
    expect((await call()).json).toHaveBeenCalledWith({
        issue: "preview-owner",
    });
    expect(mockOwner).toHaveBeenCalledWith(expect.anything(), id, {
        id: "key",
        address: wallet,
    });
    mockOwner.mockResolvedValueOnce(true);
    expect((await call()).json).toHaveBeenCalledWith({
        ...app,
        subject: id,
        needs: "ready",
        wallet,
        walletId: "key",
    });
    expect(signer.delegated).toBeUndefined();
});

describe("read-only profile balance", () => {
    const body = { action: "balance", account };
    test("reads only the cookie owner's verified game wallet without logging in or signing", async () => {
        mockBalance.mockResolvedValueOnce(23000n);
        expect((await call({ body })).json).toHaveBeenCalledWith({
            account,
            units: "23000",
        });
        expect(mockByCustom).toHaveBeenCalledWith({
            custom_user_id: binding.custom_user_id,
        });
        expect(mockBalance).toHaveBeenCalledWith(wallet);
        expect(mockByWallet).not.toHaveBeenCalled();
        expect(mockVerify).not.toHaveBeenCalled();
        expect(mockOwner).not.toHaveBeenCalled();
    });
    test("only confirmed absence counts as zero", async () => {
        mockByCustom.mockRejectedValueOnce({ status: 404 });
        mockByCustom.mockResolvedValueOnce({ id, linked_accounts: [binding] });
        for (let i = 0; i < 2; i++)
            expect((await call({ body })).json).toHaveBeenCalledWith({
                account,
                units: "0",
            });
        expect(mockBalance).not.toHaveBeenCalled();
        mockByCustom.mockRejectedValueOnce({ status: 500 });
        expect((await call({ body })).status).toHaveBeenCalledWith(503);
        mockBalance.mockRejectedValueOnce({ status: 404 });
        expect((await call({ body })).json).toHaveBeenCalledWith({
            issue: "preview-provider",
        });
    });
    test("rejects a submitted address, a different account, and ambiguous or stale links", async () => {
        expect(
            (await call({ body: { ...body, wallet } })).status
        ).toHaveBeenCalledWith(400);
        expect(
            (await call({ body: { ...body, account: wallet } })).status
        ).toHaveBeenCalledWith(403);
        expect(mockByCustom).not.toHaveBeenCalled();
        for (const linked_accounts of [
            [embedded],
            [binding, binding, embedded],
            [{ ...binding, custom_user_id: "another" }, embedded],
        ]) {
            mockByCustom.mockResolvedValueOnce({ id, linked_accounts });
            expect((await call({ body })).status).toHaveBeenCalledWith(409);
        }
        for (const linked_accounts of [
            [binding, embedded, embedded],
            [binding, { ...embedded, verified_at: 0 }],
            [binding, { ...embedded, address: account }],
        ]) {
            mockByCustom.mockResolvedValueOnce({ id, linked_accounts });
            expect((await call({ body })).status).toHaveBeenCalledWith(503);
        }
        expect(mockBalance).not.toHaveBeenCalled();
    });
});

describe("read-only managed swap quote", () => {
    const body = { action: "swapQuote", account, units: "2500000" };
    let minute = 30000000;
    const now = () => Math.floor(Date.now() / 1000);
    const result = () => ({
        caip2: "eip155:4217",
        destination_caip2: "eip155:1",
        input_token: OUSD.toLowerCase(),
        output_token: "native",
        input_amount: body.units,
        est_output_amount: "1000000000000000",
        minimum_output_amount: "995000000000000",
        expires_at: now() + 35,
        estimated_gas: {
            base_amount: "500",
            gas_asset: "OUSD",
            amount: "0.0005",
        },
        gas_estimate: "not for cross-chain",
        extra: "must stay private",
    });
    beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(++minute * 60000);
        mockQuote.mockImplementation(async () => result());
    });
    afterEach(() => {
        jest.useRealTimers();
        expect(mockByWallet).not.toHaveBeenCalled();
        expect(mockByEmail).not.toHaveBeenCalled();
        expect(mockVerify).not.toHaveBeenCalled();
        expect(mockGetUser).not.toHaveBeenCalled();
        expect(mockBalance).not.toHaveBeenCalled();
    });
    test("quotes only from the existing mapped wallet and projects a bounded response", async () => {
        const res = await call({ body });
        expect(PrivyClient).toHaveBeenCalledWith(
            expect.objectContaining({
                appId: app.appId,
                appSecret: "server-only",
                maxRetries: 0,
                timeout: 5000,
                logLevel: "off",
            })
        );
        expect(mockByCustom).toHaveBeenCalledWith({
            custom_user_id: binding.custom_user_id,
        });
        expect(mockQuote).toHaveBeenCalledTimes(1);
        expect(mockQuote).toHaveBeenCalledWith(embedded.id, {
            source: { caip2: "eip155:4217", asset_address: OUSD.toLowerCase() },
            destination: {
                caip2: "eip155:1",
                asset_address: "native",
                destination_address: wallet,
            },
            base_amount: body.units,
            amount_type: "exact_input",
            slippage_bps: 50,
        });
        expect(res.json).toHaveBeenCalledWith({
            owner: wallet,
            units: body.units,
            estimated: result().est_output_amount,
            minimum: result().minimum_output_amount,
            expires: now() + 35,
            gas: "500",
            gasAsset: "OUSD",
        });
        expect(mockSettings).not.toHaveBeenCalled();
        expect(mockOwner).not.toHaveBeenCalled();
    });
    test.each([
        ["USD", "751", "0.000751"],
        ["usd", "751000000000000", "0.000751000000000000"],
        ["USD", "750000000000001", "0.000750000000000001"],
        ["pathUSD", "751", "0.000751"],
    ])(
        "normalizes %s fees to whole microdollars %#",
        async (gas_asset, base_amount, amount) => {
            mockQuote.mockResolvedValueOnce({
                ...result(),
                estimated_gas: { gas_asset, base_amount, amount },
            });
            const res = await call({ body });
            expect(res.json.mock.calls[0][0]).toMatchObject({
                gas: "751",
                gasAsset: "USD",
            });
        }
    );
    test.each([
        ["ETH", "0.0005", "asset"],
        ["USD", undefined, "scale"],
        ["USD", "0.00005", "scale"],
        ["OUSD", "0.0000000000000005", "scale"],
        ["USD", "1e4", "scale"],
        ["USD", "private", "scale"],
    ])(
        "rejects inconsistent source gas with a bounded diagnostic %#",
        async (gas_asset, amount, reason) => {
            const warn = jest
                .spyOn(console, "warn")
                .mockImplementation(() => {});
            try {
                mockQuote.mockResolvedValueOnce({
                    ...result(),
                    estimated_gas: { gas_asset, base_amount: "500", amount },
                });
                const res = await call({ body });
                expect(res.status).toHaveBeenCalledWith(406);
                expect(res.json).not.toHaveBeenCalled();
                expect(warn.mock.calls).toEqual([
                    ["Tempo swap gas rejected", reason, gas_asset],
                ]);
            } finally {
                warn.mockRestore();
            }
        }
    );
    test.each(["1", "15000000"])(
        "accepts %s micro units and clamps a long expiry without guessing gas",
        async (units) => {
            mockQuote.mockResolvedValueOnce({
                ...result(),
                input_amount: units,
                estimated_gas: undefined,
                expires_at: now() + 120,
            });
            const res = await call({ body: { ...body, units } });
            expect(res.json.mock.calls[0][0]).toStrictEqual({
                owner: wallet,
                units,
                expires: now() + 45,
                estimated: result().est_output_amount,
                minimum: result().minimum_output_amount,
            });
        }
    );
    test("rejects alternate accounts, URLs, wallets, signed payloads and arbitrary terms before provider work", async () => {
        for (const fields of [
            ...[
                "",
                "0",
                "01",
                "1.0",
                "1e6",
                "15000001",
                "100000000",
                "-1",
                "1 ",
                " 1",
                1,
                null,
            ].map((units) => ({ units })),
            { wallet },
            { walletId: "key" },
            { destination: wallet },
            { token },
            { slippage_bps: 500 },
            { authorization_context: { user_jwts: [token] } },
        ]) {
            expect(
                (await call({ body: { ...body, ...fields } })).status
            ).toHaveBeenCalledWith(400);
        }
        for (const patch of [
            { method: "GET" },
            { query: { account } },
            { headers: { ...request.headers, authorization: "Bearer abc" } },
            { headers: { ...request.headers, origin: origins.production } },
            { headers: { ...request.headers, "sec-fetch-site": "cross-site" } },
            { headers: { ...request.headers, "x-oc-embedded": "0" } },
        ])
            expect(
                (await call({ body, ...patch })).status
            ).toHaveBeenCalledWith(404);
        process.env.VERCEL_TARGET_ENV = "production";
        expect((await call({ body })).status).toHaveBeenCalledWith(404);
        expect(auth).not.toHaveBeenCalled();
        expectNoPrivy();
    });
    test("remains off even for a fully configured production signing site", async () => {
        process.env.VERCEL_ENV = "production";
        delete process.env.VERCEL_TARGET_ENV;
        process.env.VERCEL_GIT_COMMIT_REF = "main";
        process.env.PRIVY_GAME_SIGNING_ORIGIN = origins.production;
        process.env.NEXT_PUBLIC_GAME_TEMPO_ORIGIN = origins.production;
        let production: typeof handler;
        jest.isolateModules(() => {
            production = require("./embeddedEndpoint").default;
        });
        const res = {
            setHeader: jest.fn(),
            status: jest.fn().mockReturnThis(),
            end: jest.fn(),
        };
        await production(
            {
                ...request,
                headers: {
                    ...request.headers,
                    host: new URL(origins.production).host,
                    origin: origins.production,
                },
                body,
            } as any,
            res as any
        );
        expect(res.status).toHaveBeenCalledWith(404);
        expect(mockByCustom).not.toHaveBeenCalled();
    });
    test("requires the Oncyber account and primary login cookie on this deployment", async () => {
        for (const override of [
            { cookies: {} },
            { cookies: login(wallet) },
            { cookies: { ...request.cookies, [account]: "other" } },
            { body: { ...body, account: wallet } },
        ])
            expect(
                (await call({ body, ...override })).status
            ).toHaveBeenCalledWith(403);
        (auth as jest.Mock).mockRejectedValueOnce(Error("guest"));
        expect((await call({ body })).status).toHaveBeenCalledWith(403);
        delete process.env.PRIVY_TEMPO_APP_SECRET;
        expect((await call({ body })).status).toHaveBeenCalledWith(503);
        expectNoPrivy();
    });
    test("does not provision or quote for absent, mismatched or ineligible accounts", async () => {
        mockByCustom.mockRejectedValueOnce({ status: 404 });
        expect((await call({ body })).status).toHaveBeenCalledWith(403);
        for (const patch of [
            { id: "other" },
            { is_guest: true },
            { frozen_at: 1 },
            { linked_accounts: [binding] },
            {
                linked_accounts: [
                    { ...binding, custom_user_id: "other" },
                    embedded,
                ],
            },
            { linked_accounts: [binding, embedded, embedded] },
            { linked_accounts: [binding, { ...embedded, id: " " }] },
            { linked_accounts: [binding, { ...embedded, imported: true }] },
            {
                linked_accounts: [
                    binding,
                    { ...embedded, recovery_method: "privy" },
                ],
            },
            { linked_accounts: [binding, { ...embedded, address: account }] },
            {
                linked_accounts: [
                    binding,
                    { ...embedded, delegated: undefined },
                ],
            },
        ]) {
            mockByCustom.mockResolvedValueOnce({ ...owner, ...patch });
            const res = await call({ body });
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).not.toHaveBeenCalled();
        }
        expect(mockQuote).not.toHaveBeenCalled();
    });
    test("uses the case-sensitive Google UID and rejects contradictory provider links", async () => {
        const uid = "GoogleUser42";
        const options = {
            cookies: login(uid),
            body: { ...body, account: uid },
        };
        (auth as jest.Mock).mockResolvedValue(uid);
        mockAccount.mockReturnValue({
            type: "web2",
            walletId: uid.toLowerCase(),
            providerId: "google.com",
        });
        mockFirebaseUser.mockResolvedValue({
            providerData: [{ providerId: "google.com", uid: "verified" }],
        });
        const custom_user_id = gameSubject(app.appId, uid);
        for (const subject of ["other", "verified"]) {
            mockByCustom.mockResolvedValueOnce({
                id,
                linked_accounts: [
                    { ...binding, custom_user_id },
                    { type: "google_oauth", subject, verified_at: 1 },
                    embedded,
                ],
            });
        }
        expect((await call(options)).status).toHaveBeenCalledWith(403);
        expect((await call(options)).json).toHaveBeenCalledWith(
            expect.objectContaining({ owner: wallet })
        );
        expect(mockByCustom).toHaveBeenCalledWith({ custom_user_id });
        expect(mockQuote).toHaveBeenCalledTimes(1);
    });
    test.each([
        { caip2: "eip155:1" },
        { destination_caip2: "eip155:4217" },
        { input_token: wallet },
        { output_token: OUSD },
        { input_amount: "2500001" },
        { destination_address: account },
        { wallet_id: "other" },
        { est_output_amount: "01" },
        { minimum_output_amount: 0 },
        { minimum_output_amount: "1000000000000001" },
        { minimum_output_amount: "994999999999999" },
        { minimum_output_amount: "0" },
        { est_output_amount: "1e17" },
        {
            est_output_amount: "10000000000000001",
            minimum_output_amount: "10000000000000000",
        },
        { expires_at: 0 },
        { expires_at: 1_800_000_000_000 },
        { expires_at: 1_800_100_000.5 },
        { expires_at: undefined },
        { estimated_gas: { base_amount: "1" } },
        { estimated_gas: { base_amount: "-1", gas_asset: "ETH" } },
        { estimated_gas: { base_amount: "0", gas_asset: "<html>" } },
    ])("rejects an invalid provider response %#", async (patch) => {
        mockQuote.mockResolvedValueOnce({ ...result(), ...patch });
        const res = await call({ body });
        expect(res.status).toHaveBeenCalledWith(422);
        expect(res.json).not.toHaveBeenCalled();
    });
    test("expired quotes and unsupported pairs return no private data", async () => {
        mockQuote.mockResolvedValueOnce({ ...result(), expires_at: now() });
        for (const status of [400, 404, 422])
            mockQuote.mockRejectedValueOnce({ status, message: "private" });
        for (let i = 0; i < 4; i++) {
            const res = await call({ body });
            expect(res.status).toHaveBeenCalledWith(422);
            expect(res.json).not.toHaveBeenCalled();
        }
    });
    test("only a validated quote can use the separate app secret", async () => {
        process.env.PRIVY_TEMPO_SWAP_SECRET = " quote-only ";
        mockByCustom.mockRejectedValueOnce({ status: 404 });
        expect((await call({ body })).status).toHaveBeenCalledWith(403);
        expect(PrivyClient).toHaveBeenCalledTimes(1);
        expect(mockQuote).not.toHaveBeenCalled();
        const res = await call({ body });
        expect(PrivyClient).toHaveBeenCalledTimes(3);
        for (const [i, key] of [
            "server-only",
            "server-only",
            "quote-only",
        ].entries())
            expect(PrivyClient).toHaveBeenNthCalledWith(
                i + 1,
                expect.objectContaining({ appSecret: key, appId: app.appId })
            );
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ owner: wallet })
        );
        expect(JSON.stringify(res.json.mock.calls)).not.toContain("quote-only");
    });
    test("only the specific Privy permission error on the quote identifies insufficient scope", async () => {
        const failure = {
            status: 403,
            error: {
                code: "insufficient_app_secret_permissions",
                message: "private",
            },
        };
        mockByCustom.mockRejectedValueOnce(failure);
        expect((await call({ body })).status).toHaveBeenCalledWith(503);
        mockQuote.mockRejectedValueOnce(failure);
        const res = await call({ body });
        expect(res.status).toHaveBeenCalledWith(424);
        expect(res.json).not.toHaveBeenCalled();
        expect(res.end).toHaveBeenCalledWith();
        mockQuote.mockRejectedValueOnce({ ...failure, status: 401 });
        expect((await call({ body })).status).toHaveBeenCalledWith(502);
    });
    test("provider unavailable or unauthorized never returns provider text or an estimated substitute", async () => {
        for (const failure of [mockByCustom, mockQuote]) {
            for (const status of [401, 403, 500, 429, undefined]) {
                failure.mockRejectedValueOnce({ status, message: "private" });
                const res = await call({ body });
                expect(res.status).toHaveBeenCalledWith(
                    status === 429
                        ? 429
                        : failure === mockQuote && [401, 403].includes(status)
                        ? 502
                        : 503
                );
                expect(res.json).not.toHaveBeenCalled();
            }
        }
    });
    test("limits attempts including failures before lookups without persisting any data", async () => {
        mockByCustom.mockRejectedValueOnce({ status: 500 });
        const results = await Promise.all(
            Array.from({ length: 13 }, () => call({ body }))
        );
        expect(
            results.filter((r) => r.status.mock.calls[0]?.[0] === 429)
        ).toHaveLength(1);
        expect(mockByCustom).toHaveBeenCalledTimes(12);
        expect(mockQuote).toHaveBeenCalledTimes(11);
        jest.advanceTimersByTime(60000);
        expect((await call({ body })).json).toHaveBeenCalled();
        expect(mockByCustom).toHaveBeenCalledTimes(13);
    });
    test("times out without starting a quote for a late mapping", async () => {
        let resume: (user: typeof owner) => void;
        mockByCustom.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    resume = resolve;
                })
        );
        const task = call({ body });
        for (let i = 0; i < 30; i++) await Promise.resolve();
        expect(mockByCustom).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(9001);
        expect((await task).status).toHaveBeenCalledWith(503);
        resume(owner);
        for (let i = 0; i < 30; i++) await Promise.resolve();
        expect(mockQuote).not.toHaveBeenCalled();
    });
    test("times out once if Privy stalls on the actual quote", async () => {
        mockQuote.mockImplementationOnce(() => new Promise(() => {}));
        const task = call({ body });
        for (let i = 0; i < 30; i++) await Promise.resolve();
        expect(mockQuote).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(9001);
        const res = await task;
        expect(res.status).toHaveBeenCalledWith(503);
        expect(res.json).not.toHaveBeenCalled();
    });
});

describe("Oncyber session exchange", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
        namedCurve: "prime256v1",
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    const body = { action: "session", account, appId: app.appId };
    const sub = gameSubject(app.appId, account);
    const options: jwt.VerifyOptions = {
        algorithms: ["ES256"],
        issuer: ORIGIN,
        audience: app.appId,
        subject: sub,
    };
    beforeEach(() => {
        process.env.PRIVY_GAME_JWT_PRIVATE_KEY = privateKey.replace(
            /\n/g,
            "\\n"
        );
        mockByWallet.mockRejectedValue({ status: 404 });
        mockByEmail.mockRejectedValue({ status: 404 });
    });

    function discover(override = {}) {
        const res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn(),
            end: jest.fn(),
            setHeader: jest.fn(),
        };
        jwks(
            {
                method: "GET",
                headers: { host: new URL(ORIGIN).host },
                query: {},
                ...override,
            } as any,
            res as any
        );
        return res;
    }

    test("the public key set verifies the live session format without exposing private fields", async () => {
        const head = discover({ method: "HEAD" });
        expect(head.status).toHaveBeenCalledWith(200);
        expect(head.json).not.toHaveBeenCalled();
        const keys = discover();
        expect(keys.status).toHaveBeenCalledWith(200);
        expect(keys.json).toHaveBeenCalledWith({
            keys: [
                {
                    kty: "EC",
                    crv: "P-256",
                    alg: "ES256",
                    use: "sig",
                    x: expect.stringMatching(/^[\w-]{43}$/),
                    y: expect.stringMatching(/^[\w-]{43}$/),
                    kid: expect.stringMatching(/^[a-f0-9]{64}$/),
                },
            ],
        });
        expect(auth).not.toHaveBeenCalled();
        expectNoPrivy();
        const [key] = keys.json.mock.calls[0][0].keys;
        const pem = createPublicKey({ key, format: "jwk" } as any).export({
            format: "pem",
            type: "spki",
        });
        expect(pem).toBe(publicKey);
        const token = (await call({ body })).json.mock.calls[0][0].jwt;
        const decoded = jwt.verify(token, publicKey, {
            ...options,
            complete: true,
        }) as any;
        expect(decoded.header).toMatchObject({ kid: key.kid, alg: "ES256" });
        expect(decoded.payload.sub).toBe(sub);
        process.env.PRIVY_GAME_JWT_PRIVATE_KEY = generateKeyPairSync("ec", {
            namedCurve: "prime256v1",
            privateKeyEncoding: { format: "pem", type: "pkcs8" },
            publicKeyEncoding: { type: "spki", format: "pem" },
        }).privateKey;
        expect(discover().json.mock.calls[0][0].keys[0].kid).not.toBe(key.kid);
    });

    test("key discovery fails closed off-host or without the configured P-256 signer", () => {
        for (const override of [
            { method: "POST" },
            { headers: { host: "other.vercel.app" } },
            { query: { kid: "untrusted" } },
        ])
            expect(discover(override).status).toHaveBeenCalledWith(404);
        for (const value of ["", "invalid", publicKey]) {
            process.env.PRIVY_GAME_JWT_PRIVATE_KEY = value;
            const res = discover();
            expect(res.status).toHaveBeenCalledWith(503);
            expect(res.json).not.toHaveBeenCalled();
        }
        process.env.PRIVY_GAME_JWT_PRIVATE_KEY = privateKey;
        process.env.VERCEL_GIT_COMMIT_REF = "other";
        expect(discover().status).toHaveBeenCalledWith(404);
        expectNoPrivy();
    });

    test("only a session request gets a short-lived, account- and app-bound proof", async () => {
        const available = await call({ body: { action: "available" } });
        expect(available.json).toHaveBeenCalledWith({
            ...app,
            oncyberSession: true,
        });
        expect(mockByWallet).not.toHaveBeenCalled();

        const res = await call({ body });
        expect(mockByWallet).toHaveBeenCalledWith({ address: account });
        const result = res.json.mock.calls[0][0];
        expect(result).toEqual({
            ...app,
            oncyberSession: true,
            jwt: expect.any(String),
        });
        const claims = jwt.verify(
            result.jwt,
            publicKey,
            options
        ) as jwt.JwtPayload;
        expect(claims).toEqual({
            sub,
            aud: app.appId,
            iss: ORIGIN,
            jti: expect.any(String),
            iat: expect.any(Number),
            exp: claims.iat + 60,
        });
        expect(claims.sub).not.toContain(account);
        expect(claims.sub).not.toBe(gameSubject("other-app", account));
        expect(claims.sub).not.toBe(gameSubject(app.appId, wallet));
        expect(() =>
            jwt.verify(result.jwt, publicKey, {
                ...options,
                clockTimestamp: claims.exp,
            })
        ).toThrow(/expired/);
        expect(JSON.stringify(result)).not.toContain("PRIVATE KEY");

        mockByWallet.mockResolvedValueOnce({
            id,
            linked_accounts: [parent, binding, embedded],
        });
        const again = await call({ body });
        const retry = jwt.verify(
            again.json.mock.calls[0][0].jwt,
            publicKey,
            options
        ) as jwt.JwtPayload;
        expect(retry.jti).not.toBe(claims.jti);
    });

    test("a production cutover keeps the existing subject and changes only the issuer", async () => {
        const production = "https://www.oncyber.com";
        process.env = {
            ...process.env,
            VERCEL_ENV: "production",
            VERCEL_GIT_COMMIT_REF: "main",
            PRIVY_GAME_SIGNING_ORIGIN: production,
            NEXT_PUBLIC_GAME_TEMPO_ORIGIN: production,
        };
        let release: typeof handler;
        let releaseAuth: jest.Mock;
        jest.isolateModules(() => {
            release = require("./embeddedEndpoint").default;
            releaseAuth = require("@utils/middlewares/authMiddleware").auth;
        });
        releaseAuth.mockResolvedValue(account);
        const res = {
            status: jest.fn().mockReturnThis(),
            end: jest.fn(),
            json: jest.fn(),
            setHeader: jest.fn(),
        };
        await release({ ...request, body } as any, res as any);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(releaseAuth).not.toHaveBeenCalled();
        const headers = {
            ...request.headers,
            origin: production,
            host: new URL(production).host,
        };
        await release(
            {
                ...request,
                headers,
                body,
                cookies: login(account, headers),
            } as any,
            res as any
        );
        const result = res.json.mock.calls[0][0];
        expect(
            jwt.verify(result.jwt, publicKey, {
                ...options,
                issuer: production,
            })
        ).toMatchObject({ sub, aud: app.appId, iss: production });
        expect(() => jwt.verify(result.jwt, publicKey, options)).toThrow(
            /issuer/
        );
        await release(
            {
                ...request,
                headers,
                body: { action: "balance", account },
            } as any,
            res as any
        );
        expect(mockByCustom).toHaveBeenCalledWith({ custom_user_id: sub });
        expect(res.json).toHaveBeenLastCalledWith({ account, units: "0" });
    });

    test("a mismatched origin, account, app, cookie or missing signing key never gets a JWT", async () => {
        const crossOrigin = await call({
            body,
            headers: { ...request.headers, origin: "https://other.test" },
        });
        expect(crossOrigin.status).toHaveBeenCalledWith(404);
        expect(crossOrigin.json).not.toHaveBeenCalled();
        expect(auth).not.toHaveBeenCalled();
        for (const patch of [{ account: wallet }, { appId: "other" }]) {
            const denied = await call({ body: { ...body, ...patch } });
            expect(denied.status).toHaveBeenCalledWith(403);
            expect(denied.json).not.toHaveBeenCalled();
        }
        (auth as jest.Mock).mockRejectedValueOnce(Error("no session"));
        expect((await call({ body })).status).toHaveBeenCalledWith(403);
        delete process.env.PRIVY_GAME_JWT_PRIVATE_KEY;
        expect((await call({ body })).status).toHaveBeenCalledWith(403);
        process.env.PRIVY_GAME_JWT_PRIVATE_KEY = "invalid key";
        expect((await call({ body })).status).toHaveBeenCalledWith(403);
        expect(mockByWallet).not.toHaveBeenCalled();
    });

    test("an unresolved previous Privy identity or lookup failure cannot cause a new wallet", async () => {
        for (const prior of [
            { linked_accounts: [parent, embedded] },
            { linked_accounts: [{ ...binding, custom_user_id: "another" }] },
            { linked_accounts: [{ ...binding, verified_at: 0 }] },
            { linked_accounts: [binding], frozen_at: 1 },
            { linked_accounts: [binding], is_guest: true },
        ]) {
            mockByWallet.mockResolvedValueOnce({ id, ...prior });
            const blocked = await call({ body });
            expect(blocked.status).toHaveBeenCalledWith(409);
            expect(blocked.json).not.toHaveBeenCalled();
        }
        mockByWallet.mockRejectedValueOnce({ status: 503 });
        const failed = await call({ body });
        expect(failed.status).toHaveBeenCalledWith(503);
        expect(failed.json).toHaveBeenCalledWith({ issue: "preview-provider" });
        mockByWallet.mockResolvedValueOnce(owner);
        mockByCustom.mockResolvedValueOnce({
            ...owner,
            id: "did:privy:different",
        });
        expect((await call({ body })).status).toHaveBeenCalledWith(409);
    });
    test("preflights the app ID and TEE before issuing a JWT", async () => {
        mockSettings.mockResolvedValueOnce({ ...settings, id: "visitor" });
        expect((await call({ body })).json).toHaveBeenCalledWith({
            issue: "preview-config",
        });
        mockSettings.mockResolvedValueOnce({
            ...settings,
            embedded_wallet_config: { mode: "legacy-embedded-wallets-only" },
        });
        expect((await call({ body })).json).toHaveBeenCalledWith({
            issue: "preview-upgrade",
        });
        mockSettings.mockRejectedValueOnce({ status: 401 });
        expect((await call({ body })).json).toHaveBeenCalledWith({
            issue: "preview-credentials",
        });
        expect(mockByWallet).not.toHaveBeenCalled();
        mockSettings.mockResolvedValueOnce({
            ...settings,
            custom_jwt_auth: false,
        });
        expect((await call({ body })).json).toHaveBeenCalledWith({
            ...app,
            jwt: expect.any(String),
        });
    });

    test("only the exact verified custom identity may create or use a user-owned Unified wallet", async () => {
        mockGetUser.mockResolvedValueOnce({ id, linked_accounts: [binding] });
        expect((await call()).json).toHaveBeenCalledWith({
            ...app,
            oncyberSession: true,
            subject: id,
            needs: "create",
        });
        mockGetUser.mockResolvedValueOnce({
            id,
            linked_accounts: [binding, embedded],
        });
        expect((await call()).json).toHaveBeenCalledWith({
            ...app,
            oncyberSession: true,
            subject: id,
            needs: "ready",
            wallet,
            walletId: "key",
        });
        for (const linked_accounts of [
            [parent, embedded],
            [parent, { ...binding, verified_at: 0 }],
            [{ ...binding, custom_user_id: "another" }, embedded],
            [binding, binding, embedded],
            [binding, { ...binding, verified_at: 0 }, embedded],
        ]) {
            mockGetUser.mockResolvedValueOnce({ id, linked_accounts });
            expect((await call()).status).toHaveBeenCalledWith(409);
        }
        for (const linked_accounts of [
            [binding, { ...parent, address: wallet }, embedded],
            [binding, { ...embedded, delegated: true }],
            [binding, { ...embedded, imported: true }],
            [binding, { ...embedded, recovery_method: "privy" }],
        ]) {
            mockGetUser.mockResolvedValueOnce({ id, linked_accounts });
            expect((await call()).status).toHaveBeenCalledWith(403);
        }
    });

    test("Google lookup can block a duplicate but only the Oncyber UID identifies the player", async () => {
        const uid = "GoogleUser42";
        const email = "player@example.test";
        request.cookies = login(uid);
        (auth as jest.Mock).mockResolvedValue(uid);
        mockAccount.mockReturnValue({
            type: "web2",
            walletId: uid.toLowerCase(),
            providerId: "google.com",
        });
        mockFirebaseUser.mockResolvedValue({
            providerData: [
                { providerId: "google.com", uid: "provider-42", email },
            ],
        });
        const googleSession = { body: { ...body, account: uid } };
        mockByEmail.mockResolvedValueOnce({ id, linked_accounts: [embedded] });
        expect((await call(googleSession)).status).toHaveBeenCalledWith(409);
        expect(mockByEmail).toHaveBeenCalledWith({ address: email });
        expect(mockByWallet).not.toHaveBeenCalled();
        const res = await call(googleSession);
        const custom_user_id = gameSubject(app.appId, uid);
        jwt.verify(res.json.mock.calls[0][0].jwt, publicKey, {
            ...options,
            subject: custom_user_id,
        });
        const custom = { ...binding, custom_user_id };
        mockGetUser.mockResolvedValueOnce({
            id,
            linked_accounts: [custom, embedded],
        });
        expect((await call()).json).toHaveBeenCalledWith(
            expect.objectContaining({ account: uid, method: "google", wallet })
        );
        mockGetUser.mockResolvedValueOnce({
            id,
            linked_accounts: [
                custom,
                embedded,
                { type: "google_oauth", subject: "another", verified_at: 1 },
            ],
        });
        expect((await call()).status).toHaveBeenCalledWith(403);
    });
});
