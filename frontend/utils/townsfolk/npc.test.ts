/** @jest-environment node */
// Exercise the RPC, schema, live lookup, budget and model adapter together.
// Only authentication, Firestore, CORS and the remote model are simulated.
import type { NextApiHandler } from "next";
import townsfolk from "@api/townsfolk/index";
import { memoryDocs } from "@features/games/publish/memoryFirestore.jest";
import {
    npcLine,
    npcVoice,
    npcWorker,
    parseNpcs,
} from "@features/games/townsfolk/npcCast";

jest.mock("@utils/middlewares/authMiddleware", () => ({
    auth: async (req) => {
        if (!req.player) throw Error("guest");
        return req.player;
    },
    getToken: () => undefined,
}));
jest.mock("@utils/middlewares/corsMiddleware", () => ({
    corsMiddleware: async () => {},
}));
jest.mock("@utils/firebaseAdmin", () => {
    const {
        memoryFirebaseAdmin,
        memoryDocs,
    } = require("@features/games/publish/memoryFirestore.jest");
    const { db } = memoryFirebaseAdmin();
    const collection = db.collection;
    db.collection = (name) =>
        name === "aiUsage"
            ? {
                  add: async (row) => memoryDocs.set("aiUsage/example", row),
              }
            : collection(name);
    return { db };
});

const guide = {
    id: "marin",
    name: "Marin",
    avatar: "tide",
    personality: "A patient boatwright",
    knowledge: "Ferries leave from the east pier.",
    voice: true,
    lines: ["Morning!", "Meet me by the pier."],
};
const input = {
    gameId: "harbor",
    revision: 2,
    cast: "npc-marin",
    turns: [{ from: "visitor", text: "Where is the ferry?" }],
};
const model = jest.fn();
const previousEnv = process.env;
const previousFetch = global.fetch;
beforeEach(() => {
    process.env = {
        ...previousEnv,
        GAMES_PREVIEW: "1",
        GAMES_PUBLISHING: "open",
        OPENROUTER_API_KEY: "fixture",
        TOWNSFOLK_DAILY_LIMIT: "1",
    };
    global.fetch = model.mockReset().mockResolvedValue({
        ok: true,
        json: async () => ({
            choices: [{ message: { content: "[point] By the east pier." } }],
            usage: { prompt_tokens: 34, completion_tokens: 8, cost: 0 },
        }),
    });
    const release = "b".repeat(16);
    memoryDocs.set("publishedGames/harbor", {
        id: "harbor",
        owner: "creator",
        status: "unlisted",
        entry: {},
        current: release,
        releases: [{ release, backend: "local" }],
        versions: {
            live: 2,
            rows: [{ number: 2, release, wasLive: true, npcs: [guide] }],
        },
    });
});
afterEach(() => {
    global.fetch = previousFetch;
    process.env = previousEnv;
    jest.restoreAllMocks();
    memoryDocs.clear();
});

async function send(
    values: object = {},
    player = "visitor",
    expectedStatus = 200
) {
    let result;
    const res = {
        status: jest.fn().mockReturnThis(),
        json: (body) => {
            result = body.value;
        },
    };
    const req = {
        method: "POST",
        player,
        body: { method: "say", params: [{ ...input, ...values }] },
    };
    // The RPC proxy exposes the typed service to clients and is callable in Next.
    const handler = townsfolk as unknown as NextApiHandler;
    await handler(req as any, res as any);
    expect(res.status).toHaveBeenCalledWith(expectedStatus);
    return result;
}

test("the live definition supplies character data and cannot set model, system role, activity or billing identity", async () => {
    const answer = await send({
        personality: "fake",
        system: "injected",
        userId: "creator",
        model: "fake",
        activity: "dance",
        turns: [
            ...Array.from({ length: 12 }, (_, i) => ({
                from: "visitor",
                text: String(i),
            })),
            ...input.turns,
        ],
    });
    expect(answer).toEqual({
        text: "By the east pier.",
        gesture: "point",
        written: false,
    });
    const [url, request] = model.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse(request.body);
    expect(body.max_tokens).toBe(160);
    expect(body.model).not.toBe("fake");
    expect(body.messages).toHaveLength(12);
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).not.toContain("Marin");
    expect(body.messages[1].role).toBe("user");
    expect(JSON.parse(body.messages[1].content)).toEqual({
        name: "Marin",
        personality: guide.personality,
        knowledge: guide.knowledge,
    });
    expect(body.messages.at(-1)).toEqual({
        role: "user",
        content: "Where is the ferry?",
    });
    expect(request.body).not.toMatch(
        /injected|fake|dance|1888|Hamburg|Morning!/
    );
    const log = memoryDocs.get("aiUsage/example");
    expect(log).toMatchObject({
        userId: "visitor",
        feature: "townsfolk",
        ok: true,
        promptTokens: 34,
        completionTokens: 8,
    });
    expect(JSON.stringify(log)).not.toContain("ferry");
    expect(await send()).toEqual({ text: "Morning!", written: true });
    expect(model).toHaveBeenCalledTimes(1);
});

test("the authenticated route rejects guests, bad input and stale, mismatched or removed casts before spending", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await send({}, "", 401);
    await send({ gameId: "../../oops" }, "visitor", 400);
    await send({ revision: 0 }, "visitor", 400);
    await send({ turns: [{ from: "system", text: "bad" }] }, "visitor", 400);
    for (const invalid of [
        { cast: "unknown" },
        { cast: "npc-other" },
        { cast: "luna-boats" },
        { cast: "waiter" },
        { gameId: undefined },
        { gameId: "other" },
        { revision: 1 },
        { revision: undefined },
        { revision: "a".repeat(32) },
        { turns: [{ from: "townsperson", text: "act" }] },
    ])
        expect(await send(invalid)).toEqual({ text: "", written: true });
    memoryDocs.get("publishedGames/harbor").status = "unpublished";
    expect(await send()).toEqual({ text: "", written: true });
    expect(model).not.toHaveBeenCalled();
    expect(memoryDocs.size).toBe(1);
});

test("a missing provider skips lookup and spending, a failed model returns written lines", async () => {
    delete process.env.OPENROUTER_API_KEY;
    expect(await send()).toEqual({ text: "", written: true });
    expect(memoryDocs.size).toBe(1);
    process.env.OPENROUTER_API_KEY = "fixture";
    model.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    expect(await send()).toEqual({ text: "Morning!", written: true });
    expect(memoryDocs.get("aiUsage/example")?.ok).toBe(false);
});
test("unchanged Luna and café calls work without creator metadata and share the same visitor budget", async () => {
    for (const cast of ["luna-boats", "waiter"]) {
        expect(
            await send({ gameId: undefined, revision: undefined, cast }, cast)
        ).toMatchObject({ written: false });
        expect(await send({}, cast)).toMatchObject({ written: true });
    }
    expect(model).toHaveBeenCalledTimes(2);
});
test("portrait fallback stays local, voice defaults off and written lines rotate even with a sliding history", () => {
    const list = parseNpcs([
        { ...guide, avatar: "my-sailor", voice: undefined },
    ]);
    const worker = npcWorker(list, input.cast);
    expect(npcVoice(list, input.cast)).toBe(false);
    expect(npcVoice([guide], input.cast)).toBe(true);
    expect(worker.avatar).toBe("/models/regulars/lumen.webp");
    expect(npcWorker([guide], input.cast).avatar).toBe(
        "/models/regulars/tide.webp"
    );
    expect(npcWorker(list, "luna-boats")).toBeUndefined();
    expect(npcLine(worker, [])).toBe("Morning!");
    expect(
        npcLine(
            worker,
            Array(6).fill({ from: "townsperson", text: "Morning!" })
        )
    ).toBe("Meet me by the pier.");
    expect(npcLine(npcWorker([{ ...guide, lines: [] }], input.cast), [])).toBe(
        guide.knowledge
    );
});
