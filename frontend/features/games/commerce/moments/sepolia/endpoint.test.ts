/** @jest-environment node */
import handler from "../../../../../pages/api/commerce/moments";
import { auth } from "@utils/middlewares/authMiddleware";
import { trialConfig } from "./serverConfig";

const mockReady = jest.fn(async () => {});
const account = "0x" + "11".repeat(20);
jest.mock("./chain", () => ({ chain: () => ({ ready: mockReady }) }));
jest.mock("./serverConfig", () => ({ trialConfig: jest.fn() }));
jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));
jest.mock("@utils/firebaseAdmin", () => ({
    db: {
        collection: () => ({
            doc: (id: string) => ({
                get: async () => ({
                    exists: true,
                    data: () => ({ walletId: id, type: "web3" }),
                }),
            }),
        }),
    },
}));
const req = {
    method: "POST",
    query: {},
    cookies: {},
    headers: {
        origin: "https://trial.example",
        host: "trial.example",
        "sec-fetch-site": "same-origin",
        "x-oc-moment": "1",
        "content-type": "application/json",
    },
    body: { action: "available" },
};
async function check(overrides = {}) {
    const res = {
        status: jest.fn().mockReturnThis(),
        setHeader: jest.fn(),
        json: jest.fn(),
        end: jest.fn(),
    };
    await handler({ ...req, ...overrides } as any, res as any);
    expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    return res;
}
let deployment = 0;
beforeEach(() => {
    jest.clearAllMocks();
    (trialConfig as jest.Mock).mockReturnValue({
        origin: req.headers.origin,
        codeHash: String(++deployment),
        appId: "public",
        issuer: "0x" + "55".repeat(20),
        contract: "0x" + "88".repeat(20),
        appSecret: "mock",
    });
    (auth as jest.Mock).mockResolvedValue(account);
});
test("unsupported or cross-frame requests cannot use ambient cookies", async () => {
    for (const override of [
        { method: "GET" },
        { headers: { ...req.headers, host: "wrong.example" } },
        { query: { token: "untrusted" } },
        { headers: { ...req.headers, authorization: "Bearer blocked" } },
        { headers: { ...req.headers, "sec-fetch-site": "cross-site" } },
        { headers: { ...req.headers, "x-oc-moment": undefined } },
    ]) {
        expect((await check(override)).status).toHaveBeenCalledWith(404);
    }
    (trialConfig as jest.Mock).mockReturnValueOnce(undefined);
    expect((await check()).status).toHaveBeenCalledWith(404);
    expect(auth).not.toHaveBeenCalled();
});
test("signed-in accounts are eligible without an ID list", async () => {
    const second = "0x" + "22".repeat(20);
    (auth as jest.Mock).mockResolvedValueOnce(second);
    expect((await check()).json).toHaveBeenCalledWith(
        expect.objectContaining({ account: second, method: "wallet" })
    );
    expect(mockReady).toHaveBeenCalledTimes(1);
});
test("anonymous visitors cannot probe the issuer or supply a substitute auth token", async () => {
    (auth as jest.Mock).mockResolvedValueOnce("");
    const res = await check({
        body: { action: "verify", token: "not-an-oncyber-token" },
    });
    expect((auth as jest.Mock).mock.calls[0][0].body).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(mockReady).not.toHaveBeenCalled();
});
test("capability has only public fields, and disappears when the issuer is unavailable", async () => {
    const res = await check();
    expect(res.json).toHaveBeenCalledWith({
        appId: "public",
        issuer: "0x" + "55".repeat(20),
        account,
        method: "wallet",
        contract: "0x" + "88".repeat(20),
    });
    await check();
    expect(mockReady).toHaveBeenCalledTimes(1);
    (trialConfig as jest.Mock).mockReturnValueOnce({
        origin: req.headers.origin,
        codeHash: "changed",
    });
    mockReady.mockRejectedValueOnce(new Error("mock failure"));
    expect((await check()).status).toHaveBeenCalledWith(403);
});

test("game wallet requests fail closed without the dedicated preview flag", async () => {
    const saved = process.env.PRIVY_GAME_WALLET;
    try {
        delete process.env.PRIVY_GAME_WALLET;
        const res = await check({
            body: { action: "game-wallet", token: "x".repeat(18) },
        });
        expect(res.status).toHaveBeenCalledWith(404);
        expect(auth).not.toHaveBeenCalled();
    } finally {
        if (saved === undefined) delete process.env.PRIVY_GAME_WALLET;
        else process.env.PRIVY_GAME_WALLET = saved;
    }
});
