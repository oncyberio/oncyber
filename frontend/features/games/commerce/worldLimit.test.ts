/** @jest-environment node */
import { limitScope, worldLimit, worldPayer, type Limit } from "./worldLimit";
import stand from "./lemonade.json";
if (!globalThis.crypto?.subtle)
    Object.defineProperty(globalThis, "crypto", {
        // Jest may lack Web Crypto. Our Node 15 typings predate this export.
        value: require("node:crypto").webcrypto,
        configurable: true,
    });
const token = "alpha";
const scope = limitScope("alice", stand.commerce, 42431, token);
const state: Limit = {
    owner: "test-owner",
    spenderKey: "dummy-value",
    remaining: 10,
    pending: false,
};

function db() {
    const records = new Map();
    const io = async (key: string, next?: any) => {
        const current = records.get(key);
        if (!next) return current;
        if ((current?.revision ?? 0) !== next.revision - 1)
            throw Error("stale");
        records.set(key, next);
        return next;
    };
    return { io, records };
}
test("round trips a world limit without plaintext keys, rejects tampering and isolates wallets and prices", async () => {
    const { io, records } = db();
    const first = await worldLimit(scope, io);
    expect(first.value).toBeUndefined();
    await first.save(state);
    const saved = records.get(scope);
    expect(saved.key.extractable).toBe(false);
    expect(JSON.stringify(saved)).not.toContain(state.spenderKey);
    expect((await worldLimit(scope, io)).value).toEqual(state);
    for (const other of [
        limitScope("bob", stand.commerce, 42431, token),
        limitScope("alice", stand.commerce, 1, token),
        limitScope("alice", stand.commerce, 42431, "another"),
        limitScope(
            "alice",
            { ...stand.commerce, recipient: "other" },
            42431,
            token
        ),
        limitScope(
            "alice",
            {
                ...stand.commerce,
                products: { lemonade: { name: "Cold lemonade", cents: 3 } },
            },
            42431,
            token
        ),
    ]) {
        expect((await worldLimit(other, io)).value).toBeUndefined();
        records.set(other, saved);
        await expect(worldLimit(other, io)).rejects.toThrow("storage");
    }
    new Uint8Array(saved.box)[0] ^= 1;
    await expect(worldLimit(scope, io)).rejects.toThrow("storage");
});
test("a stale tab cannot overwrite a payment reservation or restore a larger allowance", async () => {
    const { io } = db();
    await (await worldLimit(scope, io)).save(state);
    const a = await worldLimit(scope, io);
    const b = await worldLimit(scope, io);
    await a.save({ ...state, remaining: 8, pending: true });
    await expect(
        b.save({ ...state, remaining: 8, pending: true })
    ).rejects.toThrow("changed");
    expect((await worldLimit(scope, io)).value).toMatchObject({
        remaining: 8,
        pending: true,
    });
    await a.save({ ...state, remaining: 8 });
    expect((await worldLimit(scope, io)).value).toMatchObject({
        remaining: 8,
        pending: false,
    });
});

test("account preview reads only the payer, including older grants, with no key or revision changes", async () => {
    const { records, io } = db();
    const wallet = await worldLimit(scope, io);
    await wallet.save({ ...state, testKey: "browser-only" });
    const saved = records.get(scope);
    expect(await worldPayer(scope, io)).toEqual({
        address: state.owner,
        external: false,
    });
    delete saved.payer;
    expect(await worldPayer(scope, io)).toEqual({
        address: state.owner,
        external: false,
    });
    expect(saved.revision).toBe(1);
    expect(await worldPayer("another", io)).toBeNull();
});
