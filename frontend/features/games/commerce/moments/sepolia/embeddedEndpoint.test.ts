/** @jest-environment node */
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
jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));
jest.mock("@utils/firebaseAdmin", () => ({
    db: {
        collection: () => ({
            doc: (key: string) => ({
                get: async () => ({
                    exists: true,
                    data: () => ({ type: "web3", walletId: key }),
                }),
            }),
        }),
    },
}));
jest.mock("./provider", () => ({
    PrivyClient: jest.fn().mockImplementation(() => ({
        utils: () => ({ auth: () => ({ verifyAccessToken: mockVerify }) }),
        users: () => ({ _get: mockGetUser }),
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
    jest.clearAllMocks();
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
