import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, mkdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../lib/args.mjs";
import { serveCommerce } from "../lib/commerce/serve.mjs";

async function folder(t) {
    const dir = await mkdtemp(join(tmpdir(), "commerce-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    return dir;
}

async function preview(t, dir, flags) {
    const { server, url } = await serveCommerce(dir, flags);
    t.after(() => server.close());
    const request = (body = {}, origin = new URL(url).origin) =>
        fetch(url + "ledger", {
            method: "POST",
            headers: { Origin: origin, "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
    return {
        url,
        request,
        submit: async (body) => (await request(body)).json(),
    };
}

test("dev --commerce starts a bounded number of sandboxed players", async (t) => {
    const { flags } = parseArgs(["dev", "--commerce", "--players", "4"]);
    assert.deepEqual(flags, { commerce: true, players: "4" });
    const dir = await folder(t);
    for (const players of ["0", "9", "1.2", "-1", "many"])
        await assert.rejects(serveCommerce(dir, { players }), /1 to 8/);
    const { url, request, submit } = await preview(t, dir, flags);
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[\da-f-]{36}\/$/);
    assert.equal((await fetch(new URL("/room.json", url))).status, 404);
    const page = await fetch(url);
    assert.match(await page.text(), /No real money/);
    const sample = await fetch(url + "sample.html");
    assert.match(
        sample.headers.get("content-security-policy"),
        /sandbox allow-scripts/
    );
    assert.ok(
        !sample.headers
            .get("content-security-policy")
            .includes("allow-same-origin")
    );
    assert.match(
        await (await fetch(url + "commerce.ts")).text(),
        /connectCommerce/
    );
    for (const origin of ["null", "https://unrelated.example"]) {
        assert.equal((await request({}, origin)).status, 403);
    }
    assert.equal((await fetch(url + "ledger")).status, 405);
    assert.equal((await fetch(url + "game.json")).status, 404);
    const { states } = await submit();
    assert.equal(Object.keys(states).length, 4);
    assert.equal(states["visit-1"].balance, 100);
});

test("the simulator settles one gift across duplicate requests, reconnect and revocation", async (t) => {
    const { submit } = await preview(t, await folder(t));
    const player = "visit-1",
        peer = "visit-2";
    const input = {
        id: crypto.randomUUID(),
        action: "gift",
        product: "lemonade",
    };
    await Promise.all([
        submit({ player, peer, input }),
        submit({ player, peer, input }),
    ]);
    const { states, payout } = await submit();
    assert.equal(states[player].balance, 98);
    assert.equal(states[peer].inventory.lemonade, 1);
    assert.equal(payout, 2);
    const mute = {
        action: "receiving",
        id: crypto.randomUUID(),
        enabled: false,
    };
    await submit({ player: peer, input: mute });
    assert.ok(
        (
            await submit({
                player,
                peer,
                input: { ...input, id: crypto.randomUUID() },
            })
        ).error
    );
    const cmd = (action, props = {}) =>
        submit({
            player,
            input: { id: crypto.randomUUID(), action, ...props },
        });
    const granted = await cmd("buy", { product: "lemonade", limit: 10 });
    assert.equal(granted.states[player].remaining, 8);
    const one = { product: "lemonade", automatic: true };
    const next = await cmd("buy", one);
    assert.equal(next.states[player].remaining, 6);
    await cmd("revoke");
    assert.ok((await cmd("buy", one)).error);
    assert.equal((await submit()).states[player].balance, 94);
    await cmd("buy", { product: "lemonade", limit: 25 });
    const advanced = await submit({ advance: true });
    assert.equal(advanced.states[player].remaining, 0);
    assert.ok((await cmd("buy", one)).error);
});

test("--game serves the built project only, ignores undeclared files and confines symlinks", async (t) => {
    const dir = await folder(t);
    const config = {
        name: "Market",
        commerce: { products: { tea: { name: "Tea", cents: 4 } } },
    };
    await writeFile(join(dir, "game.json"), JSON.stringify(config));
    await writeFile(
        join(dir, "package.json"),
        JSON.stringify({ oncyber: { id: "my-market" } })
    );
    await assert.rejects(serveCommerce(dir, { game: true }), /dist/);
    const out = join(dir, "dist");
    await mkdir(out);
    await writeFile(join(out, "index.html"), "<strong>Welcome</strong>");
    await writeFile(join(out, ".private"), "hidden");
    // A directory junction exercises the same realpath boundary on Windows,
    // where a file symlink requires developer mode or elevated privileges.
    const outside = process.platform === "win32" ? "outside/game.json" : "outside.json";
    if (process.platform === "win32")
        await symlink(dir, join(out, "outside"), "junction");
    else
        await symlink(join(dir, "game.json"), join(out, "outside.json"));
    const { url } = await preview(t, dir, { game: true });
    const { products } = await (await fetch(url + "room.json")).json();
    assert.deepEqual(products, config.commerce.products);
    assert.equal((await fetch(url + "game/index.html")).status, 200);
    for (const file of [
        ".private",
        outside,
        "..%2Fgame.json",
        "%2Fetc/passwd",
        "missing",
    ]) {
        assert.equal((await fetch(url + "game/" + file)).status, 404, file);
    }
});
