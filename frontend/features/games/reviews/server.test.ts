/** @jest-environment node */
import { signSession } from "@utils/auth/session";
import { getAccountDoc } from "@api/accounts/authenticate/utils/link";
import { HOME_GAME_IDS } from "@features/landing-carousel/console/catalog";
import reviews from "pages/api/games/reviews";
import { COMMENT_LIMIT, COMMENT_MAX, REVIEW_MAX } from "./types";

jest.mock("@api/accounts/authenticate/utils/link", () => ({
    getAccountDoc: jest.fn(),
}));
jest.mock("@utils/firebaseAdmin", () => ({
    get db() {
        return mockDb;
    },
    fire: { FieldPath: { documentId: () => "id" } },
}));

// Exercise the real request validation, session and transaction logic. This
// store only implements document reads and bounded descending page queries.
const records = new Map<string, any>();
type Ref = { path: string; id: string };
const snapshot = (ref: Ref) => ({
    ref,
    id: ref.id,
    exists: records.has(ref.path),
    data: () =>
        records.has(ref.path)
            ? JSON.parse(JSON.stringify(records.get(ref.path)))
            : undefined,
});
function collection(path: string) {
    const order: string[] = [];
    let after: any[] = [];
    let count = 0;
    const query = {
        doc: (id: string) => ({
            path: path + "/" + id,
            id,
            collection: (child: string) =>
                collection(path + "/" + id + "/" + child),
        }),
        orderBy(field: string, direction: string) {
            expect(direction).toBe("desc");
            order.push(field);
            return query;
        },
        startAfter(...values: unknown[]) {
            after = values;
            return query;
        },
        select: () => query,
        limit(n: number) {
            count = n;
            return query;
        },
        get() {
            expect(count).toBeGreaterThan(0);
            expect(count).toBeLessThanOrEqual(
                path.endsWith("/votes") ? 256 : 9
            );
            if (path.endsWith("/entries")) {
                // The emulator rejects a descending document-id-only scan.
                // One field and the id in the same direction need no custom index.
                expect(order).toEqual([
                    expect.stringMatching(/^(createdAt|helpful)$/),
                    "id",
                ]);
                if (after.length)
                    expect(after).toEqual([
                        expect.any(Number),
                        expect.any(String),
                    ]);
            }
            const rows = [...records.keys()]
                .filter(
                    (key) => key.substring(0, key.lastIndexOf("/")) === path
                )
                .map((key) => snapshot(query.doc(key.slice(path.length + 1))));
            const fields = (row: ReturnType<typeof snapshot>) =>
                order.map((key) => (key === "id" ? row.id : row.data()[key]));
            const compare = (a: any[], b: any[]) => {
                const i = a.findIndex((v, j) => v !== b[j]);
                return i < 0 ? 0 : a[i] > b[i] ? -1 : 1;
            };
            const docs = rows
                .sort((a, b) => compare(fields(a), fields(b)))
                .filter(
                    (row) => !after.length || compare(fields(row), after) > 0
                )
                .slice(0, count);
            return { docs };
        },
    };
    return query;
}
const mockDb = {
    collection,
    getAll: jest.fn(async (...refs: Ref[]) => refs.map(snapshot)),
    runTransaction: async (run: (tx: any) => Promise<unknown>) => {
        const writes: (() => void)[] = [];
        const read = (ref) => {
            if (writes.length) throw Error("Read after a write");
            return ref.path ? snapshot(ref) : ref.get();
        };
        const out = await run({
            get: read,
            getAll: (...refs: Ref[]) => refs.map(read),
            set: (ref: Ref, value: unknown) =>
                writes.push(() => records.set(ref.path, value)),
            delete: (ref: Ref) => writes.push(() => records.delete(ref.path)),
        });
        writes.forEach((commit) => commit());
        return out;
    },
};

const original = process.env;
const game = "hotfoot";
const host = "test.example";
const headers = {
    host,
    origin: "https://" + host,
    "content-type": "application/json",
};
const avatar = "https://images.example/player.png";
const save = (stars: number, body?: string) => ({
    action: "save",
    stars,
    body,
});
const remove = { action: "delete" };
const vote = (reviewId: string, value = true) => ({
    action: "helpful",
    reviewId,
    value,
});
const comment = (reviewId: string, body: string) => ({
    action: "comment",
    reviewId,
    body,
});
const empty = { count: 0, average: 0, distribution: [0, 0, 0, 0, 0] };

beforeEach(() => {
    process.env = {
        ...original,
        GAMES_PREVIEW: "1",
        NEXT_PUBLIC_GAMES_PREVIEW: "1",
        SECRET_JWT_KEY: "local-review-test",
        SESSION_JWT_KEY: "",
        SESSION_JWT_ROTATE_AT: "",
    };
    (getAccountDoc as jest.Mock).mockImplementation(async (login: string) => {
        if (login === "unknown") return null;
        const name = login === "linked" ? "Ada" : login;
        return {
            id: "internal-" + name,
            data: () => ({
                email: "private@example.test",
                walletId: "private-wallet",
                username: name === "blank" ? null : "@" + name,
                avatar: name === "blank" ? "javascript:bad" : avatar,
            }),
        };
    });
});
afterEach(() => {
    process.env = original;
    records.clear();
    jest.clearAllMocks();
    jest.restoreAllMocks();
});

async function call(
    user: string | null,
    body?: object,
    status = 200,
    query: object = { game },
    extra: object = {}
) {
    const response = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        end: jest.fn(),
    };
    await reviews(
        {
            method: body ? "POST" : "GET",
            headers,
            query,
            body,
            cookies: user
                ? { _CCA: "selected", selected: signSession(user) }
                : {},
            ...extra,
        } as any,
        response as any
    );
    expect(response.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    expect(response.status).toHaveBeenLastCalledWith(status);
    return response.json.mock.calls[0]?.[0];
}

test("one public read covers the curated shelf, without consulting the viewer", async () => {
    const { ratings } = await call("Ada", undefined, 200, {});
    expect(Object.keys(ratings)).toEqual(HOME_GAME_IDS);
    expect(ratings[game]).toEqual(empty);
    expect(mockDb.getAll).toHaveBeenCalledTimes(1);
    expect(getAccountDoc).not.toHaveBeenCalled();
    expect(await call(null)).toEqual({
        summary: empty,
        canWrite: false,
        own: null,
        reviews: [],
    });
    await call(null, undefined, 404, { game: "draft" });
    await call("Ada", save(3), 404, { game: "../other" });
    await call(null, undefined, 405, {}, { method: "PUT" });
    process.env.GAMES_PREVIEW = process.env.NEXT_PUBLIC_GAMES_PREVIEW = "0";
    await call(null, undefined, 404, {});
    await call("Ada", save(3), 404);
    expect(records.size).toBe(0);
});

test("only an authenticated account can write JSON from the site", async () => {
    await call(null, save(1), 401);
    await call("unknown", save(1), 401);
    await call(
        "Ada",
        save(1),
        403,
        { game },
        { headers: { ...headers, origin: "https://other.example" } }
    );
    await call(
        "Ada",
        save(1),
        415,
        { game },
        { headers: { ...headers, "content-type": "text/plain" } }
    );
    await call(
        "Ada",
        save(1),
        401,
        { game },
        { headers: { ...headers, authorization: "Bearer invalid" } }
    );
    await call("Ada", save(1), 400, {
        game,
        userId: "other",
        validate: "true",
    });
    expect(records.size).toBe(0);
});

test("one review per linked account, with correct counts through edits and removal", async () => {
    await call("Ada", save(5));
    const { own } = await call("linked");
    expect(own).toMatchObject({
        mine: true,
        author: { name: "Ada", avatar },
        body: "",
        stars: 5,
    });
    await call("blank", save(2, "Two"));
    await call("linked", save(4, "  Changed  "));
    const guest = await call(null);
    expect(guest.summary).toEqual({
        average: 3,
        count: 2,
        distribution: [0, 1, 0, 1, 0],
    });
    expect(guest.reviews).toHaveLength(2);
    expect(guest.reviews).toContainEqual(
        expect.objectContaining({
            id: own.id,
            createdAt: own.createdAt,
            stars: 4,
            mine: false,
            body: "Changed",
        })
    );
    expect(guest.reviews.find((r) => r.stars === 2).author).toEqual({
        name: "Player",
    });
    expect(JSON.stringify(guest)).not.toMatch(
        /private|internal-|javascript:|owner|wallet/i
    );
    const { ratings } = await call(null, undefined, 200, {});
    expect(ratings[game]).toEqual(guest.summary);
    expect(ratings.hoop3000).toEqual(empty);
    await call("Ada", remove);
    await call("Ada", remove);
    expect((await call("Ada")).own).toBeNull();
    expect((await call(null)).summary).toEqual({
        average: 2,
        count: 1,
        distribution: [0, 1, 0, 0, 0],
    });
    await call("blank", remove);
    expect((await call(null)).summary).toEqual(empty);
});

test("votes are unique and reversible, replies belong to their authors, and reposts start clean", async () => {
    await call("Ada", save(5));
    const id = (await call("Ada")).own.id;
    await call("linked", vote(id), 403);
    await call("Bea", vote(id), 404, { game: "hoop3000" });
    for (const value of [true, true, false, false, true]) {
        const { review } = await call("Bea", vote(id, value));
        expect(review).toMatchObject({
            voted: value,
            helpful: Number(value),
            mine: false,
        });
    }
    const { review } = await call("Bea", comment(id, "   Reply   "));
    expect(review.voted).toBe(true);
    const [reply] = review.comments;
    expect(reply).toMatchObject({
        author: { name: "Bea" },
        mine: true,
        body: "Reply",
    });
    await call("Bea", comment(id, "Reply"), 409);
    await call("Cal", vote(id));
    await call("Ada", save(4));
    const { own } = await call("Ada");
    expect(own).toMatchObject({
        helpful: 2,
        voted: false,
        comments: [{ mine: false }],
    });
    expect((await call("Bea")).reviews[0].voted).toBe(true);
    const removeComment = {
        action: "removeComment",
        reviewId: id,
        commentId: reply.id,
    };
    await call("Ada", removeComment, 403);
    expect((await call("Bea", removeComment)).review.comments).toEqual([]);
    await call("Bea", removeComment, 404);
    await call("Bea", comment(id, "Again"));
    await call("Ada", remove);
    expect([...records.keys()].some((path) => path.includes(id))).toBe(false);
    await call("Ada", save(3));
    const [fresh] = (await call("Bea")).reviews;
    expect(fresh.id).not.toBe(id);
    expect(fresh).toMatchObject({ helpful: 0, voted: false, comments: [] });
    await call("Bea", comment(id, "Stale"), 404);
});

test("invalid scores, bodies, identities and cursor injection never write", async () => {
    const id = "1700000000000-" + "a".repeat(20);
    for (const invalid of [
        save(0),
        save(2.5),
        save(6),
        save(3, "a".repeat(REVIEW_MAX + 1)),
        { ...save(4), author: "somebody" },
        { ...remove, reviewId: id },
        comment(id, "  \n"),
        comment(id, "\u200b"),
        comment(id, "a".repeat(COMMENT_MAX + 1)),
        { ...vote(id), value: "yes" },
        vote("../a/b"),
        { action: "unknown" },
    ])
        await call("Ada", invalid, 400);
    for (const query of [
        { sort: "bad" },
        { sort: "helpful", cursor: id },
        { cursor: "other/path" },
    ])
        await call(null, undefined, 400, { game, ...query });
    expect(records.size).toBe(0);
});

test.each(["recent", "helpful"])(
    "bounded %s pages keep my own review and survive a deleted cursor",
    async (sort) => {
        let now = Date.now();
        jest.spyOn(Date, "now").mockImplementation(() => now++);
        for (let i = 0; i < 10; i++) await call("User" + i, save(1));
        const first = (await call("User0")).own;
        await call("Ada", vote(first.id));
        const page = await call("User1", undefined, 200, { game, sort });
        expect(page.reviews).toHaveLength(8);
        expect(page.reviews[0].author.name).toBe(
            sort === "helpful" ? "User0" : "User9"
        );
        expect(page.own.author.name).toBe("User1");
        expect(page.reviews).not.toContainEqual(page.own);
        await call(page.reviews[7].author.name, remove);
        const next = await call("User1", undefined, 200, {
            game,
            sort,
            cursor: page.next,
        });
        expect(next.next).toBeUndefined();
        expect(next.reviews).toHaveLength(2);
        expect(next.reviews).toContainEqual(next.own);
        const ids = page.reviews.concat(next.reviews).map((row) => row.id);
        expect(new Set(ids).size).toBe(10);
    }
);

test("reviews posted in the same millisecond paginate by id without omissions", async () => {
    jest.spyOn(Date, "now").mockReturnValue(Date.now());
    for (let i = 0; i < 10; i++) await call("User" + i, save(4));
    const first = await call(null);
    const next = await call(null, undefined, 200, { game, cursor: first.next });
    const ids = first.reviews.concat(next.reviews).map((row) => row.id);
    expect(new Set(ids).size).toBe(10);
    expect(ids).toEqual([...ids].sort().reverse());
});

test("reply frequency is limited across games and capped per thread", async () => {
    let now = Date.now();
    jest.spyOn(Date, "now").mockImplementation(() => now);
    await call("Ada", save(4));
    const id = (await call("Ada")).own.id;
    const second = { game: "hoop3000" };
    await call("Ada", save(1), 200, second);
    const other = (await call("Ada", undefined, 200, second)).own.id;
    for (let i = 0; i < 6; i++) await call("Bea", comment(id, String(i)));
    await call("Bea", comment(other, "seventh"), 429, second);
    now += 60_001;
    await call("Bea", comment(id, "seventh"));
    for (let i = 7; i < COMMENT_LIMIT; i++)
        await call("User" + i, comment(id, String(i)));
    await call("Cal", comment(id, "overflow"), 409);
    expect((await call(null)).reviews[0].comments).toHaveLength(COMMENT_LIMIT);
});

test("linked accounts share the write budget, which refreshes after a minute", async () => {
    let now = Date.now();
    jest.spyOn(Date, "now").mockImplementation(() => now);
    for (let i = 0; i < 30; i++) await call("Ada", save(4, String(i)));
    await call("linked", save(1), 429);
    expect((await call("Ada")).own.body).toBe("29");
    now += 60_000;
    await call("linked", save(3));
    expect((await call(null)).summary).toMatchObject({ count: 1, average: 3 });
});

test("storage failures keep internal details out of responses", async () => {
    mockDb.getAll.mockRejectedValueOnce(Error("private details"));
    const failure = await call(null, undefined, 503, {});
    expect(failure.error).not.toContain("private details");
});
