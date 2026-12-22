/** @jest-environment node */
import { generateKeyPairSync } from "crypto";
import jwt from "jsonwebtoken";
import { gameSubject } from "./oncyberSession";
import handler from "../../../../../pages/api/commerce/embedded";
import { auth } from "@utils/middlewares/authMiddleware";
import { PrivyClient } from "./provider";
import { ORIGIN } from "../../mainnet/terms";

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
jest.mock("./verifyWalletOwner", () => ({
    verifyWalletOwner: (...args: unknown[]) => mockOwner(...args),
}));
jest.mock("./tempoBalance", () => ({
    tempoBalance: (...args: unknown[]) => mockBalance(...args),
}));
const mockFirebaseUser = jest.fn();
const mockAccount = jest.fn();
jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));
jest.mock("@utils/firebaseAdmin", () => ({
    auth: () => ({ getUser: mockFirebaseUser }),
    db: {
        collection: () => ({
            doc: (key: string) => ({
                get: async () => ({
                    exists: true,
                    data: () => mockAccount(key),
                    ref: {
                        collection: () => ({
                            limit: () => ({
                                get: async () => ({ size: 0, docs: [] }),
                            }),
                        }),
                    },
                }),
            }),
        }),
    },
}));
jest.mock("./provider", () => ({
    PrivyClient: jest.fn().mockImplementation(() => ({
        apps: () => ({ getSettings: mockSettings }),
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
const app = { account, appId: "live", method: "wallet" };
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
        PRIVY_GAME_WALLET: "tempo-mainnet",
        GAME_TEMPO_MAINNET: "",
        PRIVY_TEMPO_APP_ID: "live",
        PRIVY_TEMPO_APP_SECRET: "server-only",
        PRIVY_APP_ID: "visitor",
        PRIVY_APP_SECRET: "visitor-only",
    };
    delete process.env.PRIVY_GAME_JWT_PRIVATE_KEY;
    jest.clearAllMocks();
    mockSettings.mockResolvedValue({
        embedded_wallet_config: { mode: "legacy-embedded-wallets-only" },
    });
    mockOwner.mockResolvedValue(false);
    mockBalance.mockResolvedValue(0n);
    mockByWallet.mockResolvedValue({ id, linked_accounts: [parent, embedded] });
    mockAccount.mockImplementation((key: string) => ({
        type: "web3",
        walletId: key,
    }));
    (auth as jest.Mock).mockResolvedValue(account);
    mockVerify.mockResolvedValue({ user_id: id });
    mockGetUser.mockResolvedValue({ id, linked_accounts: [parent, embedded] });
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
        appId: "live",
        appSecret: "server-only",
    });
    expect(mockVerify).toHaveBeenCalledWith(token);
    expect(mockGetUser).toHaveBeenCalledWith(id);
    expect((auth as jest.Mock).mock.calls[1][0]).not.toHaveProperty("body");
});
test("existing Vercel credentials work without any Tempo override and only the visitor app ID is public", async () => {
    delete process.env.PRIVY_TEMPO_APP_ID;
    delete process.env.PRIVY_TEMPO_APP_SECRET;
    delete process.env.PRIVY_GAME_WALLET;
    const visitor = { ...app, appId: "visitor" };
    const available = await call({ body: { action: "available" } });
    expect(available.json).toHaveBeenCalledWith(visitor);
    expect(PrivyClient).not.toHaveBeenCalled();
    const verified = await call();
    expect(PrivyClient).toHaveBeenCalledWith({
        appId: "visitor",
        appSecret: "visitor-only",
    });
    expect(verified.json).toHaveBeenCalledWith({
        ...visitor,
        subject: id,
        needs: "ready",
        wallet,
        walletId: "key",
    });
    mockGetUser.mockResolvedValueOnce({
        id,
        linked_accounts: [parent, { ...embedded, delegated: true }],
    });
    expect((await call()).status).toHaveBeenCalledWith(403);
});
test("disabled, cross-site and incomplete credential requests are rejected before auth", async () => {
    for (const flags of [
        { VERCEL_ENV: "production" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { VERCEL_GIT_PULL_REQUEST_ID: "2" },
        { GAME_TEMPO_MAINNET: "off" },
        { PRIVY_GAME_WALLET: "moderato" },
        { PRIVY_TEMPO_APP_SECRET: "" },
        { PRIVY_TEMPO_APP_ID: "" },
        { PRIVY_GAME_WALLET: "off" },
        {
            PRIVY_TEMPO_APP_ID: "",
            PRIVY_TEMPO_APP_SECRET: "",
            PRIVY_APP_SECRET: "",
        },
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
test("only a matching primary account with no existing wallet may provision", async () => {
    mockGetUser.mockResolvedValueOnce({ id, linked_accounts: [parent] });
    expect((await call()).json).toHaveBeenCalledWith({
        ...app,
        subject: id,
        needs: "create",
    });
    for (const patch of [
        { linked_accounts: [embedded] },
        { is_guest: true },
        { id: "did:privy:other" },
        { frozen_at: 1 },
        ...[
            { recovery_method: "privy" },
            { address: account },
            { delegated: true },
            { user_can_sign: false },
            { imported: true },
        ].map((fields) => ({
            linked_accounts: [parent, { ...embedded, ...fields }],
        })),
    ]) {
        mockGetUser.mockResolvedValueOnce({
            id,
            linked_accounts: [parent, embedded],
            ...patch,
        });
        expect((await call()).status).toHaveBeenCalledWith(403);
    }
});

describe("read-only profile balance", () => {
    const body = { action: "balance", account };
    test("reads only the cookie owner's verified game wallet without Privy login or signing", async () => {
        mockBalance.mockResolvedValueOnce(1020001n);
        for (const units of ["1020001", "0"]) {
            const res = await call({ body });
            expect(res.json).toHaveBeenCalledWith({ account, units });
            expect(mockByWallet).toHaveBeenCalledWith({ address: account });
            expect(mockBalance).toHaveBeenCalledWith(wallet);
        }
        expect(mockVerify).not.toHaveBeenCalled();
        expect(mockOwner).not.toHaveBeenCalled();
        expect(mockGetUser).not.toHaveBeenCalled();
    });
    test("only a confirmed absence is an empty balance", async () => {
        mockByWallet
            .mockRejectedValueOnce({ status: 404 })
            .mockResolvedValueOnce({ id, linked_accounts: [parent] })
            .mockRejectedValueOnce({ status: 503 });
        for (let i = 0; i < 2; i++)
            expect((await call({ body })).json).toHaveBeenCalledWith({
                account,
                units: "0",
            });
        expect(mockBalance).not.toHaveBeenCalled();
        expect((await call({ body })).json).not.toHaveBeenCalled();
        mockBalance.mockRejectedValueOnce({ status: 404 });
        expect((await call({ body })).json).not.toHaveBeenCalled();
    });
    test("rejects foreign accounts, extra addresses and unverified or ambiguous bindings", async () => {
        for (const patch of [
            { account: wallet },
            { wallet },
            { previewLogin: true },
        ])
            expect(
                (await call({ body: { ...body, ...patch } })).json
            ).not.toHaveBeenCalled();
        expect(mockByWallet).not.toHaveBeenCalled();
        for (const linked_accounts of [
            [embedded],
            [parent, embedded, embedded],
            [parent, { ...embedded, verified_at: 0 }],
            [parent, { ...embedded, address: account }],
            [
                parent,
                embedded,
                {
                    type: "custom_auth",
                    custom_user_id: "other",
                    verified_at: 1,
                },
            ],
        ]) {
            mockByWallet.mockResolvedValueOnce({ id, linked_accounts });
            expect((await call({ body })).json).not.toHaveBeenCalled();
        }
        expect(mockBalance).not.toHaveBeenCalled();
    });
    test("a JWT account must have the same verified Privy subject", async () => {
        process.env.PRIVY_GAME_JWT_PRIVATE_KEY = "unused";
        const custom_user_id = gameSubject(app.appId, account);
        const binding = { type: "custom_auth", custom_user_id, verified_at: 1 };
        mockByCustom
            .mockResolvedValueOnce({ id, linked_accounts: [binding, embedded] })
            .mockResolvedValueOnce({ id, linked_accounts: [parent, embedded] });
        expect((await call({ body })).json).toHaveBeenCalledWith({
            account,
            units: "0",
        });
        expect(mockByCustom).toHaveBeenCalledWith({ custom_user_id });
        expect((await call({ body })).json).not.toHaveBeenCalled();
        expect(mockBalance).toHaveBeenCalledTimes(1);
        expect(mockByWallet).not.toHaveBeenCalled();
    });
});

describe("temporary Privy sign-in for the invited wallet", () => {
    const tester = "0x76db02500f7631d57bc2dcdca9d4cf782b99e119";
    const available = { action: "available", previewLogin: true };
    const verify = { ...request.body, previewLogin: true };
    const approved = { ...app, account: tester, previewLogin: true };
    const proof = { ...parent, address: tester };
    const binding = {
        type: "custom_auth",
        custom_user_id: gameSubject(app.appId, tester),
        verified_at: 1,
    };
    beforeEach(() => {
        delete process.env.PRIVY_GAME_PREVIEW_LOGIN;
        (auth as jest.Mock).mockResolvedValue(tester);
        mockGetUser.mockResolvedValue({
            id,
            linked_accounts: [proof, embedded],
        });
    });

    test("a configured key still requires SSO on the normal path", async () => {
        process.env.PRIVY_GAME_JWT_PRIVATE_KEY = "unused";
        expect(
            (await call({ body: { action: "available" } })).json
        ).toHaveBeenCalledWith({
            ...app,
            account: tester,
            oncyberSession: true,
        });
        expect((await call()).status).toHaveBeenCalledWith(403);
        expect((await call({ body: available })).json).toHaveBeenCalledWith(
            approved
        );
        expect((await call({ body: verify })).json).toHaveBeenCalledWith({
            ...approved,
            subject: id,
            needs: "ready",
            wallet,
            walletId: "key",
        });
        expect(
            (
                await call({
                    body: {
                        action: "session",
                        account: tester,
                        appId: app.appId,
                        previewLogin: true,
                    },
                })
            ).status
        ).toHaveBeenCalledWith(400);
        expect(mockByWallet).not.toHaveBeenCalled();
    });

    test("ignores surrounding whitespace in both Vercel credentials", async () => {
        process.env.PRIVY_TEMPO_APP_ID = " live\n";
        process.env.PRIVY_TEMPO_APP_SECRET = "server-only\r\n";
        const res = await call({ body: verify });
        expect(PrivyClient).toHaveBeenCalledWith({
            appId: "live",
            appSecret: "server-only",
        });
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ needs: "ready" })
        );
    });

    test("separates invalid sign-in, app authentication and a failed lookup without leaking details", async () => {
        mockVerify.mockRejectedValueOnce(Error("private session"));
        mockGetUser
            .mockRejectedValueOnce({ status: 401, message: "private secret" })
            .mockRejectedValueOnce({
                status: 503,
                message: "unfiltered response",
            });
        for (const [issue, status] of [
            ["preview-session", 403],
            ["preview-credentials", 503],
            ["preview-provider", 503],
        ]) {
            const res = await call({ body: verify });
            expect(res.status).toHaveBeenCalledWith(status);
            expect(res.json).toHaveBeenCalledWith({ issue });
        }
        expect(mockGetUser).toHaveBeenCalledTimes(2);
    });

    test("recognizes verified current Privy wallet fields without legacy aliases", async () => {
        const external = {
            ...proof,
            wallet_client: undefined,
            connector_type: "injected",
            wallet_client_type: "metamask",
            verified_at: undefined,
            latest_verified_at: 15,
        };
        const signer = {
            ...embedded,
            wallet_client: undefined,
            verified_at: undefined,
            first_verified_at: 12,
        };
        mockGetUser.mockResolvedValueOnce({
            id,
            linked_accounts: [external, signer],
        });
        expect((await call({ body: verify })).json).toHaveBeenCalledWith({
            ...approved,
            subject: id,
            needs: "ready",
            wallet,
            walletId: "key",
        });
    });

    test("the pilot profile uses the verified tester wallet without issuing a JWT", async () => {
        process.env.PRIVY_GAME_JWT_PRIVATE_KEY = "unused";
        mockByWallet.mockResolvedValueOnce({
            id,
            linked_accounts: [proof, embedded],
        });
        mockBalance.mockResolvedValueOnce(20000n);
        const res = await call({
            body: { action: "balance", account: tester, previewLogin: true },
        });
        expect(res.json).toHaveBeenCalledWith({
            account: tester,
            units: "20000",
        });
        expect(mockByWallet).toHaveBeenCalledWith({ address: tester });
        expect(mockByCustom).not.toHaveBeenCalled();
    });
    test("missing signer flags require independent wallet and sole-owner verification", async () => {
        const incomplete = {
            ...embedded,
            user_can_sign: undefined,
            delegated: undefined,
            imported: undefined,
        };
        mockGetUser.mockResolvedValue({
            id,
            linked_accounts: [proof, incomplete],
        });
        mockOwner.mockResolvedValueOnce(true);
        expect((await call({ body: verify })).json).toHaveBeenCalledWith({
            ...approved,
            subject: id,
            needs: "ready",
            wallet,
            walletId: "key",
        });
        expect(mockOwner).toHaveBeenCalledWith(expect.anything(), id, {
            id: "key",
            address: wallet,
        });
        expect((await call({ body: verify })).json).toHaveBeenCalledWith({
            issue: "preview-owner",
        });
        mockOwner.mockRejectedValueOnce({ status: 503, message: "secret" });
        expect((await call({ body: verify })).json).toHaveBeenCalledWith({
            issue: "preview-provider",
        });
    });
    test("explicit denials or a mismatched primary never trigger an ownership fallback", async () => {
        for (const linked_accounts of [
            [parent, { ...embedded, user_can_sign: undefined }],
            [proof, { ...embedded, user_can_sign: undefined, delegated: true }],
            [proof, { ...embedded, user_can_sign: false, imported: undefined }],
            [proof, { ...embedded, delegated: undefined, imported: true }],
            [proof, { ...embedded, user_can_sign: undefined, address: tester }],
            [
                proof,
                {
                    ...embedded,
                    wallet_client_type: "privy-v2",
                    user_can_sign: undefined,
                },
            ],
        ]) {
            mockGetUser.mockResolvedValueOnce({ id, linked_accounts });
            expect((await call({ body: verify })).status).toHaveBeenCalledWith(
                403
            );
        }
        expect(mockOwner).not.toHaveBeenCalled();
    });
    test("distinguishes a pending wallet upgrade from an app in legacy mode", async () => {
        mockSettings.mockResolvedValueOnce({
            embedded_wallet_config: {
                mode: "user-controlled-server-wallets-only",
            },
        });
        mockGetUser.mockResolvedValue({
            id,
            linked_accounts: [
                proof,
                { ...embedded, recovery_method: "privy", id: null },
            ],
        });
        for (const issue of ["preview-migration", "preview-upgrade"])
            expect((await call({ body: verify })).json).toHaveBeenCalledWith({
                issue,
            });
        expect(mockOwner).not.toHaveBeenCalled();
    });
    test("only an explicitly different external wallet yields mismatch", async () => {
        for (const [linked_accounts, issue] of [
            [[parent], "preview-mismatch"],
            [[], "preview-proof"],
            [
                [{ ...proof, verified_at: 0, latest_verified_at: 21 }],
                "preview-proof",
            ],
            [[{ ...proof, wallet_client: undefined }], "preview-proof"],
            [[proof, { ...embedded, verified_at: undefined }], "preview-sync"],
            [[proof, { ...embedded, id: null }], "preview-sync"],
            [[proof, { ...embedded, delegated: true }], "preview-policy"],
            [
                [proof, { ...embedded, user_can_sign: undefined }],
                "preview-owner",
            ],
            [[proof, { ...embedded, imported: true }], "preview-policy"],
            [
                [proof, { ...embedded, recovery_method: "privy" }],
                "preview-upgrade",
            ],
            [[proof, embedded, embedded], "preview-multiple"],
        ]) {
            mockGetUser.mockResolvedValueOnce({ id, linked_accounts });
            const res = await call({ body: verify });
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({ issue });
        }
    });

    test("a URL, a submitted account or a different cookie cannot grant access", async () => {
        (auth as jest.Mock).mockResolvedValue(account);
        for (const body of [available, verify]) {
            expect((await call({ body })).status).toHaveBeenCalledWith(403);
            expect(
                (await call({ body: { ...body, account: tester } })).status
            ).toHaveBeenCalledWith(400);
        }
        expect(mockVerify).not.toHaveBeenCalled();
        expect(PrivyClient).not.toHaveBeenCalled();
    });

    test("activation and rechecks both honor the preview controls", async () => {
        for (const body of [available, verify]) {
            const env = process.env;
            for (const flags of [
                { VERCEL_ENV: "production" },
                { VERCEL_GIT_COMMIT_REF: "dev" },
                { VERCEL_GIT_PULL_REQUEST_ID: "1" },
                { GAME_TEMPO_MAINNET: "off" },
            ]) {
                process.env = { ...env, ...flags };
                expect((await call({ body })).status).toHaveBeenCalledWith(404);
            }
            process.env = { ...env, PRIVY_GAME_PREVIEW_LOGIN: "off" };
            expect((await call({ body })).status).toHaveBeenCalledWith(403);
            process.env = env;
        }
        expect(mockVerify).not.toHaveBeenCalled();
    });

    test("provisioning requires a verified primary wallet and consistent prior links", async () => {
        for (const linked_accounts of [
            [parent],
            [binding],
            [{ ...proof, verified_at: 0 }],
            [proof, { ...embedded, delegated: true }],
        ]) {
            mockGetUser.mockResolvedValueOnce({ id, linked_accounts });
            expect((await call({ body: verify })).status).toHaveBeenCalledWith(
                403
            );
        }
        for (const links of [
            [{ ...binding, custom_user_id: "another" }],
            [binding, binding],
            [{ ...binding, verified_at: 0 }],
        ]) {
            mockGetUser.mockResolvedValueOnce({
                id,
                linked_accounts: [proof, ...links],
            });
            expect((await call({ body: verify })).status).toHaveBeenCalledWith(
                409
            );
        }
        for (const linked_accounts of [[proof], [proof, binding]]) {
            mockGetUser.mockResolvedValueOnce({ id, linked_accounts });
            expect((await call({ body: verify })).json).toHaveBeenCalledWith({
                ...approved,
                subject: id,
                needs: "create",
            });
        }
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
    const binding = {
        type: "custom_auth",
        custom_user_id: sub,
        verified_at: 1,
    };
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
        expect(failed.status).toHaveBeenCalledWith(403);
        expect(failed.json).not.toHaveBeenCalled();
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
