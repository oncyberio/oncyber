/** @jest-environment node */
import handler from "./suggestions";
import { getAccountDoc } from "@api/accounts/authenticate/utils/link";
import { auth } from "@utils/middlewares/authMiddleware";
import { canonicalAccountId } from "@utils/accountIdentity";

jest.mock("@api/accounts/authenticate/utils/link", () => ({
    getAccountDoc: jest.fn(),
}));
jest.mock("@utils/accountIdentity", () => ({ canonicalAccountId: jest.fn() }));
jest.mock("@utils/middlewares/authMiddleware", () => ({ auth: jest.fn() }));

const person = {
    uid: "featured",
    name: "rayan_oncyber",
    avatar: "https://example.org/me.png",
};
const operations: any[] = [];
let replies: Record<string, unknown>;
const originalFetch = global.fetch;
const oldSecret = process.env.SOCIAL_SERVICE_SECRET;
beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-26"));
    process.env.SOCIAL_SERVICE_SECRET = "fixture";
    operations.length = 0;
    replies = {
        contact: {
            contacts: [
                { uid: person.uid, allowed: true, activityHidden: true },
            ],
        },
        privacy: { privacy: { friendRequests: "everyone" } },
        requests: { outgoing: [], incoming: [] },
        list: { friends: [] },
        code: { code: "ABC123" },
        request: { ok: true, status: "pending", private: true },
    };
    global.fetch = jest.fn(async (_url, init: any) => {
        const data = JSON.parse(init.body);
        operations.push(data);
        const body = replies[data.operation.replace("/friends/", "")];
        return { ok: !!body, json: async () => body };
    }) as any;
    (auth as jest.Mock).mockResolvedValue("subject");
    (canonicalAccountId as jest.Mock).mockImplementation(async (id) =>
        id === "alias" ? "member" : id
    );
    (getAccountDoc as jest.Mock).mockImplementation(async (value, _, type) =>
        type === "username" && value === person.name
            ? {
                  id: person.uid,
                  data: () => ({
                      username: person.name,
                      avatar: person.avatar,
                      linkedAccounts: ["private"],
                  }),
              }
            : value === "subject"
            ? { id: "alias", data: () => ({ username: "Member" }) }
            : null
    );
});
afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
    if (oldSecret === undefined) delete process.env.SOCIAL_SERVICE_SECRET;
    else process.env.SOCIAL_SERVICE_SECRET = oldSecret;
});

async function call(
    method = "GET",
    uid = person.uid,
    origin = "https://oncyber.io"
) {
    const req: any = {
        method,
        body: { uid },
        headers: { host: "oncyber.io", origin },
    };
    const res: any = {
        statusCode: 200,
        setHeader: jest.fn(),
        end: jest.fn(),
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
        },
    };
    await handler(req, res);
    return res;
}

test("a site without the service shows only the actual public profile, including to guests", async () => {
    delete process.env.SOCIAL_SERVICE_SECRET;
    expect((await call()).body).toEqual({
        guest: false,
        canRequest: false,
        people: [person],
    });
    expect((await call("POST")).statusCode).toBe(503);
    (auth as jest.Mock).mockRejectedValue(new Error());
    expect((await call()).body).toEqual({
        guest: true,
        canRequest: false,
        people: [person],
    });
    expect(operations).toEqual([]);
});

test("loading is read-only and a guest, frame or arbitrary recipient cannot trigger a request", async () => {
    expect((await call()).body).toEqual({
        guest: false,
        canRequest: true,
        people: [person],
    });
    expect((await call("POST", "unlisted")).statusCode).toBe(409);
    expect(
        (await call("POST", person.uid, "https://world.example")).statusCode
    ).toBe(403);
    (auth as jest.Mock).mockResolvedValue(null);
    expect((await call("POST")).statusCode).toBe(401);
    expect((await call()).body.guest).toBe(true);
    for (const { operation } of operations)
        expect([
            "/friends/contact",
            "/friends/list",
            "/friends/requests",
            "/friends/privacy",
        ]).toContain(operation);
});

test("self, aliases, stale handles and missing accounts never become suggestions", async () => {
    (canonicalAccountId as jest.Mock).mockResolvedValue(person.uid);
    expect((await call()).body.people).toEqual([]);
    (canonicalAccountId as jest.Mock).mockResolvedValue("merged");
    expect((await call()).body.people).toEqual([]);
    (getAccountDoc as jest.Mock).mockResolvedValue({
        id: "somebody",
        data: () => ({ username: "similar" }),
    });
    expect((await call()).body.people).toEqual([]);
    (getAccountDoc as jest.Mock).mockResolvedValue(null);
    expect((await call()).body.people).toEqual([]);
    expect(operations).toEqual([]);
});

test.each([
    [
        "contact",
        {
            contacts: [
                { uid: person.uid, allowed: false, activityHidden: true },
            ],
        },
    ],
    ["privacy", { privacy: { friendRequests: "nobody" } }],
    ["list", { friends: [person] }],
    ["requests", { incoming: [], outgoing: [person] }],
    ["requests", { outgoing: [], incoming: [person] }],
    ["requests", {}],
] as const)("respects %s exclusions", async (key, value) => {
    replies[key] = value;
    expect((await call()).body.people).toEqual([]);
});

test("a deliberate click sends only a normal pending request from the caller, keeping the code private", async () => {
    const result = await call("POST");
    expect(result.body).toEqual({ ok: true, status: "pending" });
    expect(operations.slice(-2)).toEqual([
        {
            operation: "/friends/code",
            identity: { uid: person.uid, name: person.name },
            input: {},
        },
        {
            operation: "/friends/request",
            identity: { uid: "member", name: "Member" },
            input: { code: "ABC123" },
        },
    ]);
    expect((await call("POST")).statusCode).toBe(429);
    jest.advanceTimersByTime(4000);
    replies.requests = { incoming: [person], outgoing: [] };
    expect((await call("POST")).statusCode).toBe(409);
    expect(
        operations.filter(({ operation }) => operation === "/friends/request")
    ).toHaveLength(1);
});
