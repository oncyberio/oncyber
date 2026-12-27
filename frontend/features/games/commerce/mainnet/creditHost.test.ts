/** @jest-environment node */
import { createHash, randomUUID } from "crypto";
import { parse } from "cookie";
import { gameLoginCookie } from "@utils/auth/gameLogin";
import { getServerSideProps } from "../../../../pages/checkout/credits";
import route from "../../../../pages/api/commerce/credits";
import { memoryDocs } from "@features/games/publish/memoryFirestore.jest";
import { tempoAppId } from "./serverConfig";
import { creditHost } from "./creditHost";
import { RECIPIENT } from "./terms";
import origins from "./origins.json";
import { verifyCredit } from "@utils/worldBuilder/tempo";
import { balances } from "@utils/worldBuilder/creditLedger";
jest.mock("@components/context/UserContext", () => ({}));
jest.mock("../CommerceSignIn", () => ({}));
jest.mock("../ConfirmAccount", () => ({}));
jest.mock("./CreditSheet", () => ({}));
jest.mock("./CheckoutBrand", () => ({}));
jest.mock("@utils/serverside/BasicServerSideProps", () => ({
    BasicServerSideProps: () => async () => ({
        props: { authenticated: true },
    }),
}));
jest.mock("@utils/middlewares/authMiddleware", () => ({
    auth: async () => "player",
}));
jest.mock("@utils/worldBuilder/tempo", () => ({
    paymentBlock: async () => 100,
    verifyCredit: jest.fn(),
}));
jest.mock("@utils/firebaseAdmin", () =>
    require("@features/games/publish/memoryFirestore.jest").memoryFirebaseAdmin()
);

jest.mock("@utils/worldBuilder/creditWallet", () => ({
    verifyCreditWallet: async (_owner, payer) => {
        if (payer !== "0x" + "12".repeat(20)) throw Error("wrong owner");
    },
}));
jest.mock("@features/world-builder/credits", () => {
    const { createHash } = require("crypto");
    return {
        ...jest.requireActual("@features/world-builder/credits"),
        depositDigest: createHash("sha256")
            .update("0x" + "34".repeat(20))
            .digest("hex"),
    };
});
const original = process.env,
    origin = origins.dev,
    host = new URL(origin).host;
const headers = {
    host,
    origin,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "x-oc-credits": "1",
};
const visit = randomUUID(),
    expectedAccount = "player";
const digest = (value: string) =>
    createHash("sha256").update(value).digest("hex");
const ticket = "worldBuilderCreditVisits/" + digest(expectedAccount);
const payload = { visit, expectedAccount, action: "access" };
const purchase = {
    ...payload,
    action: "order",
    payer: "0x" + "12".repeat(20),
    cents: 1000,
};
const proof = () => ({
    ...parse(
        gameLoginCookie(headers, "player", "session", {
            type: "web2",
            owner: "player",
        })
    ),
    _CCA: "player",
    player: "session",
});
function page(site = host) {
    return getServerSideProps({
        req: { method: "GET", headers: { host: site } },
        query: {},
        res: { setHeader: jest.fn() },
    } as any);
}
async function call(body: object, custom: object = {}) {
    const response = {
        code: 200,
        value: undefined as any,
        setHeader: jest.fn(),
        status(code: number) {
            this.code = code;
            return this;
        },
        json(value: unknown) {
            this.value = value;
        },
        end() {},
    };
    await route(
        {
            body,
            headers,
            method: "POST",
            cookies: "cookies" in custom ? custom.cookies : proof(),
            query: {},
            ...custom,
        } as any,
        response as any
    );
    return response;
}
beforeEach(() => {
    process.env = {
        ...original,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_TARGET_ENV: "preview",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        VERCEL_GIT_COMMIT_REF: "dev",
        VERCEL_BRANCH_URL: host,
        PRIVY_GAME_SIGNING_ORIGIN: origin,
        PRIVY_GAME_SESSION_KEY: "x".repeat(40),
        PRIVY_TEMPO_APP_ID: tempoAppId,
        PRIVY_TEMPO_APP_SECRET: "fixture",
        PRIVY_GAME_JWT_PRIVATE_KEY: "fixture",
        STUDIO_CREDIT_CHECKOUT: "1",
        GRAY_DEPOSIT_ADDRESS: "0x" + "34".repeat(20),
    };
    memoryDocs.clear();
    memoryDocs.set(ticket, {
        token: digest(visit),
        rail: "base-usdc",
        recoveryOnly: false,
        expiresAt: Date.now() + 60000,
    });
    jest.clearAllMocks();
});
afterEach(() => {
    process.env = original;
});

test("the page and its API stay off production, all other branches and deployment aliases", async () => {
    expect(creditHost(process.env)).toBe(origin);
    expect(await page()).toEqual({ props: { authenticated: true } });
    expect(await page("www.oncyber.com")).toEqual({ notFound: true });
    const cookies = proof();
    for (const [key, value] of Object.entries({
        VERCEL_ENV: "production",
        VERCEL_TARGET_ENV: "production",
        NEXT_PUBLIC_VERCEL_ENV: "production",
        VERCEL_GIT_REPO_OWNER: "fork",
        VERCEL_GIT_REPO_SLUG: "another",
        VERCEL_GIT_COMMIT_REF: "main",
        VERCEL_BRANCH_URL: "www.oncyber.com",
        STUDIO_CREDIT_CHECKOUT: "0",
        PRIVY_GAME_SIGNING_ORIGIN: origins.production,
        PRIVY_GAME_SESSION_KEY: "",
    })) {
        const before = process.env;
        process.env = { ...before, [key]: value };
        expect(creditHost(process.env)).toBeUndefined();
        expect(await page()).toEqual({ notFound: true });
        expect((await call(payload, { cookies })).code).toBe(404);
        process.env = before;
    }
});
test("requires the matching account, trusted login, same-origin request and current invitation", async () => {
    expect((await call(payload, { cookies: {} })).code).toBe(401);
    expect((await call({ ...payload, expectedAccount: "other" })).code).toBe(
        401
    );
    expect(
        (
            await call(payload, {
                headers: { ...headers, origin: origins.production },
            })
        ).code
    ).toBe(404);
    expect(
        (
            await call(payload, {
                headers: { ...headers, "sec-fetch-site": "cross-site" },
            })
        ).code
    ).toBe(404);
    expect((await call({ ...purchase, recipient: RECIPIENT })).code).toBe(400);
    expect((await call({ ...purchase, visit: randomUUID() })).code).toBe(409);
    memoryDocs.set(ticket, { token: digest(visit), expiresAt: Date.now() - 1 });
    expect((await call(payload)).code).toBe(409);
    expect((await call(purchase)).code).toBe(409);
    expect(memoryDocs.size).toBe(1);
});
test("a mismatched deposit configuration or unverified payer cannot open an order", async () => {
    expect(
        (await call({ ...purchase, payer: "0x" + "78".repeat(20) })).code
    ).toBe(409);
    process.env.GRAY_DEPOSIT_ADDRESS = "0x" + "ab".repeat(20);
    expect((await call(purchase)).code).toBe(404);
    expect(memoryDocs.size).toBe(1);
});
test("an interrupted Base USDC checkout can settle once after the visit expires", async () => {
    expect((await call(payload)).value.credits.balanceMicros).toBe(0);
    const order = (await call(purchase)).value;
    expect(order).toMatchObject({
        creditMicros: 10000000,
        feeMicros: 0,
        rail: "base-usdc",
        origin,
        recipient: "0x" + "34".repeat(20),
    });
    expect((await call(purchase)).code).toBe(409);
    memoryDocs.delete(ticket);
    const hash = "0x" + "af".repeat(32);
    const claim = { ...payload, action: "confirm", id: order.id, hash };
    jest.mocked(verifyCredit)
        .mockResolvedValueOnce({ status: "pending" })
        .mockResolvedValueOnce({ status: "paid", hash, block: 110 });
    expect((await call(claim)).value.balanceMicros).toBe(0);
    for (let i = 0; i < 2; i++)
        expect((await call(claim)).value.balanceMicros).toBe(10000000);
    expect((await balances(expectedAccount).get()).data().balanceMicros).toBe(
        10000000
    );
    expect(verifyCredit).toHaveBeenCalledTimes(2);
});

test("only an explicit matching Base visit may open a new order", async () => {
    const grant = { token: digest(visit), expiresAt: Date.now() + 60000 };
    memoryDocs.set(ticket, grant);
    expect((await call(purchase)).code).toBe(409);
    memoryDocs.set(ticket, { ...grant, rail: "base-usdc", recoveryOnly: true });
    expect((await call(payload)).code).toBe(200);
    expect((await call(purchase)).code).toBe(409);
});
