/** @jest-environment node */
import handler from "../../../../pages/api/commerce/social";
import { auth } from "@utils/middlewares/authMiddleware";
import {
    publishingEnabled,
    publishedGameLive,
    registeredGameFrame,
    servedRelease,
} from "@features/games/publish/publishedGames";
import { killSwitchForRelease } from "@features/games/health/gameDisabled";
import { verifyRoomProof } from "./roomProof";
import { PARK_ID } from "./catalog";

jest.mock("./roomProof", () => ({ verifyRoomProof: jest.fn() }));
jest.mock("./tempoPeer", () => ({ verifyTestTip: jest.fn() }));
jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));
jest.mock("@features/games/health/gameDisabled", () => ({
    gameKillSwitch: jest.fn(),
    killSwitchForRelease: jest.fn(),
}));
jest.mock("@features/games/publish/publishedGames", () => ({
    readPublishedGame: (r: unknown) => r,
    publishingEnabled: jest.fn(),
    publishedGameLive: jest.fn(),
    registeredGameFrame: jest.fn(),
    servedRelease: jest.fn(),
}));

const mockTransaction = jest.fn();
jest.mock("@utils/firebaseAdmin", () => ({
    db: {
        collection: (name: string) => ({
            doc: (id: string) => name + "/" + id,
        }),
        runTransaction: (fn: unknown) => mockTransaction(fn),
    },
}));
const preview = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
const enabled = {
    GAME_SOCIAL_COMMERCE: "sandbox",
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "dev-commerce",
    VERCEL_GIT_REPO_OWNER: "oncyberio",
    VERCEL_GIT_REPO_SLUG: "oncyber",
};
const settings = [
    ...Object.keys(enabled),
    "VERCEL_GIT_PULL_REQUEST_ID",
    "PRIVY_GAME_WALLET",
    "GAME_TEMPO_TIPS",
    "NODE_ENV",
    "FIRESTORE_EMULATOR_HOST",
];
const saved = Object.fromEntries(
    settings.map((key) => [key, process.env[key]])
);
const db = new Map<string, any>();
const game = "test-game",
    release = "a".repeat(16),
    branchRelease = "b".repeat(16);
const user = "0x" + "A".repeat(40),
    creator = "publisher";
const base = { game, release, branch: false, stage: "state" };
const headers = {
    origin: preview,
    host: new URL(preview).host,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "x-oc-social": "1",
};
function setupEnv() {
    for (const key of settings) if (key !== "NODE_ENV") delete process.env[key];
    Object.assign(process.env, enabled);
}
beforeEach(() => {
    jest.resetAllMocks();
    db.clear();
    setupEnv();
    (auth as jest.Mock).mockResolvedValue(user);
    (publishingEnabled as jest.Mock).mockReturnValue(true);
    (publishedGameLive as jest.Mock).mockReturnValue(true);
    (servedRelease as jest.Mock).mockReturnValue(true);
    (registeredGameFrame as jest.Mock).mockReturnValue({
        release,
        products: { tea: { name: "Iced tea", cents: 4 } },
    });
    (killSwitchForRelease as jest.Mock).mockReturnValue({ paused: false });
    for (const id of [game, PARK_ID])
        db.set("publishedGames/" + id, {
            id,
            owner: creator,
            current: release,
        });
    mockTransaction.mockImplementation(async (fn) => {
        const tx = new Map<string, unknown>();
        const out = await fn({
            get: async (ref: string) => {
                if (tx.size) throw Error("read after write");
                return { data: () => db.get(ref) };
            },
            set: (ref: string, value: unknown) =>
                tx.set(ref, JSON.parse(JSON.stringify(value))),
        });
        for (const [k, v] of tx) db.set(k, v);
        return out;
    });
});
afterEach(() => {
    for (const key of settings) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
    }
});

async function request(
    body: Record<string, unknown> = base,
    options: Record<string, unknown> = {}
) {
    const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        end: jest.fn(),
        setHeader: jest.fn(),
    };
    await handler(
        {
            method: "POST",
            headers,
            query: {},
            cookies: { session: "test-only" },
            body,
            ...options,
        } as any,
        res as any
    );
    expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    return {
        status: res.status.mock.calls[0][0],
        out: res.json.mock.calls[0]?.[0],
    };
}
async function act(input: Record<string, unknown>) {
    const quote = await request({ ...base, stage: "quote", input });
    expect(quote.status).toBe(200);
    const confirm = await request({
        ...base,
        stage: "confirm",
        ticket: quote.out.ticket,
    });
    expect(confirm.status).toBe(200);
    return confirm.out.state;
}

test("the preview is gated by deployment, host, request metadata and publishing before authentication", async () => {
    for (const changes of [
        { GAME_SOCIAL_COMMERCE: "production" },
        { VERCEL_ENV: "production" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { VERCEL_GIT_REPO_SLUG: "other" },
        { VERCEL_GIT_PULL_REQUEST_ID: "1" },
    ]) {
        setupEnv();
        Object.assign(process.env, changes);
        expect((await request()).status).toBe(404);
    }
    setupEnv();
    for (const options of [
        { method: "GET" },
        { query: { access_token: "injected" } },
        { headers: { ...headers, origin: "null" } },
        { headers: { ...headers, origin: "http://localhost:99999" } },
        { headers: { ...headers, origin: undefined } },
        { headers: { ...headers, host: "spoofed.example" } },
        { headers: { ...headers, "sec-fetch-site": "cross-site" } },
        { headers: { ...headers, authorization: "Bearer injected" } },
        { headers: { ...headers, "content-type": "text/plain" } },
        { headers: { ...headers, "x-oc-social": undefined } },
    ])
        expect((await request(base, options)).status).toBe(404);
    (publishingEnabled as jest.Mock).mockReturnValue(false);
    expect((await request()).status).toBe(404);
    expect(auth).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
});

test("local use needs a loopback origin, development mode and emulator", async () => {
    const local = {
        headers: {
            ...headers,
            origin: "http://localhost:13000",
            host: "localhost:13000",
        },
    };
    delete process.env.VERCEL_ENV;
    Object.assign(process.env, { NODE_ENV: "development" });
    expect((await request(base, local)).status).toBe(404);
    process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:9099";
    expect((await request(base, local)).status).toBe(200);
    expect((await request()).status).toBe(404);
    Object.assign(process.env, { NODE_ENV: "production" });
    expect((await request(base, local)).status).toBe(404);
});

test("neither user-supplied identity nor an invalid cookie authorizes the ledger", async () => {
    expect(await request({ ...base, account: user })).toEqual({
        status: 400,
        out: { error: "invalid" },
    });
    expect(
        (await request({ ...base, stage: "confirm", ticket: "bad" })).status
    ).toBe(400);
    expect(auth).not.toHaveBeenCalled();
    for (const invalid of [null, "", "x/y", "x".repeat(129)]) {
        (auth as jest.Mock).mockResolvedValueOnce(invalid);
        expect((await request()).status).toBe(401);
    }
    const arg = (auth as jest.Mock).mock.calls[0][0];
    expect(arg.cookies).toEqual({ session: "test-only" });
    expect(arg.body).toBeUndefined();
    expect(mockTransaction).not.toHaveBeenCalled();
});

test("unlisted releases, paused builds, forged branch flags and disabled policy cannot mutate a ledger", async () => {
    for (const flag of [publishedGameLive, servedRelease]) {
        (flag as jest.Mock).mockReturnValueOnce(false);
        expect((await request()).status).toBe(409);
    }
    (killSwitchForRelease as jest.Mock).mockReturnValueOnce({ paused: true });
    expect((await request()).status).toBe(409);
    expect((await request({ ...base, release: branchRelease })).status).toBe(
        409
    );
    expect(
        (await request({ ...base, branch: true, release: branchRelease }))
            .status
    ).toBe(409);
    expect(
        (await request({ ...base, game: PARK_ID, branch: true })).status
    ).toBe(409);
    db.set("gameSandboxPolicies/" + game, { disabled: true });
    expect(await request()).toEqual({
        status: 409,
        out: { error: "unavailable" },
    });
    expect(
        [...db.keys()].some((key) => key.startsWith("gameSandboxLedger/"))
    ).toBe(false);
});

test("the promoted park uses its live room and requires the commerce declaration", async () => {
    const input = { action: "buy", product: "lemonade", cents: 2 };
    expect((await request({ ...base, stage: "quote", input })).status).toBe(
        409
    );
    const park = { ...base, game: PARK_ID };
    const order = { ...park, stage: "quote", input };
    expect((await request(order)).status).toBe(409);
    (registeredGameFrame as jest.Mock).mockReturnValue({
        release,
        hostFeatures: ["commerce", "moments"],
    });
    expect((await request({ ...order, branch: true })).status).toBe(409);
    expect((await request({ ...order, release: branchRelease })).status).toBe(
        409
    );
    expect((await request(order)).status).toBe(200);
    const proof = "opaque".repeat(8);
    expect((await request({ ...park, stage: "peer", proof })).status).toBe(409);
    expect(verifyRoomProof).toHaveBeenCalledWith(
        proof,
        user.toLowerCase(),
        PARK_ID,
        "pair",
        expect.any(Number)
    );
});

test("only owner-matched server policies affect revenue and reward routing", async () => {
    const policy = {
        owner: creator,
        targets: true,
        splits: [{ account: "collaborator", bps: 5000 }],
    };
    db.set("gameSandboxPolicies/" + game, { ...policy, owner: "other" });
    expect((await request()).out.challenge).toBe(false);
    await act({ action: "fund" });
    const buy = { action: "buy", product: "tea", cents: 4 };
    await act(buy);
    db.set("gameSandboxPolicies/" + game, policy);
    const state = await act(buy);
    expect(state).toMatchObject({ balance: 92, inventory: { tea: 2 } });
    (auth as jest.Mock).mockResolvedValueOnce(user.toLowerCase());
    expect((await request()).out.state).toMatchObject({
        balance: state.balance,
        inventory: state.inventory,
        history: state.history,
    });
    (auth as jest.Mock).mockResolvedValueOnce(creator);
    expect((await request()).out).toMatchObject({
        state: { balance: 6 },
        challenge: true,
        canSponsor: true,
    });
    (auth as jest.Mock).mockResolvedValueOnce("collaborator");
    expect((await request()).out.state.balance).toBe(2);
});

test("the Tempo pilot requires both flags, and operational failures expose no private details", async () => {
    expect((await request()).out.tempo).toBe(false);
    process.env.PRIVY_GAME_WALLET = "moderato";
    expect((await request()).out.tempo).toBe(false);
    process.env.GAME_TEMPO_TIPS = "moderato";
    expect((await request()).out.tempo).toBe(true);
    mockTransaction.mockRejectedValueOnce(Error("private database message"));
    expect(await request()).toEqual({
        status: 403,
        out: { error: "unavailable" },
    });
});
