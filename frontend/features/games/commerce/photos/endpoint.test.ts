/** @jest-environment node */
import { readFileSync } from "fs";
import handler, { config } from "../../../../pages/api/commerce/photos";
import { auth } from "@utils/middlewares/authMiddleware";
import origins from "../mainnet/origins.json";
import { photoSettings } from "./settings";
import { Refusal } from "./service";

const mockService = {
    stand: jest.fn(),
    create: jest.fn(),
    follow: jest.fn(),
    tend: jest.fn(),
};
const mockOpen = jest.fn();
const mockIdentify = jest.fn();
jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));
jest.mock("@utils/firebaseAdmin", () => ({
    db: { collection: () => ({ doc: jest.fn() }) },
}));
jest.mock("../moments/sepolia/person", () => ({
    identify: (account: string) => mockIdentify(account),
}));
jest.mock("./service", () => {
    const { Refusal } = jest.requireActual("./service");
    return {
        Refusal,
        photoService: (context: unknown) => {
            mockOpen(context);
            return mockService;
        },
    };
});

const account = "GoogleAccount";
const order = "0x" + "ab".repeat(32);
const headers = {
    origin: origins.preview,
    host: new URL(origins.preview).host,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "x-oc-photo": "1",
};
const create = { action: "create", png: "A".repeat(100), score: 230, cans: 19 };
const original = process.env;
const settings = {
    VERCEL: "1",
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "dev-commerce",
    VERCEL_GIT_REPO_OWNER: "oncyberio",
    VERCEL_GIT_REPO_SLUG: "oncyber",
    PRIVY_GAME_SIGNING_ORIGIN: origins.preview,
    PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
    PRIVY_TEMPO_APP_SECRET: "app",
    PRIVY_GAME_SESSION_KEY: "s".repeat(40),
    PINATA_JWT_KEY: "pin",
};

async function call(override = {}) {
    const res = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        end: jest.fn(),
    };
    await handler(
        {
            method: "POST",
            headers,
            cookies: { some: "cookie" },
            query: {},
            body: create,
            ...override,
        } as any,
        res as any
    );
    expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    return {
        status: res.status.mock.calls[0]?.[0] ?? 200,
        body: res.json.mock.calls[0]?.[0],
    };
}

beforeEach(() => {
    process.env = { ...original, ...settings };
    jest.clearAllMocks();
    (auth as jest.Mock).mockResolvedValue(account);
    mockIdentify.mockResolvedValue({ person: { parent: "0xparent" } });
});
afterAll(() => {
    process.env = original;
});

test("anyone in the park may ask whether photos are sold", async () => {
    mockService.stand.mockResolvedValue({ ready: true });
    const { origin, "content-type": _, "x-oc-photo": __, ...get } = headers;
    expect(
        await call({ method: "GET", headers: get, body: undefined })
    ).toEqual({ status: 200, body: { ready: true } });
    expect(auth).not.toHaveBeenCalled();
});

test("a signed-in visitor orders and follows a photo", async () => {
    mockService.create.mockResolvedValue({ order, state: "open" });
    expect(await call()).toEqual({
        status: 200,
        body: { order, state: "open" },
    });
    const [who, png, round, own] = mockService.create.mock.calls[0];
    expect([who, png, round]).toEqual([
        account,
        create.png,
        { score: 230, cans: 19 },
    ]);
    expect(await own).toBe("0xparent");
    // The cookie decides who it is. A token in the body has no say.
    expect((auth as jest.Mock).mock.calls[0][0]).toEqual({
        headers,
        query: {},
        cookies: { some: "cookie" },
        method: "POST",
    });

    mockService.follow.mockResolvedValue({ order, state: "paid" });
    const sending = {
        transaction: "0x" + "CD".repeat(32),
        expires: Math.floor(Date.now() / 1000) + 30,
    };
    expect(
        await call({ body: { action: "follow", order, sending } })
    ).toMatchObject({ status: 200, body: { state: "paid" } });
    expect(mockService.follow).toHaveBeenCalledWith(account, order, {
        ...sending,
        transaction: sending.transaction.toLowerCase(),
    });
    await call({ body: { action: "follow", order } });
    expect(mockService.follow).toHaveBeenLastCalledWith(
        account,
        order,
        undefined
    );
});

test("work that others left can be asked for without an account", async () => {
    (auth as jest.Mock).mockRejectedValue("no");
    expect((await call({ body: { action: "tend" } })).status).toBe(204);
    expect(mockService.tend).toHaveBeenCalled();
    for (const body of [create, { action: "follow", order }])
        expect((await call({ body })).status).toBe(403);
    expect(mockService.create).not.toHaveBeenCalled();
    expect(mockService.follow).not.toHaveBeenCalled();
});

test.each([
    ["closed", 409],
    ["limit", 429],
    ["print", 422],
    ["order", 404],
] as const)("%s is told apart from a failure", async (reason, status) => {
    mockService.create.mockRejectedValue(new Refusal(reason));
    expect(await call()).toEqual({ status, body: { reason } });
    mockService.create.mockRejectedValue(Error("https://secret.example/key"));
    expect(await call()).toEqual({ status: 503, body: undefined });
});

test("only this site's own pages are answered", async () => {
    for (const change of [
        { origin: "https://evil.example" },
        { host: "evil.example" },
        { "sec-fetch-site": "cross-site" },
        { "content-type": "text/plain" },
        { "x-oc-photo": undefined },
        { authorization: "Bearer token" },
    ])
        expect(
            (await call({ headers: { ...headers, ...change } })).status
        ).toBe(404);
    expect((await call({ query: { userId: "x" } })).status).toBe(404);
    expect((await call({ method: "PUT" })).status).toBe(404);
    for (const body of [
        { ...create, extra: 1 },
        { ...create, score: -1 },
        { ...create, png: "" },
        { action: "follow", order: "0x12" },
        {
            action: "follow",
            order,
            sending: { transaction: order, expires: 1 },
        },
        { action: "stand" },
        undefined,
    ])
        expect((await call({ body })).status).toBe(400);
    expect(mockService.create).not.toHaveBeenCalled();
});

test("photos are sold only where payments are signed", () => {
    expect(photoSettings(settings as any)).toMatchObject({
        origin: origins.preview,
        secret: settings.PRIVY_GAME_SESSION_KEY,
        pin: "pin",
    });
    for (const change of [
        { LUNA_PHOTOS: "off" },
        { GAMES_PREVIEW: "0" },
        { PINATA_JWT_KEY: "" },
        { PRIVY_GAME_SESSION_KEY: "short" },
        { PRIVY_TEMPO_APP_SECRET: "" },
        { PRIVY_GAME_SIGNING_ORIGIN: origins.dev },
        { VERCEL_GIT_COMMIT_REF: "main" },
        { VERCEL_GIT_PULL_REQUEST_ID: "7" },
    ])
        expect(
            photoSettings({ ...settings, ...change } as any)
        ).toBeUndefined();
});

test("the route takes a print and has time to see it paid", () => {
    expect(config).toEqual({
        api: { bodyParser: { sizeLimit: "4mb" } },
        maxDuration: 60,
    });
    // Next reads this from the source, so it has to be written out there.
    expect(readFileSync("pages/api/commerce/photos.ts", "utf8")).toContain(
        "maxDuration: 60"
    );
});
