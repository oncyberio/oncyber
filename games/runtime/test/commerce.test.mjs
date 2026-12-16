import assert from "node:assert/strict";
import test from "node:test";
import { connectCommerce } from "../src/commerce.ts";
import { validateGameJson } from "../src/manifest.ts";

const shop = {
    recipient: "0x" + "1".repeat(40),
    products: { lemonade: { name: "Lemonade", cents: 2 } },
};

test("the game check rejects unsafe prices and malformed storefronts", () => {
    const check = (commerce) => validateGameJson({ name: "Test", commerce });
    assert.deepEqual(check(shop), []);
    assert.deepEqual(
        check({ ...shop, products: { ice: { name: "Ice", cents: 100 } } }),
        []
    );
    assert.match(
        check({ ...shop, recipient: "bad" })[0].message,
        /commerce\.recipient/
    );
    assert.match(
        check({ ...shop, products: { ice: { name: "", cents: 1 } } })[0]
            .message,
        /commerce\.products\.ice\.name/
    );
    for (const cents of [0, -1, 0.2, 101, "2", NaN])
        assert.equal(
            check({ ...shop, products: { lemonade: { name: "Test", cents } } })
                .length,
            1
        );
    for (const value of [
        null,
        {},
        { ...shop, recipient: "0x" + "0".repeat(40) },
        { ...shop, products: {} },
        { ...shop, products: { a: { cents: 1, name: "\u202e" } } },
    ])
        assert.equal(check(value).length, 1);
});

test("only the transferred port can complete the single pending order", async () => {
    const location = new URL("https://play.example/game-builds/game/");
    let sent;
    const parent = {
        postMessage(data, origin, [port]) {
            sent = { data, origin, port };
        },
    };
    const store = connectCommerce(shop, { location, parent });
    assert.equal(store.price("lemonade"), "2¢");
    assert.equal(store.price("constructor"), null);
    assert.equal((await store.buy("free")).bought, false);
    assert.equal(sent, undefined);
    const first = store.buy("lemonade");
    assert.equal(store.pending, true);
    assert.equal((await store.buy("lemonade")).reason, "busy");
    const { request } = sent.data;
    assert.equal(sent.origin, location.origin);
    assert.deepEqual(sent.data, {
        type: "oncyber:game:purchase",
        product: "lemonade",
        cents: 2,
        request,
    });
    const type = "oncyber:game:purchase-result";
    sent.port.postMessage({
        type,
        request: "stale",
        bought: false,
        reason: "failed",
    });
    sent.port.postMessage({ type, request, pending: true });
    sent.port.postMessage({
        type,
        request,
        bought: true,
        order: request,
        wallet: "ignored",
    });
    assert.deepEqual(await first, { bought: true, order: request });
    assert.equal(store.pending, false);
    const other = store.buy("lemonade");
    sent.port.postMessage({
        type,
        request: sent.data.request,
        bought: true,
        order: request,
    });
    assert.equal((await other).bought, false);
    const third = store.buy("lemonade");
    const cancelled = new Promise(
        (resolve) => (sent.port.onmessage = (event) => resolve(event.data))
    );
    store.dispose();
    assert.deepEqual(await cancelled, {
        request: sent.data.request,
        cancel: true,
    });
    sent.port.postMessage({
        type,
        request: sent.data.request,
        bought: false,
        reason: "cancelled",
    });
    assert.equal((await third).reason, "cancelled");
    assert.equal((await store.buy("lemonade")).bought, false);
});

test("standalone games cannot grant a purchase", async () => {
    const win = {};
    win.parent = win;
    assert.deepEqual(await connectCommerce(shop, win).buy("lemonade"), {
        bought: false,
        reason: "unavailable",
    });
});

test("one build follows its parent checkout capability, prices and shutdown without sending a purchase", () => {
    const location = new URL(
        "https://example.test/api/games/releases/park/a/index.html"
    );
    const parent = {
        postMessage() {
            assert.fail("unexpected purchase");
        },
    };
    const listeners = new Set();
    const win = {
        location,
        parent,
        addEventListener: (name, fn) => listeners.add(fn),
        removeEventListener: (name, fn) => listeners.delete(fn),
    };
    const counter = connectCommerce(shop, win);
    const offer = (prices, source = parent, origin = location.origin) => {
        for (const fn of listeners)
            fn({
                source,
                origin,
                data: { type: "oncyber:game:commerce-ready", prices },
            });
    };
    assert.equal(counter.available, false);
    offer({ lemonade: 2 }, {});
    offer({ lemonade: 2 }, parent, "https://unrelated.example");
    offer({ lemonade: 3 });
    assert.equal(counter.available, false);
    offer({ lemonade: 2 });
    assert.equal(counter.available, true);
    assert.equal(counter.price("lemonade"), "2¢");
    offer(null);
    assert.equal(counter.available, false);
    offer({ lemonade: 2 });
    counter.dispose();
    assert.equal(counter.available, false);
    assert.equal(listeners.size, 0);
});
