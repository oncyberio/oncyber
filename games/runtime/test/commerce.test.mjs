import assert from "node:assert/strict";
import test from "node:test";
import { connectCommerce } from "../src/commerce.ts";
import { validateGameJson } from "../src/manifest.ts";
import { parseStorefront, readStorefront } from "../src/storefront.ts";

const shop = {
    recipient: "0x" + "1".repeat(40),
    products: {
        lemonade: { name: "Lemonade", cents: 2, image: "images/drink.webp" },
    },
};

test("the game check rejects unsafe prices and malformed storefronts", () => {
    const check = (commerce) => validateGameJson({ name: "Test", commerce });
    assert.deepEqual(check(shop), []);
    assert.deepEqual(
        check({
            ...shop,
            products: { ice: { name: "Ice", cents: 100, image: "ice.png" } },
        }),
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

test("new declarations require a safe local image for every product, including goals", () => {
    const check = (image) =>
        validateGameJson({
            name: "Test",
            commerce: {
                products: {
                    ...shop.products,
                    goal: { name: "Sky", cents: 5, goalCents: 10, image },
                },
            },
        });
    for (const path of [
        "sky.png",
        "img/Sky.JPG",
        "img/sky.jpeg",
        "img/sky-1.webp",
    ])
        assert.deepEqual(check(path), []);
    for (const path of [
        undefined,
        null,
        1,
        "",
        " ",
        [],
        "/x.png",
        "//host/x.png",
        "https://example.com/x.png",
        "data:image/png;base64,x.png",
        "../x.png",
        "img/../x.png",
        "img\\x.png",
        "img/%2e%2e/x.png",
        "img//x.png",
        "x.png?item=1",
        "x.png#name",
        ".private/sku.png",
        "x.svg",
        "thumbnail.jpg",
        "x/".repeat(12) + "item.webp",
        "x".repeat(200) + ".png",
    ])
        assert.equal(
            check(path)[0]?.path,
            "commerce.products.goal.image",
            String(path)
        );
    const old = { products: { tea: { name: "Tea", cents: 3 } } };
    assert.equal(
        parseStorefront(old).problem.path,
        "commerce.products.tea.image"
    );
    assert.deepEqual(readStorefront(old), old);
    assert.deepEqual(readStorefront(shop), shop);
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

test("an order the visitor's limit covers is announced once, and only by its own port", async () => {
    const location = new URL("https://play.example/game-builds/game/");
    let sent;
    const parent = {
        postMessage(data, origin, [port]) {
            sent = { data, origin, port };
        },
    };
    const store = connectCommerce(shop, { location, parent });
    const reply = (fields) =>
        sent.port.postMessage({
            type: "oncyber:game:purchase-result",
            request: sent.data.request,
            ...fields,
        });
    const steps = [];
    const paid = store
        .buy("lemonade", { onPaying: () => steps.push("rise") })
        .then(({ bought }) => steps.push(bought ? "open" : "lower"));
    // The order itself says nothing about who is listening.
    assert.deepEqual(Object.keys(sent.data).sort(), [
        "cents",
        "product",
        "request",
        "type",
    ]);
    reply({ pending: true });
    reply({ pending: true, paying: true, request: "stale" });
    reply({ pending: true, paying: true });
    reply({ pending: true, paying: true });
    reply({ bought: true, order: sent.data.request });
    await paid;
    assert.deepEqual(steps, ["rise", "open"]);

    steps.length = 0;
    const refused = store
        .buy("lemonade", { onPaying: () => steps.push("rise") })
        .then(({ bought }) => steps.push(bought ? "open" : "lower"));
    reply({ pending: true, paying: true });
    reply({ bought: false, reason: "cancelled" });
    await refused;
    assert.deepEqual(steps, ["rise", "lower"]);

    // A sheet opened, so there was nothing to announce.
    steps.length = 0;
    const asked = store.buy("lemonade", { onPaying: () => steps.push("rise") });
    reply({ pending: true });
    reply({ bought: true, order: sent.data.request });
    assert.equal((await asked).bought, true);
    assert.deepEqual(steps, []);
    store.dispose();
});

test("standing at a counter only sends the product's name, and never opens an order", () => {
    const location = new URL("https://play.example/game-builds/game/");
    const sent = [];
    const parent = { postMessage: (...args) => sent.push(args) };
    const store = connectCommerce(shop, { location, parent });
    store.prepare("lemonade");
    store.prepare("constructor");
    store.prepare("free");
    assert.deepEqual(sent, [
        [
            { type: "oncyber:game:commerce-prepare", product: "lemonade" },
            location.origin,
        ],
    ]);
    assert.equal(store.pending, false);
    store.dispose();
    store.prepare("lemonade");
    assert.equal(sent.length, 1);
    const alone = {};
    alone.parent = alone;
    connectCommerce(shop, alone).prepare("lemonade");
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

const catalog = {
    products: {
        lemonade: {
            name: "Lemonade",
            cents: 2,
            image: "drink.png",
            giftable: true,
        },
        ticket: {
            name: "Season ticket",
            cents: 80,
            image: "ticket.png",
            persistent: true,
        },
        poster: {
            name: "Poster",
            cents: 5,
            image: "poster.jpg",
            collectible: true,
        },
        fireworks: {
            name: "Light up the sky",
            cents: 10,
            image: "sky.webp",
            goalCents: 100,
        },
    },
};
test("publisher-resolved catalogs accept flags and exact shared goal increments", () => {
    assert.deepEqual(validateGameJson({ name: "Park", commerce: catalog }), []);
    const products = {
        ...catalog.products,
        second: catalog.products.fireworks,
    };
    assert.match(
        validateGameJson({ name: "Park", commerce: { products } })[0].message,
        /only one shared goal/
    );
    for (const invalid of [
        { giftable: 1 },
        { persistent: "true" },
        { collectible: null },
        { goalCents: 0 },
        { goalCents: 5 },
        { goalCents: 1_000_002 },
        { goalCents: 2, giftable: true },
    ]) {
        const item = {
            name: "Lemonade",
            cents: 2,
            image: "drink.png",
            ...invalid,
        };
        assert.equal(
            validateGameJson({ name: "Park", commerce: { products: { item } } })
                .length,
            1
        );
    }
});

function simulator() {
    let sent;
    const location = new URL(
        "http://localhost:1234/#oncyber-page=http%3A%2F%2Flocalhost%3A5555"
    );
    const parent = {
        postMessage(data, origin, [port]) {
            sent = { data, origin, port };
        },
    };
    const store = connectCommerce(catalog, { location, parent });
    return {
        store,
        get last() {
            return sent;
        },
        reply(data) {
            sent.port.postMessage({
                type: "oncyber:game:social-result",
                request: sent.data.request,
                ...data,
            });
        },
    };
}

test("social requests use the current visit and omit wallet, amount and recipient overrides", async () => {
    const sim = simulator();
    const { store } = sim;
    for (const fields of [
        { action: "gift", product: "lemonade", playerId: "nearby" },
        { action: "consume", product: "lemonade" },
        { action: "collect", product: "poster" },
        { action: "contribute", product: "fireworks" },
        { action: "openProfile", playerId: "nearby" },
    ]) {
        const pending =
            fields.action === "openProfile"
                ? store.openProfile(fields.playerId)
                : store[fields.action](fields.product, fields.playerId, {
                      cents: 99,
                  });
        const { data, origin } = sim.last;
        assert.equal(origin, "http://localhost:5555");
        assert.deepEqual(data, {
            type: "oncyber:game:social-request",
            request: data.request,
            ...fields,
        });
        assert.equal((await store.buy("lemonade")).reason, "busy");
        sim.reply({ pending: true });
        sim.reply({ request: "wrong", ok: true });
        sim.reply({ ok: true, order: data.request, wallet: "ignored" });
        assert.deepEqual(
            await pending,
            fields.action === "openProfile"
                ? { ok: true }
                : { ok: true, order: data.request }
        );
        assert.equal(store.pending, false);
    }
    store.dispose();
});

test("unknown products, direct addresses and invalid combinations never reach the host", async () => {
    const sim = simulator();
    const { store } = sim;
    for (const result of [
        store.gift("missing", "a"),
        store.openProfile(""),
        store.gift("lemonade", shop.recipient),
        store.openProfile("with space"),
        store.gift("ticket", "a"),
        store.collect("ticket"),
        store.consume("ticket"),
        store.consume("fireworks"),
        store.contribute("poster"),
        store.buy("fireworks"),
        store.buy("poster"),
    ])
        assert.equal((await result).reason, "unavailable");
    assert.equal(sim.last, undefined);
});

test("inventory filters private fields and rejects unknown products and invalid quantities", async () => {
    const sim = simulator();
    const pending = sim.store.inventory();
    sim.reply({
        ok: true,
        items: { lemonade: 2 },
        balance: 4,
        account: "ignored",
    });
    assert.deepEqual(await pending, { ok: true, items: { lemonade: 2 } });
    for (const items of [
        { another: 1 },
        [],
        { lemonade: -1 },
        { ticket: 1.5 },
        null,
    ]) {
        const pending = sim.store.inventory();
        sim.reply({ ok: true, items });
        assert.equal((await pending).ok, false);
    }
    const intent = sim.store.collect("poster");
    sim.reply({ ok: true, order: "stale" });
    assert.equal((await intent).ok, false);
});

test("disposing a pending gift signals cancellation and keeps the same private receipt channel", async () => {
    const sim = simulator();
    const pending = sim.store.gift("lemonade", "other");
    const cancelled = new Promise(
        (resolve) => (sim.last.port.onmessage = ({ data }) => resolve(data))
    );
    sim.store.dispose();
    assert.deepEqual(await cancelled, {
        request: sim.last.data.request,
        cancel: true,
    });
    sim.reply({ ok: false, reason: "cancelled" });
    assert.deepEqual(await pending, { ok: false, reason: "cancelled" });
    assert.deepEqual(await sim.store.inventory(), {
        ok: false,
        reason: "unavailable",
    });
});
