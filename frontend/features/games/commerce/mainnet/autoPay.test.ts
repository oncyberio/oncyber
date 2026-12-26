/** @jest-environment node */
import { mainnetVisit, type State } from "./visit";
import {
    CAP,
    MAX_CAP,
    MIN_CAP,
    PRICE,
    LIFETIME,
    REMEMBER_FOR,
    type Grant,
} from "./terms";

const account = "player-1";
const owner = "0x" + "24".repeat(20);
const id = "0x" + "77".repeat(20);
const payment = { address: owner, transaction: "0x" + "81".repeat(32) };
const first = CAP - PRICE - 400n;
const second = first - PRICE - 400n;
const clock = () => Math.floor(Date.now() / 1000);
let expires: number;
const values = new Map<string, string>();
const originals = new Map<string, PropertyDescriptor>();
const visits: ReturnType<typeof mainnetVisit>[] = [];

beforeEach(() => {
    values.clear();
    expires = clock() + REMEMBER_FOR;
    for (const [name, value] of Object.entries({
        crypto: require("node:crypto").webcrypto,
        navigator: { userActivation: { isActive: true } },
        window: {
            isSecureContext: true,
            indexedDB: {},
            dispatchEvent: jest.fn(),
        },
        localStorage: {
            getItem: (key: string) => values.get(key) ?? null,
            setItem: (key: string, value: string) => values.set(key, value),
            removeItem: (key: string) => values.delete(key),
        },
    })) {
        originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
        Object.defineProperty(globalThis, name, { value, configurable: true });
    }
});
afterEach(() => {
    for (const visit of visits.splice(0)) visit.dispose();
    for (const [name, desc] of originals) {
        if (desc) Object.defineProperty(globalThis, name, desc);
        else Reflect.deleteProperty(globalThis, name);
    }
});
const grant = (remaining: bigint): Grant => ({
    address: owner,
    id,
    expires,
    remembered: true,
    remaining,
});
function session(player = account) {
    let state: State = { open: false };
    const api = {
        authorize: jest.fn(async () => grant(CAP)),
        restoreGrant: jest.fn(
            async (): Promise<Grant | undefined> => grant(first)
        ),
        balance: jest.fn(async () => CAP),
        connect: jest.fn(async () => owner),
        spend: jest.fn(async () => payment),
        once: jest.fn(async () => payment),
        release: jest.fn(),
        forget: jest.fn(),
        fund: jest.fn(),
        revoke: jest.fn(),
        remaining: jest.fn(async () => first),
        verify: jest.fn(async () => true),
    };
    const load = jest.fn(async () => api);
    const visit = mainnetVisit(
        load,
        () => true,
        (value) => {
            state = value;
        },
        { account: player, gameVisit: true }
    );
    visits.push(visit);
    const ask = () => {
        const finish = jest.fn();
        visit.suggest({
            request: "order",
            action: "buy",
            product: "lemonade",
            finish,
        });
        return finish;
    };
    return { visit, ask, api, load, view: () => state };
}
const flush = async () => {
    for (let i = 0; i < 16; i++) await Promise.resolve();
};
async function start() {
    const { visit, api, ask, load, view } = session();
    await visit.resume();
    expect(load).not.toHaveBeenCalled();
    const done = ask();
    await flush();
    expect(view()).toMatchObject({ open: true, rememberAvailable: true });
    expect(api.authorize).not.toHaveBeenCalled();
    await visit.confirm(true);
    expect(api.authorize).toHaveBeenCalledWith(expect.anything(), account, CAP);
    expect(done).toHaveBeenCalledWith({ ok: true });
    expect(view().grant).toEqual(grant(first));
    visit.dispose();
    expect(api.release).toHaveBeenCalled();
    expect(api.forget).not.toHaveBeenCalled();
}
test.each([MIN_CAP, MAX_CAP])(
    "a remembered permission for %s units keeps its cap across restore and rejects a changed or missing cap",
    async (cap) => {
        const firstVisit = session();
        await firstVisit.visit.resume();
        const paid = firstVisit.ask();
        await flush();
        const remaining = cap - PRICE - 410n;
        firstVisit.api.authorize.mockResolvedValueOnce({ ...grant(cap), cap });
        firstVisit.api.remaining.mockResolvedValueOnce(remaining);
        await firstVisit.visit.checkAllowance(cap);
        expect(firstVisit.view().allowanceCheck).toBe(
            cap > CAP ? "review" : "standard"
        );
        await firstVisit.visit.confirm(true, cap);
        expect(firstVisit.api.authorize).toHaveBeenCalledWith(
            expect.anything(),
            account,
            cap
        );
        expect(paid).toHaveBeenCalledWith({ ok: true });
        expect(firstVisit.view().grant).toMatchObject({ cap, remaining });
        firstVisit.visit.dispose();

        for (const returned of [CAP, undefined, null]) {
            const other = session();
            other.api.restoreGrant.mockResolvedValueOnce({
                ...grant(remaining),
                cap: returned,
            });
            await other.visit.resume();
            expect(other.view().grant).toBeUndefined();
            expect(other.view().restoreProblem).toBe(true);
            expect(other.api.spend).not.toHaveBeenCalled();
        }
        const next = session();
        next.api.restoreGrant.mockResolvedValueOnce({
            ...grant(remaining),
            cap,
        });
        await next.visit.resume();
        expect(next.api.restoreGrant).toHaveBeenCalledWith(
            account,
            expect.anything(),
            id,
            owner,
            cap
        );
        expect(next.view().grant).toMatchObject({ cap, remaining });
        next.api.remaining.mockResolvedValueOnce(remaining - PRICE - 400n);
        const secondDrink = next.ask();
        await flush();
        expect(secondDrink).toHaveBeenCalledWith({ ok: true });
        if (cap === MIN_CAP) expect(next.view().grant).toBeUndefined();
        else
            expect(next.view().grant).toMatchObject({
                cap,
                remaining: remaining - PRICE - 400n,
            });
        expect(next.api.authorize).not.toHaveBeenCalled();
        expect(next.api.spend).toHaveBeenCalledTimes(1);
    }
);
test("a legacy saved permission without a cap can only restore at 10¢", async () => {
    await start();
    const [key, raw] = [...values].find(([key]) =>
        key.startsWith("oncyber:tempo:luna:1:")
    );
    const saved = JSON.parse(raw);
    delete saved.cap;
    values.set(key, JSON.stringify(saved));
    const larger = session();
    larger.api.restoreGrant.mockResolvedValueOnce({
        ...grant(first),
        cap: MAX_CAP,
    });
    await larger.visit.resume();
    expect(larger.api.restoreGrant).toHaveBeenCalledWith(
        account,
        expect.anything(),
        id,
        owner,
        CAP
    );
    expect(larger.view().grant).toBeUndefined();
    expect(larger.view().restoreProblem).toBe(true);
    const original = session();
    await original.visit.resume();
    expect(original.view().grant).toEqual(grant(first));
});
test("a stale request for a new cap cannot spend against a restored grant", async () => {
    await start();
    const { visit, api, ask, view } = session();
    await visit.resume();
    Object.assign(navigator.userActivation, { isActive: false });
    const done = ask();
    await flush();
    expect(view()).toMatchObject({ open: true, grant: grant(first) });
    await visit.confirm(true, MIN_CAP);
    expect(api.authorize).not.toHaveBeenCalled();
    expect(api.spend).not.toHaveBeenCalled();
    expect(api.once).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
});
test("a returning player keeps the original budget and expiry, without authorizing again", async () => {
    await start();
    const { visit, api, ask, view } = session();
    await visit.resume();
    expect(api.restoreGrant).toHaveBeenCalledWith(
        account,
        expect.anything(),
        id,
        owner,
        CAP
    );
    expect(view()).toMatchObject({ open: false, grant: grant(first) });
    expect(api.spend).not.toHaveBeenCalled();
    api.remaining.mockResolvedValueOnce(second);
    const paid = ask();
    expect(view().open).toBe(false);
    await flush();
    expect(paid).toHaveBeenCalledWith({ ok: true });
    expect(view().grant).toEqual(grant(second));
    expect(api.authorize).not.toHaveBeenCalled();
    expect(api.once).not.toHaveBeenCalled();
    expect(api.spend).toHaveBeenCalledTimes(1);
    // Even an authenticated stale tab cannot restore a larger grant.
    const stale = session();
    await stale.visit.resume();
    expect(stale.view().grant).toBeUndefined();
    expect(stale.view().restoreProblem).toBe(true);
});
test("pause is shared, covers the signing callback, and does not consume the cap for one-off purchases", async () => {
    await start();
    const a = session(),
        b = session();
    await Promise.all([a.visit.resume(), b.visit.resume()]);
    let check: () => boolean;
    a.api.spend.mockImplementationOnce((...args: unknown[]) => {
        check = args[2] as () => boolean;
        return new Promise<never>(() => {});
    });
    a.ask();
    expect(check()).toBe(true);
    b.visit.manage();
    b.visit.pause(true);
    expect(check()).toBe(false);
    b.visit.close();
    const c = session();
    await c.visit.resume();
    expect(c.view().paused).toBe(true);
    c.ask();
    expect(c.view().open).toBe(true);
    await c.visit.confirm(false);
    expect(c.api.once).toHaveBeenCalledTimes(1);
    expect(c.api.spend).not.toHaveBeenCalled();
    expect(c.api.remaining).not.toHaveBeenCalled();
    expect(c.view().grant).toEqual(grant(first));
    c.visit.manage();
    c.visit.pause(false);
    expect(c.view().paused).toBe(false);
});
test("a pre-sign race does not erase the other tab's grant or mark a payment pending", async () => {
    await start();
    const a = session();
    await a.visit.resume();
    a.api.spend.mockRejectedValueOnce(
        Object.assign(Error("busy"), { notSubmitted: true })
    );
    a.ask();
    await flush();
    expect(a.view()).toMatchObject({
        open: true,
        checking: false,
        restoreProblem: true,
    });
    expect(a.api.forget).not.toHaveBeenCalled();
    const b = session();
    await b.visit.resume();
    expect(b.view().grant).toEqual(grant(first));
});
test("cancelled revocation pauses on this browser until resumed or removed", async () => {
    await start();
    const a = session();
    await a.visit.resume();
    a.visit.manage();
    a.api.revoke.mockRejectedValueOnce({ code: 4001 });
    await a.visit.revoke();
    expect(a.view().paused).toBe(true);
    const b = session();
    await b.visit.resume();
    expect(b.view().paused).toBe(true);
    b.visit.manage();
    await b.visit.revoke();
    const c = session();
    await c.visit.resume();
    expect(c.load).not.toHaveBeenCalled();
    await a.visit.resume();
    expect(a.view().grant).toBeUndefined();
});
test("changing players or removing browser data prevents restoration", async () => {
    await start();
    for (const user of ["player-2", "guest", "anonymous", ""]) {
        const other = session(user);
        await other.visit.resume();
        expect(other.load).not.toHaveBeenCalled();
    }
    values.clear();
    const next = session();
    await next.visit.resume();
    expect(next.load).not.toHaveBeenCalled();
});
test.each([
    ["revoked", () => undefined],
    [
        "wrong owner",
        () => ({ ...grant(first), address: "0x" + "13".repeat(20) }),
    ],
    ["wrong key", () => ({ ...grant(first), id: "0x" + "14".repeat(20) })],
    ["expired", () => ({ ...grant(first), expires: clock() - 1 })],
    [
        "changed expiry",
        () => ({ ...grant(first), expires: clock() + LIFETIME }),
    ],
    ["no fee room", () => grant(PRICE)],
    ["new budget", () => grant(CAP)],
] as const)("a %s grant cannot silently spend or renew", async (_, invalid) => {
    await start();
    const { visit, api, ask, view } = session();
    api.restoreGrant.mockImplementation(async () => invalid());
    await visit.resume();
    expect(view().grant).toBeUndefined();
    ask();
    await flush();
    expect(view().open).toBe(true);
    expect(api.authorize).not.toHaveBeenCalled();
    expect(api.spend).not.toHaveBeenCalled();
    expect(api.once).not.toHaveBeenCalled();
});
test("a network failure still permits one reviewed purchase, without changing the saved grant", async () => {
    await start();
    const { visit, api, ask, view } = session();
    api.restoreGrant.mockRejectedValue(Error("network"));
    await visit.resume();
    ask();
    await flush();
    expect(view().restoreProblem).toBe(true);
    await visit.confirm(true);
    expect(api.authorize).not.toHaveBeenCalled();
    await visit.confirm(false);
    expect(api.once).toHaveBeenCalledTimes(1);
    const next = session();
    await next.visit.resume();
    expect(next.view().grant).toEqual(grant(first));
});
