// node --test scripts/field/server.test.cjs
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const { createLabServer } = require("./server.cjs");

async function fixture(t) {
    const logs = [];
    const server = createLabServer("<title>Lab</title>", (...args) => logs.push(args));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise((done) => server.close(done)));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const post = (path, body, headers) =>
        fetch(origin + path, {
            method: "POST",
            headers: { origin, "content-type": "application/json", ...headers },
            body: typeof body === "string" ? body : JSON.stringify(body),
        });
    async function request(path, body, expected = 200) {
        const res = await post(path, body);
        assert.equal(res.status, expected);
        assert.equal(res.headers.get("cache-control"), "no-store");
        return res.json();
    }
    return { origin, post, request, logs };
}

test("one joiner, distinct roles, immutable answer and immediate close", async (t) => {
    const { post, request, logs } = await fixture(t);
    const host = await request("/pair", { offer: "offer" });
    const { code } = host;
    assert.match(code, /^[A-HJ-NP-Z2-9]{10}$/);
    assert.equal(host.token.length, 43);
    assert.deepEqual(await request("/poll", host), { answer: null });
    await request("/answer", { code, answer: "early" }, 403);

    const results = await Promise.all([post("/join", { code }), post("/join", { code })]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const guest = await results.find((r) => r.ok).json();
    assert.equal(guest.offer, "offer");
    assert.notEqual(host.token, guest.token);
    const auth = { code, token: guest.token };
    await request("/close", auth, 403);
    await request("/poll", auth, 403);
    await request("/answer", { ...host, answer: "wrong" }, 403);
    await request("/answer", { ...auth, answer: 123 }, 400);
    await request("/answer", { ...auth, answer: "answer" });
    await request("/answer", { ...auth, answer: "changed" }, 409);
    assert.deepEqual(await request("/poll", host), { answer: "answer" });
    await request("/close", host);
    await request("/poll", host, 404);
    await request("/join", { code }, 404);
    assert.deepEqual(logs, []);
});

const two = { p50: 0, p95: 0.1, p99: 0.5, checks: 256, errors: 0 };
const rollback = {
    kind: "rollback",
    two,
    six: { ...two, errors: 1 },
    resolution: 0.1,
};
const input = {
    sent: 210,
    delivered: 200,
    echoed: 185,
    p50: 10,
    p95: 22.5,
    p99: 50,
};
const network = {
    kind: "network",
    local: "host",
    remote: "srflx",
    protocol: "udp",
    relay: "unknown",
    input,
    snapshot: { ...input, echoed: 0, p50: null, p95: null, p99: null },
    events: { ...input, sent: 30, delivered: 30, echoed: 30 },
};

test("explicit submissions log exactly one JSON line per summary", async (t) => {
    const { request, logs } = await fixture(t);
    const results = [
        rollback,
        network,
        {
            ...network,
            local: "relay",
            remote: "prflx",
            protocol: "tcp",
            relay: "tls",
        },
    ];
    for (const result of results) assert.deepEqual(await request("/result", JSON.stringify(result, null, 2)), { ok: true });
    assert.deepEqual(
        logs,
        results.map((result) => [JSON.stringify(result)])
    );
});

test("rejects extra fields, invalid categories and inconsistent measurements without logging", async (t) => {
    const { request, post, logs } = await fixture(t);
    const res = await post("/result", network, { origin: "null" });
    assert.equal(res.status, 403);
    await request("/result?code=private", network, 404);
    for (const invalid of [{ ...rollback, kind: "other" }, { ...rollback, code: "private" }, { ...rollback, two: { ...two, token: "private" } }, { ...rollback, two: null }, { ...rollback, resolution: 0 }, { ...rollback, resolution: null }, { ...rollback, six: { ...two, checks: 1.5 } }, { ...rollback, six: { ...two, errors: -1 } }, { ...rollback, two: { ...two, p95: "0.1" } }, { ...rollback, two: { ...two, p99: 0 } }, JSON.stringify(rollback).replace("0.1", "1e999"), { ...network, address: "private" }, { ...network, local: "private" }, { ...network, remote: ["host"] }, { ...network, protocol: "https" }, { ...network, relay: "relay" }, { ...network, input: { ...input, user: "private" } }, { ...network, events: undefined }, { ...network, input: { ...input, sent: 199 } }, { ...network, input: { ...input, echoed: 201 } }, { ...network, input: { ...input, delivered: null } }, { ...network, input: { ...input, p50: null } }, { ...network, snapshot: { ...network.snapshot, p99: 0 } }]) await request("/result", invalid, 400);
    assert.deepEqual(logs, []);
});

test("serves one HTML page and rejects cross-origin and malformed requests", async (t) => {
    const { origin, post, request } = await fixture(t);
    const page = await fetch(origin);
    assert.equal(await page.text(), "<title>Lab</title>");
    assert.equal(page.headers.get("cache-control"), "no-store");
    assert.equal((await fetch(origin + "/server.cjs")).status, 404);
    const data = { offer: "sample" };
    for (const headers of [{ origin: "" }, { origin: "null" }, { origin: origin + ".invalid" }, { "sec-fetch-site": "cross-site" }]) {
        const res = await post("/pair", data, headers);
        assert.equal(res.status, 403);
        assert.equal(res.headers.get("access-control-allow-origin"), null);
    }
    const proxy = {
        origin: "https://lab.example",
        "x-forwarded-host": "lab.example",
        "x-forwarded-proto": "https",
    };
    assert.equal((await post("/pair", data, proxy)).status, 200);
    assert.equal((await post("/pair", data, { "content-type": "text/plain" })).status, 415);
    await request("/pair", "{", 400);
    await request("/pair", null, 400);
    await request("/pair", { offer: [] }, 400);
    await request("/pair", { offer: "a".repeat(65536) }, 413);
    await request("/pair?test=123", data, 404);
});

test("codes expire even during polling and room count stays bounded", async (t) => {
    const { request } = await fixture(t);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const host = await request("/pair", { offer: "offer" });
    for (let i = 1; i < 32; i++) await request("/pair", { offer: "offer" });
    await request("/pair", { offer: "overflow" }, 429);
    t.mock.timers.tick(299_000);
    await request("/poll", host);
    t.mock.timers.tick(1000);
    await request("/poll", host, 404);
    await request("/pair", { offer: "new" });
});

test("request budget resets after ten seconds", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const { request } = await fixture(t);
    for (let i = 0; i < 100; i++) await request("/join", {}, 404);
    await request("/join", {}, 429);
    t.mock.timers.tick(10_000);
    await request("/join", {}, 404);
});
