import { signSession } from "@utils/auth/session";
import pair from "pages/api/local-players/pair";

const store = new Map<string, any>();
const mockAccounts = new Map<string, string>();
jest.mock("@api/accounts/authenticate/utils/link", () => ({
    getAccountDoc: (id: string) =>
        mockAccounts.has(id)
            ? { data: () => ({ walletId: id, username: mockAccounts.get(id) }) }
            : null,
}));
const tickets = {
    doc: (id: string) => ({ id }),
    where: (_field: string, _op: string, cutoff: Date) => ({
        limit: (limit: number) => ({ cutoff, limit }),
    }),
};
const tx = {
    get: async ({ id, cutoff, limit }: any) =>
        cutoff
            ? {
                  docs: [...store.entries()]
                      .filter(([, row]) => row.expiresAt <= cutoff)
                      .slice(0, limit)
                      .map(([id]) => ({ id, ref: { id } })),
              }
            : { data: () => store.get(id) },
    create: ({ id }: any, data: any) => store.set(id, data),
    delete: ({ id }: any) => store.delete(id),
    set: ({ id }: any, data: any) => store.set(id, data),
    update: ({ id }: any, data: any) =>
        store.set(id, { ...store.get(id), ...data }),
};
const mockDb = {
    collection: () => ({ doc: () => ({ collection: () => tickets }) }),
    runTransaction: async (work: any) => work(tx),
};
jest.mock("@utils/firebaseAdmin", () => ({
    get db() {
        return mockDb;
    },
}));

const old = process.env;
const host = "sample.oncyber.io";
const headers = {
    host,
    origin: "https://" + host,
    "content-type": "application/json",
    "sec-fetch-site": "same-origin",
};
const create = { action: "create", player: 2 };
const wallet = "0x" + "1".repeat(40);
function signed() {
    return { cookies: { _CCA: wallet, [wallet]: signSession(wallet) } };
}
async function call(body: unknown, opts = {}, expected = 200) {
    const res = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        end: jest.fn(),
    };
    await pair(
        { method: "POST", query: {}, headers, body, ...opts } as any,
        res as any
    );
    expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, no-store"
    );
    expect(res.status).toHaveBeenCalledWith(expected);
    return res.json.mock.calls[0]?.[0];
}
beforeEach(() => {
    store.clear();
    mockAccounts.set(wallet, "Lena");
    process.env = {
        ...old,
        SECRET_JWT_KEY: "pairing-test-key",
        SESSION_JWT_KEY: "",
        SESSION_JWT_ROTATE_AT: "",
    };
});
afterEach(() => {
    process.env = old;
    jest.restoreAllMocks();
});

test("only the reviewed public label crosses screens, once, after a separate approval", async () => {
    const { id, hostKey, phoneKey, expiresAt } = await call(create);
    const phone = { action: "inspect", id, phoneKey };
    const poll = { action: "poll", id, hostKey };
    expect(await call(phone)).toEqual({
        state: "signed-out",
        player: 2,
        name: null,
        expiresAt,
    });
    expect(await call(phone, signed())).toEqual({
        state: "review",
        player: 2,
        name: "Lena",
        expiresAt,
    });
    expect(
        await call({ ...phone, action: "approve", name: "Lena" })
    ).toMatchObject({ state: "signed-out" });
    expect(
        await call({ ...phone, action: "approve", name: "stale" }, signed())
    ).toMatchObject({ state: "review" });
    expect(await call(poll)).toEqual({ state: "waiting" });
    const approve = { ...phone, action: "approve", name: "Lena" };
    expect(await call(approve, signed())).toEqual({
        state: "joined",
        player: 2,
    });
    const stored = JSON.stringify([...store]);
    for (const secret of [id, hostKey, phoneKey, wallet, "Lena"])
        expect(stored).not.toContain(secret);
    expect(await call(approve, signed())).toEqual({ state: "expired" });
    expect(await call(poll)).toEqual({ state: "approved", name: "Lena" });
    expect(await call(poll)).toEqual({ state: "expired" });
});

test("rejects swapped capabilities, other origins and invalid player slots", async () => {
    const { id, hostKey, phoneKey } = await call(create);
    const poll = { action: "poll", id, hostKey };
    await call({ ...create, player: 1 }, {}, 400);
    await call({ ...create, player: 5 }, {}, 400);
    await call({ ...poll, phoneKey }, {}, 400);
    await call(poll, { query: { token: "unexpected" } }, 403);
    await call(
        poll,
        { headers: { ...headers, origin: "https://other.example" } },
        403
    );
    await call(
        poll,
        { headers: { ...headers, "sec-fetch-site": "cross-site" } },
        403
    );
    await call(poll, { headers: { ...headers, origin: "null" } }, 403);
    expect(
        await call(poll, {
            headers: {
                ...headers,
                host: "other.example",
                origin: "https://other.example",
            },
        })
    ).toEqual({ state: "expired" });
    expect(await call({ ...poll, hostKey: phoneKey })).toEqual({
        state: "expired",
    });
    expect(await call({ id, phoneKey: hostKey, action: "decline" })).toEqual({
        state: "expired",
    });
    mockAccounts.set(wallet, wallet);
    expect(
        await call({ id, phoneKey, action: "inspect" }, signed())
    ).toMatchObject({ name: "Player 2" });
    await call({ id, phoneKey, action: "decline" });
    expect(await call(poll)).toEqual({ state: "declined" });
    expect(await call(poll)).toEqual({ state: "expired" });
});

test("cancellation, expiry, bounded issuance and abandoned-ticket cleanup", async () => {
    const clock = jest.spyOn(Date, "now").mockReturnValue(1000);
    const { id, hostKey, phoneKey } = await call(create);
    await call({ action: "cancel", id, hostKey });
    expect(await call({ action: "inspect", id, phoneKey }, signed())).toEqual({
        state: "expired",
    });
    const next = await call(create);
    for (let i = 0; i < 10; i++) await call(create);
    await call(create, {}, 429);
    clock.mockReturnValue(next.expiresAt);
    expect(
        await call({ action: "poll", id: next.id, hostKey: next.hostKey })
    ).toEqual({ state: "expired" });
    await call(create);
    expect(store.size).toBeLessThan(7);
});
